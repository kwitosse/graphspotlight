import { expect, test } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=packed-groups--compare-inventory&viewMode=story'

type CanvasPaint = {
  labels: string[]
  circles: { x: number; y: number; radius: number }[]
}

declare global {
  interface Window {
    packedPaint: CanvasPaint
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const paint: CanvasPaint = { labels: [], circles: [] }
    window.packedPaint = paint
    const context = CanvasRenderingContext2D.prototype
    const fillText = context.fillText
    context.fillText = function (label, x, y, maxWidth) {
      if (this.canvas.closest('[aria-label="Packed inventory circles"]'))
        paint.labels.push(label)
      return fillText.call(this, label, x, y, maxWidth)
    }
    const arc = context.arc
    context.arc = function (x, y, radius, start, end, counterclockwise) {
      if (this.canvas.closest('[aria-label="Packed inventory circles"]'))
        paint.circles.push({ x, y, radius })
      return arc.call(this, x, y, radius, start, end, counterclockwise)
    }
  })
  await page.goto(story)
})

test('packed-groups supports keyboard drilldown, reset, and return to the topology', async ({
  page
}) => {
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const scope = (name: string) =>
    page.getByRole('heading', { name, exact: true })
  const topology = page.getByRole('region', { name: 'Grouped topology' })
  await expect(topology.locator('canvas')).toBeVisible()

  await button('Packed circles').press('Enter')
  await expect(scope('Inventory')).toBeFocused()
  await button('Platform').press('Space')
  await expect(scope('Inventory / Platform')).toBeFocused()
  await button('Reserve').press('Enter')
  await expect(
    page.getByText('This group contains no inventory items.', { exact: true })
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button('Reserve')).toBeFocused()
  await button('Orders').press('Enter')
  await expect(scope('Inventory / Platform / Orders')).toBeFocused()
  await expect(button('API')).toHaveAttribute('data-source-id', '7')
  await expect(
    page
      .getByRole('list', { name: 'Items in this group' })
      .getByText('minimum-size circle')
  ).toBeVisible()
  await button('API').press('Enter')
  await expect(button('API')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toHaveText(
    'Selected API (source ID 7).'
  )

  await button('Reset to overview').press('Enter')
  await expect(scope('Inventory')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button('Grouped topology')).toBeFocused()
  await expect(topology.locator('canvas')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(
    'Selected API (source ID 7).'
  )
  await button('Packed circles').press('Enter')
  await button('Platform').press('Enter')
  await button('Orders').press('Enter')
  await expect(button('API')).toHaveAttribute('aria-pressed', 'true')
})

test('packed-groups paints labels selectively at different densities and hit-tests the same circles', async ({
  page
}) => {
  await page.setViewportSize({ width: 400, height: 700 })
  await page
    .getByRole('button', { name: 'Packed circles', exact: true })
    .click()
  const surface = page.getByRole('region', { name: 'Packed inventory circles' })
  const rootItem = await page
    .getByRole('list', { name: 'Items in this group' })
    .getByRole('button')
    .first()
    .textContent()
  const paint = () => page.evaluate(() => window.packedPaint)
  const resetPaint = () =>
    page.evaluate(() => {
      window.packedPaint.labels.length = 0
      window.packedPaint.circles.length = 0
    })
  const overview = await paint()
  expect(overview.circles.length).toBeGreaterThanOrEqual(20)
  expect(overview.labels).not.toContain('Probe')

  // Packing paints each direct circle before its descendants, and the list uses
  // the same direct order. A click anywhere in it can enter that direct group.
  const { x, y } = overview.circles[0]
  await surface.locator('canvas').click({ position: { x, y } })
  await expect(
    page.getByRole('heading', { name: 'Inventory / ' + rootItem })
  ).toBeFocused()
  await page.getByRole('button', { name: 'Reset to overview' }).click()

  await page.setViewportSize({ width: 1100, height: 900 })
  await page.getByRole('button', { name: 'Platform', exact: true }).click()
  await resetPaint()
  const labels = page.getByRole('checkbox', { name: 'Show circle labels' })
  await labels.uncheck()
  const unlabelled = await paint()
  expect(unlabelled.circles.length).toBeGreaterThan(0)
  expect(unlabelled.labels).toEqual([])
  await resetPaint()
  await labels.check()
  const labelled = await paint()
  expect(labelled.circles).toEqual(unlabelled.circles)
  expect(labelled.labels).toContain('Archive')

  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  const weighted = (await paint()).circles.slice(-4)
  await resetPaint()
  await page
    .getByRole('checkbox', { name: 'Size by inventory weight' })
    .uncheck()
  const equallySized = (await paint()).circles
    .slice(-3)
    .map(({ radius }) => radius)
  expect(new Set(weighted.slice(1).map(({ radius }) => radius)).size).toBe(3)
  expect(equallySized).toHaveLength(3)
  expect(new Set(equallySized).size).toBe(1)
})
