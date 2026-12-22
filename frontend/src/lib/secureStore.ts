/**
 * Encrypted on-device storage for offline use.
 *
 * What is kept: a copy of the signed-in citizen's own data (so screens open without a network)
 * and the queue of changes waiting to be sent. Everything is encrypted with AES-GCM using a key
 * the browser generates as non-extractable (page scripts can use it but can never read it out),
 * is tied to one signed-in user, and is wiped on sign-out or when another person signs in.
 * No passwords, tokens or sign-in codes are ever stored: requests use the browser's session cookie.
 */

const DB_NAME = 'pensionsetu-offline';
const DB_VERSION = 1;
const META = 'meta';
const SNAPSHOTS = 'snapshots';
const OUTBOX = 'outbox';

export interface Sealed {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export interface OutboxRecord {
  id?: number;
  owner: number;
  uuid: string;
  kind: 'step' | 'document';
  /** Items with the same coalesce key replace each other (only the latest step save is sent). */
  coalesceKey: string;
  label: string;
  status: 'pending' | 'attention';
  lastError?: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  sealed: Sealed;
  sealedFile?: Sealed;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let keyPromise: Promise<CryptoKey> | null = null;

export function offlineStorageAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && typeof crypto !== 'undefined' && Boolean(crypto.subtle);
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
        if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS);
        if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        let result: T;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

async function getKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    keyPromise = (async () => {
      const existing = await tx<CryptoKey | undefined>(META, 'readonly', (s) => s.get('key'));
      if (existing) return existing;
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await tx(META, 'readwrite', (s) => s.put(key, 'key'));
      return key;
    })().catch((e) => {
      keyPromise = null;
      throw e;
    });
  }
  return keyPromise;
}

export async function sealBytes(bytes: ArrayBuffer): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), bytes);
  return { iv, data };
}

export async function openBytes(sealed: Sealed): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv }, await getKey(), sealed.data);
}

export async function seal(value: unknown): Promise<Sealed> {
  return sealBytes(new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer);
}

export async function open<T>(sealed: Sealed): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await openBytes(sealed))) as T;
}

/* ---------- Owner (one signed-in person per device store) ---------- */

export async function getOwner(): Promise<number | null> {
  if (!offlineStorageAvailable()) return null;
  try {
    return (await tx<number | undefined>(META, 'readonly', (s) => s.get('owner'))) ?? null;
  } catch {
    return null;
  }
}

/** Records who is signed in. Another person's data is wiped first. */
export async function setOwner(userId: number): Promise<void> {
  if (!offlineStorageAvailable()) return;
  const current = await getOwner();
  if (current !== null && current !== userId) await wipeAll();
  await tx(META, 'readwrite', (s) => s.put(userId, 'owner'));
}

export async function wipeAll(): Promise<void> {
  if (!offlineStorageAvailable()) return;
  await tx(SNAPSHOTS, 'readwrite', (s) => s.clear());
  await tx(OUTBOX, 'readwrite', (s) => s.clear());
  await tx(META, 'readwrite', (s) => s.delete('owner'));
}

/* ---------- Snapshots of the citizen's own data ---------- */

export async function putSnapshot(path: string, value: unknown): Promise<void> {
  const owner = await getOwner();
  if (owner === null) return;
  const sealed = await seal(value);
  await tx(SNAPSHOTS, 'readwrite', (s) => s.put({ owner, savedAt: new Date().toISOString(), sealed }, path));
}

export async function getSnapshot<T>(path: string): Promise<{ value: T; savedAt: string } | null> {
  const owner = await getOwner();
  if (owner === null) return null;
  const rec = await tx<{ owner: number; savedAt: string; sealed: Sealed } | undefined>(SNAPSHOTS, 'readonly', (s) => s.get(path));
  if (!rec || rec.owner !== owner) return null;
  try {
    return { value: await open<T>(rec.sealed), savedAt: rec.savedAt };
  } catch {
    return null;
  }
}

/* ---------- Outbox ---------- */

export async function outboxAll(): Promise<OutboxRecord[]> {
  if (!offlineStorageAvailable()) return [];
  const owner = await getOwner();
  const all = await tx<OutboxRecord[]>(OUTBOX, 'readonly', (s) => s.getAll());
  return (all ?? []).filter((r) => r.owner === owner).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

export async function outboxPut(rec: OutboxRecord): Promise<number> {
  return tx<IDBValidKey>(OUTBOX, 'readwrite', (s) => s.put(rec)) as Promise<number>;
}

export async function outboxDelete(id: number): Promise<void> {
  await tx(OUTBOX, 'readwrite', (s) => s.delete(id));
}
