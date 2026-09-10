import { expect, test, type Page } from '@playwright/test'

test('performance example runs force layout in a real browser Worker', async ({
  page
}) => {
  const errors = watchErrors(page)
  const workerUrls: string[] = []
  page.on('worker', (worker) => workerUrls.push(worker.url()))
  await page.goto(
    '/performance/medium-graph/?nodes=180&density=1.8&iterations=20'
  )
  const graph = page.locator('#graph')

  await expect(graph).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  const evidence = await page.evaluate(() => window.__GRAPHORA_PERFORMANCE__)
  expect(evidence).toMatchObject({
    fixture: {
      nodeCount: 180,
      edgeCount: 324,
      density: 1.8,
      iterations: 20,
      seed: 82
    },
    layoutMode: 'worker',
    measurements: {
      layoutComputationMs: expect.any(Number),
      resultApplicationMs: expect.any(Number),
      firstRenderMs: expect.any(Number),
      readyMs: expect.any(Number)
    }
  })
  expect(workerUrls).toHaveLength(1)
  expect(workerUrls[0]).toContain('force-worker')

  await page.getByRole('button', { name: 'Select benchmark node' }).click()
  await expect(graph).toHaveAttribute('data-interaction-ready', 'true')
  expect(
    await page.evaluate(
      () => window.__GRAPHORA_PERFORMANCE__?.measurements.interactionMs
    )
  ).toEqual(expect.any(Number))
  expect(errors).toEqual([])
})

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}
