import { expect, test } from '@playwright/test'

test('rectangle focus respects padding and pan/wheel honor hard bounds without source writes', async ({
  page
}) => {
  await page.goto('/vanilla/interaction/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const read = async () =>
    JSON.parse(
      (await page.locator('#navigation-state').getAttribute('data-state'))!
    ) as {
      sourceVersion: number
      viewport: {
        width: number
        height: number
        zoom: number
        center: { x: number; y: number }
      }
      extent: { minX: number; maxX: number; minY: number; maxY: number } | null
      corners: { x: number; y: number }[]
    }
  const initial = await read()
  await page
    .getByRole('button', { name: 'Focus left region', exact: true })
    .click()
  await expect
    .poll(async () => (await read()).viewport.zoom)
    .not.toBe(initial.viewport.zoom)
  const focused = await read()
  expect(focused.corners[0].x).toBeGreaterThanOrEqual(48 - 0.001)
  expect(focused.corners[0].y).toBeGreaterThanOrEqual(24 - 0.001)
  expect(focused.corners[1].x).toBeLessThanOrEqual(
    focused.viewport.width - 24 + 0.001
  )
  expect(focused.corners[1].y).toBeLessThanOrEqual(
    focused.viewport.height - 48 + 0.001
  )
  await page
    .getByRole('checkbox', { name: 'Limit camera', exact: true })
    .check()
  const box = (await page.locator('#graph').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -600)
  await expect
    .poll(async () => (await read()).viewport.zoom)
    .toBeGreaterThan(focused.viewport.zoom)
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 20, box.y + 20, { steps: 5 })
    await page.mouse.up()
  }
  await expect
    .poll(async () => {
      const current = await read(),
        span = current.viewport.width / current.viewport.zoom
      const expected = span > 800 ? 0 : -400 + span / 2
      return Math.abs(current.viewport.center.x - expected)
    })
    .toBeLessThan(0.005)
  const after = await read(),
    viewport = after.viewport,
    extent = after.extent!
  const span = viewport.width / viewport.zoom
  if (span > extent.maxX - extent.minX)
    expect(viewport.center.x).toBeCloseTo((extent.minX + extent.maxX) / 2)
  else expect(viewport.center.x).toBeCloseTo(extent.minX + span / 2)
  expect(after.sourceVersion).toBe(initial.sourceVersion)
  await expect(page.locator('#graph canvas')).toBeVisible()
})
