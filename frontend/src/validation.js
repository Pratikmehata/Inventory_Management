export const CATEGORIES = ['Electronics', 'Clothing', 'Books', 'Food', 'Other']
export const MAX_QTY = 1_000_000_000
export const MAX_PRICE = 9_999_999_999.99

/** Validate raw form strings. Returns { errors, value } (value only when valid). */
export function validateProduct({ name, category, quantity, price }) {
  const errors = {}
  const cleanName = String(name ?? '').trim()
  if (!cleanName) errors.name = 'Name is required'
  else if (cleanName.length > 100) errors.name = 'Name must be 100 characters or fewer'

  const q = String(quantity ?? '').trim()
  if (!/^\d+$/.test(q)) errors.quantity = 'Enter a whole number (0 or more)'
  else if (Number(q) > MAX_QTY) errors.quantity = 'Quantity is too large'

  const p = String(price ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(p)) errors.price = 'Enter an amount like 12.50'
  else if (Number(p) > MAX_PRICE) errors.price = 'Price is too large'

  const cleanCategory = String(category ?? '').trim() || 'General'
  if (cleanCategory.length > 50) errors.category = 'Category must be 50 characters or fewer'

  if (Object.keys(errors).length) return { errors }
  return { errors, value: { name: cleanName, category: cleanCategory, quantity: Number(q), price: Number(p) } }
}

export const money = (n) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(n) || 0)
