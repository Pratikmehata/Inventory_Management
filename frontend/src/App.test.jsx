import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const product = (over = {}) => ({
  id: 1, name: 'Widget', category: 'Books', quantity: 4, price: 2.5,
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...over,
})
const json = (body, init = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) }, ...init })

/** Tiny in-memory fake of the backend so the UI is exercised end-to-end through fetch. */
function fakeServer(initial = [product()]) {
  let rows = [...initial]
  let nextId = 100
  const calls = []
  const handler = vi.fn(async (url, opts = {}) => {
    const u = new URL(url, 'http://x')
    const method = opts.method || 'GET'
    calls.push({ method, path: u.pathname + u.search, body: opts.body && JSON.parse(opts.body) })
    if (u.pathname === '/api/stats') {
      return json({ total_products: rows.length, total_quantity: rows.reduce((s, r) => s + r.quantity, 0),
        total_inventory_value: rows.reduce((s, r) => s + r.quantity * r.price, 0), database_type: 'Sqlite' })
    }
    if (u.pathname === '/api/products' && method === 'GET') {
      const q = (u.searchParams.get('q') || '').toLowerCase()
      const list = rows.filter((r) => r.name.toLowerCase().includes(q))
      return json(list, { headers: { 'X-Total-Count': String(list.length) } })
    }
    if (u.pathname === '/api/products' && method === 'POST') {
      const row = product({ id: nextId++, ...JSON.parse(opts.body) })
      rows = [row, ...rows]
      return json(row, { status: 201 })
    }
    const m = u.pathname.match(/^\/api\/products\/(\d+)$/)
    if (m && method === 'PUT') {
      rows = rows.map((r) => (r.id === +m[1] ? { ...r, ...JSON.parse(opts.body) } : r))
      return json(rows.find((r) => r.id === +m[1]))
    }
    if (m && method === 'DELETE') { rows = rows.filter((r) => r.id !== +m[1]); return json({ message: 'ok' }) }
    return json({ detail: 'nope' }, { status: 404 })
  })
  return { handler, calls, rows: () => rows }
}

beforeEach(() => {
  // jsdom lacks HTMLDialogElement.showModal in some versions
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }
})
afterEach(() => vi.unstubAllGlobals())

describe('App', () => {
  it('loads and shows products and server-computed stats', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    expect(await screen.findByText('Widget')).toBeInTheDocument()
    const stats = screen.getByLabelText('Inventory summary')
    expect(within(stats).getByText('4')).toBeInTheDocument()      // units
    expect(within(stats).getByText('$10.00')).toBeInTheDocument() // 4 * 2.5
  })

  it('shows the backend URL path it actually calls (/api/...), not //products', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await screen.findByText('Widget')
    expect(s.calls.every((c) => c.path.startsWith('/api/'))).toBe(true)
  })

  it('shows an error with retry when loading fails, then recovers', async () => {
    const s = fakeServer()
    let fail = true
    vi.stubGlobal('fetch', vi.fn((u, o) => (fail ? Promise.reject(new TypeError('down')) : s.handler(u, o))))
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the server/)
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Widget')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('validates before sending and does not call the API for invalid input', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await screen.findByText('Widget')
    const before = s.calls.length
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }))
    expect(await screen.findByText('Name is required')).toBeInTheDocument()
    expect(s.calls.length).toBe(before)
  })

  it('adds a product', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await screen.findByText('Widget')
    await userEvent.type(screen.getByLabelText('Name'), '  Gadget ')
    await userEvent.clear(screen.getByLabelText('Unit price (USD)'))
    await userEvent.type(screen.getByLabelText('Unit price (USD)'), '9.99')
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }))
    expect(await screen.findByText('Gadget')).toBeInTheDocument()
    expect(await screen.findByText('Product added')).toBeInTheDocument()
    const post = s.calls.find((c) => c.method === 'POST')
    expect(post.body).toMatchObject({ name: 'Gadget', price: 9.99, quantity: 1 })
  })

  it('keeps form input and shows the server message when create fails', async () => {
    const s = fakeServer()
    vi.stubGlobal('fetch', vi.fn((u, o) => (o?.method === 'POST' ? Promise.resolve(json({ detail: 'Boom from server' }, { status: 500 })) : s.handler(u, o))))
    render(<App />)
    await screen.findByText('Widget')
    await userEvent.type(screen.getByLabelText('Name'), 'Keepme')
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }))
    expect(await screen.findByText('Boom from server')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Keepme')
  })

  it('edits a product via PUT', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Widget' }))
    const dialog = await screen.findByRole('dialog')
    const qty = within(dialog).getByLabelText('Quantity')
    await userEvent.clear(qty)
    await userEvent.type(qty, '42')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(s.calls.find((c) => c.method === 'PUT')?.body.quantity).toBe(42))
    expect(await screen.findByText('Product updated')).toBeInTheDocument()
  })

  it('requires confirmation before deleting, and cancel does nothing', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Widget' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(s.calls.some((c) => c.method === 'DELETE')).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'Delete Widget' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(s.calls.some((c) => c.method === 'DELETE' && c.path === '/api/products/1')).toBe(true))
    expect(await screen.findByText(/No products yet/)).toBeInTheDocument()
  })

  it('debounces search and sends it to the server', async () => {
    const s = fakeServer([product(), product({ id: 2, name: 'Gizmo' })]); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await screen.findByText('Gizmo')
    await userEvent.type(screen.getByLabelText('Search products'), 'giz')
    await waitFor(() => expect(s.calls.some((c) => c.path.includes('q=giz'))).toBe(true))
    expect(s.calls.filter((c) => c.path.includes('q=')).every((c) => c.path.includes('q=giz'))).toBe(true) // never q=g / q=gi
    await waitFor(() => expect(screen.queryByText('Widget')).not.toBeInTheDocument())
  })

  it('stores the API key per session and sends it on writes only', async () => {
    const s = fakeServer(); vi.stubGlobal('fetch', s.handler)
    render(<App />)
    await screen.findByText('Widget')
    await userEvent.type(screen.getByLabelText(/API key/), 'secret')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await userEvent.type(screen.getByLabelText('Name'), 'Z')
    await userEvent.click(screen.getByRole('button', { name: 'Add product' }))
    await screen.findByText('Product added')
    const post = s.handler.mock.calls.find(([, o]) => o?.method === 'POST')
    expect(post[1].headers['X-API-Key']).toBe('secret')
    const get = s.handler.mock.calls.find(([, o]) => (o?.method || 'GET') === 'GET')
    expect(get[1].headers['X-API-Key']).toBeUndefined()
    sessionStorage.clear()
  })
})
