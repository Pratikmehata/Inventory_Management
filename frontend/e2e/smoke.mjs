// Real-browser smoke test against a running stack.
//   BASE_URL=http://localhost:5173 CHROME_PATH=/usr/bin/google-chrome API_KEY=... node e2e/smoke.mjs
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const API_KEY = process.env.API_KEY || ''
const name = `E2E ${Date.now()}`

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const problems = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`console.${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
// Aborted requests are expected: the app cancels in-flight loads on unmount / re-render.
page.on('requestfailed', (r) => { if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) problems.push(`requestfailed: ${r.url()}`) })
page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) problems.push(`5xx: ${r.url()}`) })

await page.goto(BASE)
await page.getByRole('heading', { name: 'Inventory' }).waitFor()
await page.getByLabel('Inventory summary').waitFor()

if (API_KEY) {
  await page.getByLabel(/API key/).fill(API_KEY)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
}

// create
await page.getByLabel('Name', { exact: true }).fill(name)
await page.getByLabel('Quantity').fill('7')
await page.getByLabel('Unit price (USD)').fill('3.50')
await page.getByRole('button', { name: 'Add product' }).click()
await page.getByText('Product added').waitFor()
await page.getByRole('heading', { name }).waitFor()

// search narrows the list
await page.getByLabel('Search products').fill(name)
await page.getByRole('heading', { name }).waitFor()

// edit
await page.getByRole('button', { name: `Edit ${name}` }).click()
const dlg = page.getByRole('dialog')
await dlg.getByLabel('Quantity').fill('9')
await dlg.getByRole('button', { name: 'Save changes' }).click()
await page.getByText('Product updated').waitFor()
await page.locator('article', { hasText: name }).getByText('$31.50').waitFor() // 9 * 3.50

// delete (with confirmation)
await page.getByRole('button', { name: `Delete ${name}` }).click()
await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
await page.getByText(/No products match/).waitFor()

// dark theme toggles without breaking layout
await page.getByLabel('Theme').selectOption('dark')
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')

if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true })
await browser.close()
assert.deepEqual(problems, [], `browser problems:\n${problems.join('\n')}`)
console.log('E2E OK: create → search → edit → delete → theme, no console errors')
