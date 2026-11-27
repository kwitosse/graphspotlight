import { expect, test } from '@playwright/test'

test('GPU force layout matches the CPU layout within tolerance', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/performance/layout-comparison/?nodes=240&iterations=80')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: 'Run layout comparison' }).click()
  await expect(graph).toHaveAttribute('data-comparison-ready', 'true', {
    timeout: 60_000
  })
  expect(errors).toEqual([])
  const evidence = await page.evaluate(
    () => window.__GRAPHORA_LAYOUT_COMPARISON__!
  )
  test.skip(
    evidence.gpu?.backend !== 'webgl',
    `No GPU solver here: ${evidence.gpu?.fallbackReason}`
  )
  const cpu = evidence.cpuMain!.quality
  const gpu = evidence.gpu!.quality
  expect(Math.abs(gpu.meanEdgeLength / cpu.meanEdgeLength - 1)).toBeLessThan(
    0.1
  )
  expect(Math.abs(gpu.boundsDiagonal / cpu.boundsDiagonal - 1)).toBeLessThan(
    0.1
  )
  expect(Math.abs(gpu.edgeLengthCv - cpu.edgeLengthCv)).toBeLessThan(0.1)
  expect(evidence.gpuRepeatMaxDelta).toBe(0)
  for (const key of ['setupMs', 'uploadMs', 'computeMs', 'readbackMs'])
    expect(evidence.gpu!.timings![key]).toBeGreaterThanOrEqual(0)
  // The Worker CPU path is measured including structured-clone transfer.
  expect(evidence.cpuWorker!.runMs).toBeGreaterThan(0)
})
