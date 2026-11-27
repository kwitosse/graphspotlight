import { expect, test } from '@playwright/test'

test('density overview is derived, keeps nodes pickable and drills down', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1000, height: 760 })
  await page.goto(
    '/performance/renderer-comparison/?nodes=300&density=1.8&layout=main&renderer=canvas&overview=density&overviewMinNodes=100'
  )
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })

  // Zoom in: individual nodes, no overview.
  await page.evaluate(() => {
    const { engine } = window.__graphoraRendererComparison!
    engine.setViewport({ zoom: 2 })
  })
  await expect(graph).toHaveAttribute('data-overview', /off|^$/)
  await expect(page.locator('#densest')).toBeHidden()

  // Zoom out: derived overview turns on and says so.
  const before = await graph.screenshot()
  await page.evaluate(() => {
    const { engine } = window.__graphoraRendererComparison!
    engine.setViewport({ zoom: 0.35 })
  })
  await expect(graph).toHaveAttribute('data-overview', 'density')
  await expect(page.locator('#overview')).toContainText('derived')
  expect(Buffer.compare(before, await graph.screenshot())).not.toBe(0)

  // Nodes stay pickable above the underlay.
  const picked = await page.evaluate(() => {
    const { engine, density } = window.__graphoraRendererComparison!
    const state = density!.getState()
    const node = engine.snapshot().nodes[0]
    const viewport = engine.getViewport()
    const point = {
      x:
        (node.position.x - viewport.center.x) * viewport.zoom +
        viewport.width / 2,
      y:
        (node.position.y - viewport.center.y) * viewport.zoom +
        viewport.height / 2
    }
    return {
      active: state.active,
      members: state.grid!.cells.reduce(
        (sum, cell) => sum + cell.nodeIds.length,
        0
      ),
      nodeCount: engine.snapshot().nodes.length,
      hit: engine.pick(point)?.type ?? null
    }
  })
  expect(picked.active).toBe(true)
  expect(picked.members).toBe(picked.nodeCount)
  expect(picked.hit).toBe('node')

  // Keyboard drill-down: select the densest cell's members and zoom to them.
  const densest = page.locator('#densest')
  await densest.focus()
  await page.keyboard.press('Enter')
  await expect(graph).toHaveAttribute('data-drilled-cell', /-?\d+:-?\d+/)
  const after = await page.evaluate(() => {
    const { engine } = window.__graphoraRendererComparison!
    return {
      selected: engine.getInteractionState().selectedNodeIds.length,
      zoom: engine.getViewport().zoom
    }
  })
  expect(after.selected).toBeGreaterThan(0)
  expect(after.zoom).toBeGreaterThan(0.75)
  await expect(graph).toHaveAttribute('data-overview', 'off')
  expect(errors).toEqual([])
})
