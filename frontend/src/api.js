// Thin API client: base URL from env, timeout, typed errors, optional API key.
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const TIMEOUT_MS = 15000
const KEY_STORAGE = 'inventory_api_key'

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export const getApiKey = () => {
  try { return sessionStorage.getItem(KEY_STORAGE) || '' } catch { return '' }
}
export const setApiKey = (key) => {
  try {
    if (key) sessionStorage.setItem(KEY_STORAGE, key)
    else sessionStorage.removeItem(KEY_STORAGE)
  } catch { /* storage unavailable: key stays in memory only for this call */ }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), TIMEOUT_MS)
  const onAbort = () => controller.abort(signal.reason)
  signal?.addEventListener('abort', onAbort)

  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const key = getApiKey()
  if (key && method !== 'GET') headers['X-API-Key'] = key

  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (err) {
    if (signal?.aborted) throw err // caller cancelled: let it through untouched
    if (err?.name === 'AbortError' || err?.message === 'timeout') {
      throw new ApiError('The server took too long to respond. Please try again.')
    }
    throw new ApiError('Cannot reach the server. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }

  if (!res.ok) {
    let detail = ''
    try { detail = (await res.json()).detail } catch { /* non-JSON error body */ }
    if (res.status === 401) throw new ApiError('Not authorised: enter a valid API key.', 401)
    if (res.status === 429) throw new ApiError('Too many requests. Please wait a moment.', 429)
    throw new ApiError(typeof detail === 'string' && detail ? detail : `Request failed (HTTP ${res.status})`, res.status)
  }
  return res
}

const json = async (p, opts) => (await request(p, opts)).json()

export const api = {
  async listProducts({ q = '', category = '', skip = 0, limit = 12 } = {}, signal) {
    const params = new URLSearchParams({ skip, limit })
    if (q) params.set('q', q)
    if (category) params.set('category', category)
    const res = await request(`/api/products?${params}`, { signal })
    return { items: await res.json(), total: Number(res.headers.get('X-Total-Count') ?? 0) }
  },
  stats: (signal) => json('/api/stats', { signal }),
  health: (signal) => json('/api/health', { signal }),
  createProduct: (body) => json('/api/products', { method: 'POST', body }),
  updateProduct: (id, body) => json(`/api/products/${id}`, { method: 'PUT', body }),
  deleteProduct: (id) => json(`/api/products/${id}`, { method: 'DELETE' }),
}
