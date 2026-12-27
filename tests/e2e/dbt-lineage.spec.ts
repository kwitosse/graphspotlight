import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

const path = '/react/dbt-lineage/'
const file = (name: string, content: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(content))
})
/** A chain of models: m_0 feeds m_1, and so on. */
function chain(count: number) {
  const ids = Array.from({ length: count }, (_, i) => `model.big.m_${i}`)
  return {
    nodes: Object.fromEntries(
      ids.map((id) => [id, { name: id, resource_type: 'model' }])
    ),
    parent_map: Object.fromEntries(
      ids.map((id, i) => [id, i ? [ids[i - 1]] : []])
    )
  }
}
const parts = (page: Page) => ({
  details: page.getByRole('region', { name: 'Details' }),
  files: page.getByLabel('Open manifest.json'),
  scope: page.locator('.scope select'),
  count: page.locator('.scope output')
})

test('shows what depends on a model', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  const { details, scope, count } = parts(page)
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('orders')
  await expect(details).toContainText('Depends on it: 4')

  await page.getByRole('combobox', { name: /^Find/ }).fill('customer_he')
  await page.keyboard.press('Enter')
  await expect(details).toContainText('Failed further up')
  await details
    .getByRole('button', { name: /^stg_support_tickets/ })
    .first()
    .click()
  await expect(details).toContainText('Tests with a problem')

  await scope.selectOption('1')
  await expect(count).toHaveText('3 of 20')
  await expect(page.getByRole('option', { name: /^orders,/ })).toHaveCount(0)
  await page
    .getByRole('option', { name: /^customer_health,/ })
    .dispatchEvent('click')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'customer_health'
  )
  expect(errors).toEqual([])
})

test('follows a column through the project', async ({ page }) => {
  await page.goto(path)
  await page.getByLabel('Columns').check()
  const column = (model: string, name: string) =>
    page
      .locator('.column-card')
      .filter({ has: page.getByText(model, { exact: true }) })
      .getByRole('button', { name, exact: true })
  await column('stg_orders', 'order_id').click()
  await expect(column('orders', 'order_id')).toHaveAttribute(
    'data-on-path',
    'true'
  )
  await expect(column('order_status_history', 'order_id')).toHaveAttribute(
    'data-on-path',
    'true'
  )
  await expect(column('stg_payments', 'order_id')).not.toHaveAttribute(
    'data-on-path'
  )
  // A file without described columns has nothing to show.
  await parts(page).files.setInputFiles(file('manifest.json', chain(3)))
  await expect(page.getByLabel('Columns')).toHaveCount(0)
})

test('opens a large project around one model and sends nothing', async ({
  page
}) => {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const { details, files, scope, count } = parts(page)
  await files.setInputFiles(file('manifest.json', chain(400)))
  await expect(count).toHaveText('3 of 400')
  await scope.selectOption('null')
  await expect(page.getByText('400 items are too many to read')).toBeVisible()
  await page.getByRole('combobox', { name: /^Find/ }).fill('m_200')
  await page.keyboard.press('Enter')
  await scope.selectOption('2')
  await expect(count).toHaveText('5 of 400')
  await expect(details).toContainText('Depends on it: 199')
  expect(requests).toEqual([])
})

test('explains a wrong file and keeps the graph', async ({ page }) => {
  await page.goto(path)
  const { files, count } = parts(page)
  await files.setInputFiles(file('run_results.json', { results: [] }))
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Open manifest.json as well')
  await alert.getByRole('button', { name: 'Close' }).click()
  await expect(alert).toHaveCount(0)
  await expect(count).toHaveText('20 of 20')
})

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  await expect(parts(page).count).toHaveText('5 of 20')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})
