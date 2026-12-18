/** Cliente HTTP: Bearer token em memória + renovação automática via cookie httpOnly de refresh. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { fields?: Record<string, string>; [k: string]: unknown },
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionExpired: (() => void) | null = null;
let onRefreshed: ((data: unknown) => void) | null = null;

export function setAccessToken(t: string | null) {
  accessToken = t;
}
export function setSessionHandlers(h: { expired: () => void; refreshed: (data: unknown) => void }) {
  onSessionExpired = h.expired;
  onRefreshed = h.refreshed;
}

export async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const data = await res.json();
        accessToken = data.accessToken;
        onRefreshed?.(data);
        return true;
      } catch {
        return false;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

type Opts = { method?: string; body?: unknown; query?: Record<string, unknown>; raw?: boolean };

export async function api<T = unknown>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const isForm = opts.body instanceof FormData;
  const res = await fetch(url.toString(), {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers: {
      ...(opts.body && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshSession()) return api<T>(path, opts, false);
    onSessionExpired?.();
  }
  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: ApiError['details'] } } = {};
    try {
      payload = await res.json();
    } catch {
      /* resposta sem corpo */
    }
    throw new ApiError(
      res.status,
      payload.error?.code ?? 'ERRO',
      payload.error?.message ?? 'Não foi possível concluir a operação. Verifique sua conexão.',
      payload.error?.details,
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const get = <T,>(path: string, query?: Record<string, unknown>) => api<T>(path, { query });
export const post = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });
export const put = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body: body ?? {} });
export const patch = <T,>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body: body ?? {} });
export const del = <T,>(path: string) => api<T>(path, { method: 'DELETE' });

export async function uploadFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api<{ url: string }>('/uploads', { method: 'POST', body: fd });
  return r.url;
}
