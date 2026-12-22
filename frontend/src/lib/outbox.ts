import { api, ApiError } from '@/lib/api';
import {
  offlineStorageAvailable,
  getOwner,
  open,
  openBytes,
  outboxAll,
  outboxDelete,
  outboxPut,
  seal,
  sealBytes,
  type OutboxRecord,
} from '@/lib/secureStore';

/**
 * Changes made without a network are queued here (encrypted, on this device) and sent in order
 * as soon as the connection returns. Payments, identity and bank checks are never queued: they
 * need a live connection and the app says so.
 */

export type SyncPhase = 'idle' | 'syncing' | 'signin' | 'done';

export interface OutboxState {
  pending: number;
  attention: Array<{ id: number; uuid: string; label: string; message: string }>;
  phase: SyncPhase;
  lastSyncedAt: string | null;
}

interface StepBody {
  path: string;
  body: Record<string, unknown>;
  idempotencyKey: string;
}

interface DocumentBody {
  path: string;
  fields: Record<string, string>;
  filename: string;
  mimeType: string;
  extraction?: Record<string, unknown>;
}

let state: OutboxState = { pending: 0, attention: [], phase: 'idle', lastSyncedAt: null };
const listeners = new Set<(s: OutboxState) => void>();
let flushing: Promise<void> | null = null;

function emit(patch: Partial<OutboxState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}

export function subscribeOutbox(listener: (s: OutboxState) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}

export function getOutboxState(): OutboxState {
  return state;
}

export async function refreshOutboxState(): Promise<void> {
  const all = await outboxAll().catch(() => [] as OutboxRecord[]);
  emit({
    pending: all.filter((r) => r.status === 'pending').length,
    attention: all
      .filter((r) => r.status === 'attention')
      .map((r) => ({ id: r.id!, uuid: r.uuid, label: r.label, message: r.lastError ?? '' })),
  });
}

async function upsert(owner: number, uuid: string, kind: OutboxRecord['kind'], coalesceKey: string, label: string, sealed: OutboxRecord['sealed'], sealedFile?: OutboxRecord['sealedFile']) {
  const now = new Date().toISOString();
  const existing = (await outboxAll()).find((r) => r.uuid === uuid && r.coalesceKey === coalesceKey);
  await outboxPut({
    ...(existing?.id ? { id: existing.id } : {}),
    owner,
    uuid,
    kind,
    coalesceKey,
    label,
    status: 'pending',
    attempts: 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    sealed,
    sealedFile,
  });
  await refreshOutboxState();
}

/** Queue a wizard step save. A newer save of the same step replaces the older one. */
export async function queueStepSave(uuid: string, step: number, label: string, body: Record<string, unknown>, idempotencyKey: string): Promise<boolean> {
  if (!offlineStorageAvailable()) return false;
  const owner = await getOwner();
  if (owner === null) return false;
  const payload: StepBody = { path: `/applications/${uuid}/step`, body, idempotencyKey };
  await upsert(owner, uuid, 'step', `step:${step}`, label, await seal(payload));
  return true;
}

/** Queue a document photo. A newer photo of the same document type replaces the older one. */
export async function queueDocument(
  uuid: string,
  docType: string,
  label: string,
  file: Blob,
  filename: string,
  fields: Record<string, string>,
  extraction?: Record<string, unknown>,
): Promise<boolean> {
  if (!offlineStorageAvailable()) return false;
  const owner = await getOwner();
  if (owner === null) return false;
  const payload: DocumentBody = { path: `/applications/${uuid}/documents`, fields, filename, mimeType: file.type || 'image/jpeg', extraction };
  await upsert(owner, uuid, 'document', `doc:${docType}`, label, await seal(payload), await sealBytes(await file.arrayBuffer()));
  return true;
}

