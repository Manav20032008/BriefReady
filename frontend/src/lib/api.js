const BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const TIMEOUT_MS = 60_000; // Render free tier can take ~50s to wake from sleep

export class ApiError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind; // 'validation' | 'rate_limit' | 'network' | 'timeout' | 'server'
  }
}

export async function analyze(text, { signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(`${BASE}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: ctrl.signal,
    });
    if (res.ok) return await res.json();
    if (res.status === 422) {
      const body = await res.json().catch(() => ({}));
      const detail = typeof body.detail === 'string' ? body.detail : 'Please check the message and try again.';
      throw new ApiError(detail, 'validation');
    }
    if (res.status === 429) throw new ApiError('Too many requests. Wait a few seconds and try again.', 'rate_limit');
    throw new ApiError('The analysis service had a problem. Please try again.', 'server');
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e.name === 'AbortError') throw new ApiError('The service took too long to respond. It may be waking up: try again in a moment.', 'timeout');
    throw new ApiError('Could not reach the analysis service. Check your connection and the API address.', 'network');
  } finally {
    clearTimeout(timer);
  }
}

export const API_BASE = BASE;
