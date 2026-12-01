import { describe, expect, it } from 'vitest'
import { validateProduct } from './validation'

const ok = { name: ' Cable ', category: 'Books', quantity: '3', price: '12.5' }

describe('validateProduct', () => {
  it('trims and converts valid input', () => {
    expect(validateProduct(ok).value).toEqual({ name: 'Cable', category: 'Books', quantity: 3, price: 12.5 })
  })
  it.each([
    [{ name: '   ' }, 'name'],
    [{ name: 'x'.repeat(101) }, 'name'],
    [{ quantity: '' }, 'quantity'],
    [{ quantity: '-1' }, 'quantity'],
    [{ quantity: '1.5' }, 'quantity'],
    [{ quantity: '1e3' }, 'quantity'],
    [{ quantity: '2000000000' }, 'quantity'],
    [{ price: '' }, 'price'],
    [{ price: '-1' }, 'price'],
    [{ price: '1.234' }, 'price'],
    [{ price: 'abc' }, 'price'],
  ])('rejects %j', (patch, field) => {
    const r = validateProduct({ ...ok, ...patch })
    expect(r.value).toBeUndefined()
    expect(r.errors[field]).toBeTruthy()
  })
  it('defaults an empty category to General', () => {
    expect(validateProduct({ ...ok, category: '  ' }).value.category).toBe('General')
  })
})
