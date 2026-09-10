import { expect, test, type Page } from '@playwright/test'

async function openExplorer(page: Page) {
  await page.goto('/react/explorer/')
  await expect(
    page.getByRole('heading', { name: 'Dependency explorer' })
  ).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
}

test('find a service, inspect a dependency, navigate to its neighbor and reset', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openExplorer(page)
  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Inspect connection to Payments',
      exact: true
    })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Connection', exact: true })
  ).toBeVisible()
  await expect(page.getByLabel('Selection details')).toContainText(
    'Authorize a payment'
  )
  await page
    .getByRole('button', { name: 'Inspect Payments', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Payments', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
  await expect(page.locator('.canvas-footer')).toContainText(
    '12 components · 16 connections'
  )
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('filters remove endpoints, clear hidden selection and recover from an empty view', async ({
  page
}) => {
  await openExplorer(page)
  await page.getByRole('button', { name: 'Explore Orders' }).click()
  await page.getByRole('checkbox', { name: 'Service', exact: true }).uncheck()
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  await expect(page.locator('.canvas-footer')).toContainText(
    '5 components · 0 connections'
  )
  for (const name of ['Client', 'Data store', 'Messaging'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck()
  await expect(page.getByText('All component types are hidden.')).toBeVisible()
  await page.getByRole('button', { name: 'Show all components' }).click()
  await expect(page.locator('.canvas-footer')).toContainText(
    '12 components · 16 connections'
  )
  await page
    .getByLabel('Find a component', { exact: true })
    .fill('not-a-component')
  await expect(
    page.getByText('No matching components.', { exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(page.locator('.component-list button')).toHaveCount(12)
})

test('layout switching, real edge picking, wheel zoom and keyboard navigation', async ({
  page
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await openExplorer(page)
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  const canvas = page.locator('canvas')
  const box = (await canvas.boundingBox())!
  const zoom =
    Number(
      (await page.getByLabel('Zoom level').textContent())!.replace('%', '')
    ) / 100
  // Pick the unambiguous Storefront → API Gateway segment in the top grid row.
  await page.mouse.click(
    box.x + box.width / 2 - 155 * zoom,
    box.y + box.height / 2 - 120 * zoom
  )
  await expect(
    page.getByRole('heading', { name: 'Connection', exact: true })
  ).toBeVisible()
  await expect(page.locator('.connection-title')).toHaveText(
    'Storefront → API Gateway'
  )
  const before = await page.getByLabel('Zoom level').textContent()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -180)
  await expect(page.getByLabel('Zoom level')).not.toHaveText(before!)
  await page.locator('.graph-surface').focus()
  const pixels = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(pixels)
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  const beforeHierarchical = await canvas.evaluate(
    (element: HTMLCanvasElement) => element.toDataURL()
  )
  await page.getByLabel('Layout', { exact: true }).selectOption('hierarchical')
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue(
    'hierarchical'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(beforeHierarchical)
  await page.getByLabel('Layout', { exact: true }).selectOption('circular')
  await page.getByLabel('Layout', { exact: true }).selectOption('force')
  await expect(canvas).toBeVisible()
  expect(errors).toEqual([])
})

test('mobile controls and keyboard component selection remain usable', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openExplorer(page)
  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  const result = page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
  await result.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
})
