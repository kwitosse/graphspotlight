import { expect, test, type Page } from '@playwright/test'
import { tabToControl } from './support/keyboard.js'

async function report(page: Page) {
  return page
    .locator('#status')
    .evaluate((element) => JSON.parse((element as HTMLElement).dataset.report!))
}
test('shared stems are inspectable, focus restores individual geometry and SVG uses the routed paths', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/edge-bundling/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  expect((await report(page)).bundles).toBeGreaterThan(0)
  const canvas = page.locator('#graph canvas')
  const bundled = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await page.getByRole('button', { name: 'Export SVG' }).click()
  const routes = await page.locator('#status').evaluate((element) => {
    const doc = new DOMParser().parseFromString(
      (element as HTMLElement).dataset.svg!,
      'image/svg+xml'
    )
    return [...doc.querySelectorAll('path[fill="none"]')].map((path) =>
      path.getAttribute('d')!
    )
  })
  expect(routes.some((route) => (route.match(/L/g) ?? []).length >= 3)).toBe(
    true
  )
  const point = JSON.parse(
    (await page.locator('#graph').getAttribute('data-corridor-point'))!
  )
  const box = (await page.locator('#graph').boundingBox())!
  await page.mouse.click(box.x + point.x, box.y + point.y)
  await expect
    .poll(() => page.locator('#members li').count())
    .toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Clear focus' }).click()
  await page.getByRole('button', { name: 'Show the largest bundle' }).click()
  const focusButton = page.locator('#members button').first()
  const focused = (await focusButton.textContent())!.slice('Focus '.length)
  await focusButton.click()
  await expect(page.locator('#focus')).toHaveAttribute('data-edge-id', focused)
  await expect
    .poll(async () => (await report(page)).focusedFallbacks)
    .toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Use individual edges' }).click()
  await expect.poll(async () => (await report(page)).status).toBe('disabled')
  const individual = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  expect(individual).not.toBe(bundled)
  await page.getByRole('button', { name: 'Bundle edges', exact: true }).click()
  await page.getByRole('button', { name: 'Clear focus' }).click()
  await page.getByRole('button', { name: 'Keep branch 0' }).click()
  await expect.poll(async () => (await report(page)).edges).toBe(80)
  const before = await report(page)
  await page.getByRole('button', { name: 'Zoom 2×' }).click()
  await expect
    .poll(async () => (await report(page)).zoom)
    .toBeGreaterThan(before.zoom)
  expect(errors).toEqual([])
})

test('keyboard focus follows the remaining corridor actions when a route becomes individual', async ({
  page
}) => {
  await page.goto('/vanilla/edge-bundling/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const inspect = page.getByRole('button', { name: 'Show the largest bundle' })
  await inspect.focus()
  await page.keyboard.press('Enter')

  const memberButtons = page.locator('#members').getByRole('button')
  const firstName = (await memberButtons.nth(0).innerText()).trim()
  const secondName = (await memberButtons.nth(1).innerText()).trim()
  const thirdName = (await memberButtons.nth(2).innerText()).trim()
  const first = page.getByRole('button', { name: firstName, exact: true })
  const second = page.getByRole('button', { name: secondName, exact: true })
  const third = page.getByRole('button', { name: thirdName, exact: true })
  for (const name of ['Clear focus', 'Keep branch 0', 'Zoom 2×']) {
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name, exact: true })).toBeFocused()
  }
  await tabToControl(page)
  await expect(first).toBeFocused()

  const focusedEdge = page.locator('#focus')
  await page.keyboard.press('Enter')
  await expect(focusedEdge).toHaveAttribute(
    'data-edge-id',
    firstName.slice('Focus '.length)
  )
  await expect
    .poll(async () => (await report(page)).focusedFallbacks)
    .toBeGreaterThan(0)
  await expect(first).toHaveCount(0)
  await expect(second).toBeFocused()

  await page.keyboard.press('Space')
  await expect(focusedEdge).toHaveAttribute(
    'data-edge-id',
    secondName.slice('Focus '.length)
  )
  await expect(second).toHaveCount(0)
  await expect(third).toBeFocused()
})

test('dense default budget falls back before the explicit 15k-edge opt-in', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/edge-bundling/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: '1,000 nodes', exact: true }).click()
  await expect.poll(async () => (await report(page)).edges).toBe(3000)
  expect((await report(page)).bundles).toBeGreaterThan(0)
  await page.getByRole('button', { name: '5,000 nodes', exact: true }).click()
  await expect.poll(async () => (await report(page)).edges).toBe(15000)
  expect((await report(page)).fallbackReason).toBe('edge-budget')
  await page
    .getByRole('button', {
      name: 'Allow 15,000 edges (slow)',
      exact: true
    })
    .click()
  // The button says it is slow: WebKit alone needs four seconds.
  await expect
    .poll(async () => (await report(page)).bundles, { timeout: 20_000 })
    .toBeGreaterThan(0)
  expect((await report(page)).edgeBudget).toBe(15000)
  expect(errors).toEqual([])
})
