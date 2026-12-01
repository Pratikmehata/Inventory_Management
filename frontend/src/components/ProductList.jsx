import { money } from '../validation'

export default function ProductList({ items, loading, onEdit, onDelete, hasFilters }) {
  if (loading && items.length === 0) {
    return (
      <div className="grid" aria-busy="true" aria-label="Loading products">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card skeleton skeleton-card" />)}
      </div>
    )
  }
  if (items.length === 0) {
    return (
      <p className="empty">
        {hasFilters ? 'No products match your search.' : 'No products yet. Add your first one above.'}
      </p>
    )
  }
  return (
    <div className="grid" aria-busy={loading}>
      {items.map((p) => (
        <article key={p.id} className="card product">
          <header>
            <h3 title={p.name}>{p.name}</h3>
            <span className="badge">{p.category}</span>
          </header>
          <dl>
            <div><dt>Qty</dt><dd className={p.quantity === 0 ? 'out' : ''}>{p.quantity === 0 ? 'Out of stock' : p.quantity}</dd></div>
            <div><dt>Unit</dt><dd>{money(p.price)}</dd></div>
            <div><dt>Value</dt><dd>{money(p.price * p.quantity)}</dd></div>
          </dl>
          <footer>
            <small className="muted">Added {new Date(p.created_at).toLocaleDateString()}</small>
            <span className="row-actions">
              <button className="btn btn-sm" onClick={() => onEdit(p)} aria-label={`Edit ${p.name}`}>Edit</button>
              <button className="btn btn-sm btn-danger" onClick={() => onDelete(p)} aria-label={`Delete ${p.name}`}>Delete</button>
            </span>
          </footer>
        </article>
      ))}
    </div>
  )
}
