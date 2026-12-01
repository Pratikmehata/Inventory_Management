import { money } from '../validation'

export default function StatsBar({ stats, loading }) {
  const items = [
    ['Products', stats?.total_products],
    ['Units in stock', stats?.total_quantity],
    ['Inventory value', stats ? money(stats.total_inventory_value) : undefined],
  ]
  return (
    <section className="stats" aria-label="Inventory summary">
      {items.map(([label, value]) => (
        <div className="card stat" key={label}>
          <span className="stat-label">{label}</span>
          {loading && value === undefined
            ? <span className="skeleton skeleton-stat" aria-label="Loading" />
            : <span className="stat-value">{value ?? '—'}</span>}
        </div>
      ))}
    </section>
  )
}
