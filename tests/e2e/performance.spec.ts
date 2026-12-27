import { expect, test, type Page } from '@playwright/test'

test('performance example runs force layout in a real browser Worker', async ({
  page
}) => {
  const errors = watchErrors(page)
  const workerUrls: string[] = []
  page.on('worker', (worker) => workerUrls.push(worker.url()))
  await page.goto(
    '/performance/medium-graph/?nodes=180&density=1.8&shape=dense-hubs&seed=17&iterations=20'
  )
  const graph = page.locator('#graph')

  await expect(graph).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  const evidence = await page.evaluate(() => window.__GRAPHORA_PERFORMANCE__)
  expect(evidence).toMatchObject({
    fixture: {
      nodeCount: 180,
      edgeCount: 324,
      density: 1.8,
      shape: 'dense-hubs',
      fixtureSeed: 17,
      hubCount: 2,
      maximumDegree: expect.any(Number),
      iterations: 20,
      layoutSeed: 82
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

  await page.getByRole('button', { name: 'Test interaction' }).click()
  await expect(graph).toHaveAttribute('data-interaction-ready', 'true')
  const workloadEvidence = await page.evaluate(
    () => window.__GRAPHORA_PERFORMANCE__
  )
  expect(workloadEvidence?.workload).toMatchObject({
    pickingIterations: 5,
    highlightedNodeCount: expect.any(Number),
    highlightedEdgeCount: expect.any(Number)
  })
  for (const metric of [
    'panRenderBoundaryMs',
    'zoomRenderBoundaryMs',
    'nodeHitPickingMs',
    'fullSceneMissPickingMs',
    'highlightDerivationMs',
    'highlightScheduleAndSnapshotMs',
    'highlightCanvasRenderMs',
    'highlightRenderBoundaryMs'
  ] as const) {
    const value = workloadEvidence?.measurements[metric]
    expect(value).toEqual(expect.any(Number))
    expect(value).toBeGreaterThanOrEqual(0)
  }
  expect(errors).toEqual([])
})

test('readable appearance reduces label collisions on the same fixture', async ({
  page
}) => {
  const path = '/performance/medium-graph/?nodes=180&seed=20260910'
  const evidence = async (url: string) => {
    await page.goto(url)
    await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
    return (await page.evaluate(() => window.__GRAPHORA_PERFORMANCE__))!
  }
  const baseline = await evidence(path)
  const readable = await evidence(`${path}&appearance=readable&labelMs=1000`)
  expect(readable.fixture).toEqual(baseline.fixture)
  expect(readable.labelWorkload.sourceLabels).toBe(
    baseline.labelWorkload.sourceLabels
  )
  expect(readable.labelWorkload.drawnLabels).toBeGreaterThan(0)
  expect(readable.labelWorkload.drawnLabels).toBeLessThanOrEqual(
    baseline.labelWorkload.drawnLabels
  )
})

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}

test('Canvas lifecycle releases mounted DOM and cached scenes repeatedly', async ({
  page
}) => {
  const errors = watchErrors(page)
  await page.goto('/performance/medium-graph/?nodes=40&iterations=2')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const before = await page.locator('canvas').count()
  const result = await page.evaluate(() =>
    window.__GRAPHORA_LIFECYCLE__!(5, 100)
  )
  expect(result).toMatchObject({ cycles: 5, mounts: 10, remainingHostNodes: 0 })
  expect(await page.locator('canvas').count()).toBe(before)
  expect(errors).toEqual([])
})
