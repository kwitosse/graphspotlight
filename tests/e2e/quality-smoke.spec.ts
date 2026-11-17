import { expect, test } from '@playwright/test'

test('small combined public-API workload uses real features and releases ownership without timing assertions', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/performance/combined-quality/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const report = await page.evaluate(() =>
    window.__GRAPHORA_QUALITY__.run({ nodeCount: 25 })
  )
  expect(report.baseFacts.assetsReady).toBe(8)
  expect(report.baseFacts.htmlCards).toBeLessThanOrEqual(20)
  expect(report.routes.producedRoutes).toBeGreaterThan(0)
  expect(report.routes.obstacleNodes).toBeLessThanOrEqual(48)
  expect(report.ownership.peak.workers).toBe(1)
  expect(report.ownership.peak.requests).toBeGreaterThan(0)
  expect(report.ownership.peak.observers).toBeGreaterThan(0)
  expect(Object.values(report.ownership.final)).toEqual(
    expect.arrayContaining([0])
  )
  expect(
    Object.values(report.ownership.final).every((value) => value === 0)
  ).toBe(true)
  expect(report.ownership).toMatchObject({
    hostChildren: 0,
    auxiliaryChildren: 0,
    imageEntries: 0,
    retainedImagePixels: 0,
    pendingLoads: 0
  })
  expect(
    Object.values(report.measurements).every(
      (value) => Number.isFinite(value) && value >= 0
    )
  ).toBe(true)
  expect(report.exports.pngOmittedLayers).toContain('quality-html')
  expect(report.exports.svgOmittedLayers).toContain('quality-html')
  await expect(page.locator('[data-quality-host]')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('repeated small combined sessions dispose native companion/minimap/image and async work', async ({
  page
}) => {
  await page.goto('/performance/combined-quality/')
  const report = await page.evaluate(() =>
    window.__GRAPHORA_QUALITY__.lifecycle(2, 25)
  )
  expect(report.allDisposed).toBe(true)
  expect(report.reports).toHaveLength(2)
  for (const sample of report.reports)
    expect(sample.ownership).toMatchObject({
      hostChildren: 0,
      auxiliaryChildren: 0,
      imageEntries: 0,
      pendingLoads: 0
    })
  await expect(page.locator('[data-quality-host]')).toHaveCount(0)
})