/** The latest queued (unsent) step save for an application, to show the citizen their own edits offline. */
export async function latestQueuedStepBody(uuid: string): Promise<Record<string, unknown> | null> {
  const items = (await outboxAll().catch(() => [] as OutboxRecord[])).filter((r) => r.uuid === uuid && r.kind === 'step');
  if (!items.length) return null;
  const latest = items.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b));
  try {
    return (await open<StepBody>(latest.sealed)).body;
  } catch {
    return null;
  }
}

/** A step was saved online: any older queued copy of it is out of date. */
export async function clearQueuedStep(uuid: string, step: number): Promise<void> {
  const stale = (await outboxAll().catch(() => [] as OutboxRecord[])).filter((r) => r.uuid === uuid && r.coalesceKey === `step:${step}`);
  if (!stale.length) return;
  await Promise.all(stale.map((r) => outboxDelete(r.id!)));
  await refreshOutboxState();
}

export async function discardOutboxItem(id: number): Promise<void> {
  await outboxDelete(id);
  await refreshOutboxState();
}

function messageOf(err: ApiError): string {
  const data = err.data as { errors?: Record<string, string[]>; message?: string } | undefined;
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
  return first || data?.message || err.message;
}

async function sendOne(rec: OutboxRecord): Promise<void> {
  if (rec.kind === 'step') {
    const p = await open<StepBody>(rec.sealed);
    await api.put(p.path, p.body, p.idempotencyKey);
    return;
  }
  const p = await open<DocumentBody>(rec.sealed);
  const bytes = rec.sealedFile ? await openBytes(rec.sealedFile) : new ArrayBuffer(0);
  const fd = new FormData();
  Object.entries(p.fields).forEach(([k, v]) => fd.append(k, v));
  fd.append('file', new Blob([bytes], { type: p.mimeType }), p.filename);
  const res = await api.post<{ document: { uuid: string } }>(p.path, fd);
  if (p.extraction && res.document?.uuid) {
    // Best effort: the on-device reading of the document; the upload itself already succeeded.
    await api.post(`${p.path}/${res.document.uuid}/extraction`, p.extraction).catch(() => undefined);
  }
}

/**
 * Send everything that is waiting, oldest first. Stops at the first network failure (we are still
 * offline) or when the session has expired (the citizen must sign in again; nothing is lost).
 * Returns the applications that changed so their screens can refresh.
 */
export function flushOutbox(onSynced?: (uuids: string[]) => void): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const items = (await outboxAll().catch(() => [] as OutboxRecord[])).filter((r) => r.status === 'pending');
    if (!items.length) return;
    emit({ phase: 'syncing' });
    const changed = new Set<string>();
    let stoppedForSignIn = false;
    for (const rec of items) {
      try {
        await sendOne(rec);
        await outboxDelete(rec.id!);
        changed.add(rec.uuid);
      } catch (err) {
        if (!(err instanceof ApiError) || err.isNetworkError) break; // still offline: try again later
        if (err.status === 401 || err.status === 419) {
          stoppedForSignIn = true;
          break;
        }
        if (err.status === 403 || err.status === 404 || err.status === 409) {
          // The application can no longer be changed (e.g. it is with an officer or was submitted).
          await outboxPut({ ...rec, status: 'attention', attempts: rec.attempts + 1, lastError: messageOf(err), updatedAt: new Date().toISOString() });
          changed.add(rec.uuid);
          continue;
        }
        if (err.status === 422) {
          await outboxPut({ ...rec, status: 'attention', attempts: rec.attempts + 1, lastError: messageOf(err), updatedAt: new Date().toISOString() });
          changed.add(rec.uuid);
          continue;
        }
        // Server trouble (5xx / rate limit): keep it and try again later.
        await outboxPut({ ...rec, attempts: rec.attempts + 1, lastError: messageOf(err), updatedAt: new Date().toISOString() });
        break;
      }
    }
    await refreshOutboxState();
    emit({
      phase: stoppedForSignIn ? 'signin' : state.pending === 0 && changed.size ? 'done' : 'idle',
      lastSyncedAt: changed.size ? new Date().toISOString() : state.lastSyncedAt,
    });
    if (changed.size) onSynced?.([...changed]);
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}
