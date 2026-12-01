import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, setApiKey } from './api'

const res = (body, init = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init })

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); setApiKey('') })
afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('builds list URL with filters and reads X-Total-Count', async () => {
    fetch.mockResolvedValue(res([{ id: 1 }], { headers: { 'X-Total-Count': '41' } }))
    const out = await api.listProducts({ q: 'cab le', category: 'Books', skip: 24, limit: 12 })
    expect(fetch.mock.calls[0][0]).toBe('/api/products?skip=24&limit=12&q=cab+le&category=Books')
    expect(out).toEqual({ items: [{ id: 1 }], total: 41 })
  })
  it('sends the API key only on writes', async () => {
    setApiKey('k123')
    fetch.mockResolvedValue(res([]))
    await api.listProducts()
    expect(fetch.mock.calls[0][1].headers['X-API-Key']).toBeUndefined()
    fetch.mockResolvedValue(res({ id: 1 }))
    await api.createProduct({ name: 'a' })
    expect(fetch.mock.calls[1][1].headers['X-API-Key']).toBe('k123')
  })
  it('surfaces server detail messages', async () => {
    fetch.mockResolvedValue(res({ detail: 'Product not found' }, { status: 404 }))
    await expect(api.deleteProduct(9)).rejects.toMatchObject({ message: 'Product not found', status: 404 })
  })
  it('maps 401 and 429 to friendly errors', async () => {
    fetch.mockResolvedValue(res({ detail: 'x' }, { status: 401 }))
    await expect(api.createProduct({})).rejects.toThrow(/API key/)
    fetch.mockResolvedValue(res({ detail: 'x' }, { status: 429 }))
    await expect(api.stats()).rejects.toThrow(/Too many requests/)
  })
  it('handles non-JSON error bodies', async () => {
    fetch.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }))
    await expect(api.stats()).rejects.toThrow('Request failed (HTTP 502)')
  })
  it('turns network failure into a readable ApiError', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api.stats()).rejects.toBeInstanceOf(ApiError)
    await expect(api.stats()).rejects.toThrow(/Cannot reach the server/)
  })
  it('passes caller aborts through untouched', async () => {
    const ac = new AbortController()
    fetch.mockImplementation((_u, { signal }) => new Promise((_r, rej) => signal.addEventListener('abort', () => rej(signal.reason))))
    const p = api.stats(ac.signal)
    ac.abort(new Error('cancelled'))
    await expect(p).rejects.toThrow('cancelled')
  })
})
