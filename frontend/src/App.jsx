import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { api, getApiKey, setApiKey } from './api'
import { CATEGORIES } from './validation'
import Dialog from './components/Dialog'
import ProductForm from './components/ProductForm'
import ProductList from './components/ProductList'
import StatsBar from './components/StatsBar'
import Toasts from './components/Toasts'

const PAGE_SIZE = 12

export default function App() {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [toasts, setToasts] = useState([])
  const [keyInput, setKeyInput] = useState(getApiKey())
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('theme') || 'auto' } catch { return 'auto' }
  })
  const toastId = useRef(0)

  const toast = useCallback((message, type = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 7000 : 3500)
  }, [])
  const dismiss = (id) => setToasts((t) => t.filter((x) => x.id !== id))

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('theme', theme) } catch { /* ignore */ }
  }, [theme])

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async (signal) => {
    setLoading(true)
    setLoadError('')
    try {
      const [list, st] = await Promise.all([
        api.listProducts({ q: debounced, category, skip: page * PAGE_SIZE, limit: PAGE_SIZE }, signal),
        api.stats(signal),
      ])
      // If the last item of the last page was deleted, step back a page.
      if (list.items.length === 0 && list.total > 0 && page > 0) {
        setPage(Math.max(0, Math.ceil(list.total / PAGE_SIZE) - 1))
        return
      }
      setItems(list.items)
      setTotal(list.total)
      setStats(st)
    } catch (err) {
      if (signal?.aborted) return
      setLoadError(err.message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [debounced, category, page])

  const [reloadTick, setReloadTick] = useState(0)
  const reload = () => setReloadTick((n) => n + 1)
  useEffect(() => {
    const c = new AbortController()
    load(c.signal)
    return () => c.abort()
  }, [load, reloadTick])

  const run = async (fn, okMessage) => {
    try {
      const out = await fn()
      toast(okMessage, 'success')
      reload()
      return out
    } catch (err) {
      toast(err.message, 'error')
      throw err
    }
  }

  const addProduct = (value) => run(() => api.createProduct(value), 'Product added')
  const saveEdit = async (value) => {
    await run(() => api.updateProduct(editing.id, value), 'Product updated')
    setEditing(null)
  }
  const confirmDelete = async () => {
    setDeleteBusy(true)
    try {
      await run(() => api.deleteProduct(deleting.id), `Deleted “${deleting.name}”`)
      setDeleting(null)
    } catch { /* toast already shown */ }
    finally { setDeleteBusy(false) }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const hasFilters = !!(debounced || category)
  const categories = ['General', ...CATEGORIES]

  return (
    <div className="app">
      <header className="topbar">
        <h1>Inventory</h1>
        <div className="topbar-actions">
          <form
            className="key-form"
            onSubmit={(e) => { e.preventDefault(); setApiKey(keyInput.trim()); toast(keyInput.trim() ? 'API key saved for this session' : 'API key cleared', 'success') }}
          >
            <input type="password" aria-label="API key (only needed if the server requires one)" placeholder="API key (optional)"
              value={keyInput} onChange={(e) => setKeyInput(e.target.value)} autoComplete="off" />
            <button className="btn btn-sm" type="submit">Save</button>
          </form>
          <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
            <option value="auto">Theme: system</option>
            <option value="light">Theme: light</option>
            <option value="dark">Theme: dark</option>
          </select>
        </div>
      </header>

      <StatsBar stats={stats} loading={loading} />

      <section className="card">
        <h2>Add product</h2>
        <ProductForm onSubmit={addProduct} />
      </section>

      <section className="card">
        <div className="toolbar">
          <h2>Products <span className="muted">({total})</span></h2>
          <div className="filters">
            <input type="search" placeholder="Search by name…" aria-label="Search products" value={search}
              onChange={(e) => setSearch(e.target.value)} maxLength={100} />
            <select aria-label="Filter by category" value={category}
              onChange={(e) => { setCategory(e.target.value); setPage(0) }}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button className="btn" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
          </div>
        </div>

        {loadError && (
          <div className="alert" role="alert">
            <span>{loadError}</span>
            <button className="btn btn-sm" onClick={reload}>Retry</button>
          </div>
        )}

        <ProductList items={items} loading={loading} hasFilters={hasFilters}
          onEdit={setEditing} onDelete={setDeleting} />

        {pages > 1 && (
          <nav className="pager" aria-label="Pagination">
            <button className="btn btn-sm" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span>Page {page + 1} of {pages}</span>
            <button className="btn btn-sm" disabled={page >= pages - 1 || loading} onClick={() => setPage((p) => p + 1)}>Next</button>
          </nav>
        )}
      </section>

      {editing && (
        <Dialog title={`Edit “${editing.name}”`} onClose={() => setEditing(null)}>
          <ProductForm initial={{ name: editing.name, category: editing.category, quantity: String(editing.quantity), price: Number(editing.price).toFixed(2) }}
            submitLabel="Save changes" onSubmit={saveEdit} onCancel={() => setEditing(null)} />
        </Dialog>
      )}

      {deleting && (
        <Dialog title="Delete product?" onClose={() => !deleteBusy && setDeleting(null)} labelledBy="del-title">
          <p>“{deleting.name}” will be permanently removed. This cannot be undone.</p>
          <div className="form-actions">
            <button className="btn btn-danger" onClick={confirmDelete} disabled={deleteBusy}>{deleteBusy ? 'Deleting…' : 'Delete'}</button>
            <button className="btn" onClick={() => setDeleting(null)} disabled={deleteBusy}>Cancel</button>
          </div>
        </Dialog>
      )}

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  )
}
