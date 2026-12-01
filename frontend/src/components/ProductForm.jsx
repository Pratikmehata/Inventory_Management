import { useState } from 'react'
import { CATEGORIES, validateProduct } from '../validation'

const EMPTY = { name: '', category: CATEGORIES[0], quantity: '1', price: '0' }

/** Used for both "add" and "edit". `initial` switches it to edit mode. */
export default function ProductForm({ initial, onSubmit, onCancel, submitLabel = 'Add product' }) {
  const [form, setForm] = useState(initial ?? EMPTY)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const categories = CATEGORIES.includes(form.category) ? CATEGORIES : [form.category, ...CATEGORIES]

  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    const { errors: errs, value } = validateProduct(form)
    setErrors(errs)
    if (!value) return
    setBusy(true)
    try {
      await onSubmit(value)
      if (!initial) setForm(EMPTY)
    } catch { /* parent shows the error toast; keep the user's input */ }
    finally { setBusy(false) }
  }

  const field = (name, label, props) => (
    <label className="field">
      <span>{label}</span>
      <input name={name} value={form[name]} onChange={set} aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${name}-err` : undefined} {...props} />
      {errors[name] && <small id={`${name}-err`} className="field-error">{errors[name]}</small>}
    </label>
  )

  return (
    <form className="product-form" onSubmit={submit} noValidate>
      {field('name', 'Name', { type: 'text', maxLength: 100, placeholder: 'e.g. USB-C cable', autoFocus: !!initial })}
      <label className="field">
        <span>Category</span>
        <select name="category" value={form.category} onChange={set}>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      {field('quantity', 'Quantity', { type: 'text', inputMode: 'numeric' })}
      {field('price', 'Unit price (USD)', { type: 'text', inputMode: 'decimal' })}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  )
}
