// Thin wrapper around fetch that adds the auth token and turns API errors into
// exceptions with a readable message.
// Risk mitigations: idempotent requests can retry on network/5xx failures (R6),
// and connection problems are broadcast so the app can show a banner (R3).
const TOKEN_KEY = 'cef.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.field = details?.field;
    this.maintenance = !!details?.maintenance;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Connection status listeners (used by <StatusBanner>).
const listeners = new Set();
export const onConnectionProblem = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = (kind) => listeners.forEach((fn) => fn(kind));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} opts
 * @param {number} [opts.retries] extra attempts for network errors / 5xx (only for idempotent calls)
 */
export async function api(path, { method = 'GET', body, retries = method === 'GET' ? 1 : 0 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await once(path, method, body);
    } catch (err) {
      const transient = err.status === 0 || (err.status >= 500 && !err.maintenance);
      if (!transient || attempt >= retries) throw err;
      await sleep(400 * 2 ** attempt);
    }
  }
}

async function once(path, method, body) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    notify('offline');
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/login') && !path.startsWith('/me/password')) onUnauthorized();
    if (res.status === 503) notify('maintenance');
    else if (res.status >= 500) notify('error');
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details);
  }
  return data;
}

export const qs = (params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};
