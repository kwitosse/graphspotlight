import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Service, ServiceData } from '../src/graph'

const service = (id: string, name: string, team: string): Service => ({
  id,
  name,
  team,
  status: name === 'Payments' ? 'down' : 'ok'
})
const shop: ServiceData = {
  services: [
    service('s1', 'Gateway', 'Platform'),
    service('s2', 'Orders', 'Shop'),
    service('s3', 'Payments', 'Billing')
  ],
  calls: [
    { from: 's1', to: 's2' },
    { from: 's2', to: 's3' }
  ]
}

const serve = (page: Page, json: ServiceData) =>
  page.route('**/api/services.json', (route) => route.fulfill({ json }))
const item = (page: Page, name: string) =>
  page.getByRole('option', { name, exact: true })
const details = (page: Page) => page.getByRole('region', { name: 'Details' })
const graph = (page: Page) =>
  page.getByRole('group', { name: 'Services and their calls' })

/** Waits for the layout, then returns the node's place in the graph element. */
async function pointOf(page: Page, id: string) {
  const point = await page.waitForFunction((id) => window.nodePoint?.(id), id)
  return (await point.jsonValue())!
}

test.beforeEach(async ({ page }) => {
  await serve(page, shop)
  await page.goto('/')
})

test('an item of the hidden list opens the details', async ({ page }) => {
  await item(page, 'Payments').dispatchEvent('click')
  await expect(details(page)).toContainText(
    'Payments: team Billing, status down'
  )
})

test('the keyboard reaches a node and selects it', async ({ page }) => {
  await expect(item(page, 'Orders')).toBeAttached()
  await page.getByRole('button', { name: 'Refresh' }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(details(page)).toContainText('Orders: team Shop, status ok')
})

test('a click on a drawn node opens the details', async ({ page }) => {
  await graph(page).click({ position: await pointOf(page, 's2') })
  await expect(details(page)).toContainText('Orders: team Shop, status ok')
})

test('the team filter hides the other services', async ({ page }) => {
  await expect(item(page, 'Gateway')).toBeAttached()
  await page.getByLabel('Team').selectOption('Billing')
  await expect(item(page, 'Gateway')).not.toBeAttached()
  await expect(item(page, 'Payments')).toBeAttached()
})

test('an empty answer is not a blank page', async ({ page }) => {
  await serve(page, { services: [], calls: [] })
  await page.reload()
  await expect(page.getByText('No services yet.')).toBeVisible()
})

test('a failed request is reported', async ({ page }) => {
  await page.route('**/api/services.json', (route) =>
    route.fulfill({ status: 500, json: { message: 'Database is down' } })
  )
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(/could not be loaded/)
})

test('new data adds a service and moves nothing', async ({ page }) => {
  const before = await pointOf(page, 's3')
  await serve(page, {
    services: [...shop.services, service('s4', 'Invoices', 'Billing')],
    calls: [...shop.calls, { from: 's2', to: 's4' }]
  })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(item(page, 'Invoices')).toBeAttached()
  expect(await pointOf(page, 's3')).toEqual(before)
})

test('axe finds no problems', async ({ page }) => {
  await expect(item(page, 'Orders')).toBeAttached()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
})

test('a service that is down is drawn in red', async ({ page }) => {
  const { x, y } = await pointOf(page, 's3')
  const box = (await graph(page).boundingBox())!
  await expect(page).toHaveScreenshot('down.png', {
    clip: { x: box.x + x - 12, y: box.y + y - 12, width: 24, height: 24 }
  })
})
