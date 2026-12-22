import i18n from '@/i18n';
import { getSnapshot, offlineStorageAvailable, putSnapshot } from '@/lib/secureStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

/**
 * The citizen's own screens that may open without a network. A successful answer is kept,
 * encrypted, on this device; when offline the kept copy is shown instead. Nothing else is kept.
 */
const OFFLINE_READABLE = [
  /^\/auth\/me$/,
  /^\/public\/config$/,
  /^\/citizen\/dashboard$/,
  /^\/applications\/[0-9a-f-]{36}$/,
  /^\/applications\/[0-9a-f-]{36}\/profile-completeness$/,
];

function offlineReadable(path: string): boolean {
  return offlineStorageAvailable() && OFFLINE_READABLE.some((re) => re.test(path));
}

/** Set when the last answer for a screen came from this device rather than the server. */
export const offlineRead = { lastServedFromDevice: null as string | null };

export class ApiError extends Error {
  status: number;
  data: unknown;
  isNetworkError: boolean;

  constructor(message: string, status: number, data?: unknown, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.isNetworkError = isNetworkError;
  }
}

function getCsrfCookie(): string | null {
  const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

// Keep in-memory session token ONLY for fallback Bearer compatibility if cookies are unavailable;
// auth tokens are NEVER stored on the device (offline copies live encrypted in secureStore).
let inMemoryToken: string | null = null;
export function setSessionToken(token: string | null) {
  inMemoryToken = token;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {},
): Promise<T> {
  const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const csrf = getCsrfCookie();
  if (csrf) {
    headers.set('X-XSRF-TOKEN', csrf);
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const method = (options.method || 'GET').toUpperCase();
  const cacheable = method === 'GET' && offlineReadable(path);

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    if (cacheable) {
      const kept = await getSnapshot<T>(path).catch(() => null);
      if (kept) {
        offlineRead.lastServedFromDevice = kept.savedAt;
        return kept.value;
      }
    }
    throw new ApiError(
      method === 'GET' ? i18n.t('offline.noCopy') : i18n.t('offline.needsInternet'),
      0,
      null,
      true,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    const msg =
      typeof data === 'object' && data && 'message' in data
        ? String((data as { message: unknown }).message)
        : `Request failed (${response.status})`;
    throw new ApiError(msg, response.status, data, false);
  }

  if (cacheable) {
    offlineRead.lastServedFromDevice = null;
    void putSnapshot(path, data).catch(() => undefined);
  }
  return data as T;
}

export async function apiDownload(path: string): Promise<Blob> {
  const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers();
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const response = await fetch(url, { credentials: 'include', headers });
  if (!response.ok) {
    throw new ApiError(`Download failed (${response.status})`, response.status);
  }
  return response.blob();
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown, idempotencyKey?: string) =>
    apiRequest<T>(path, {
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      idempotencyKey,
    }),
  put: <T>(path: string, body?: unknown, idempotencyKey?: string) =>
    apiRequest<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      idempotencyKey,
    }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  download: apiDownload,
};

export function createIdempotencyKey(prefix = 'ps'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}
