import { expect, test } from '@playwright/test'

type ReductionEngine = {
  viewSnapshot(): {
    edges: { id: string }[]
    nodes: { id: string; position?: unknown }[]
  }
  snapshot(): { edges: { id: string }[] }
  getViewport(): unknown
  getInteractionState(): { selectedEdgeIds: string[] }
}

declare global {
  interface Window {
    graphoraReductionEngine: ReductionEngine
  }
}

test('hides redundant dependencies with path evidence and keeps view state', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/bounded-traversal/')
  const section = page.getByRole('region', { name: 'Redundant dependencies' })
  const canvas = page.locator('#reduction-graph canvas')
  const status = page.locator('#reduction-status')
  const evidence = page.getByRole('list', { name: 'Hidden dependencies' })
  await section.scrollIntoViewIfNeeded()
  await expect(canvas).toBeVisible()
  await expect(status).toHaveText('Full view: 9 dependencies. 4 are redundant.')

  await page.getByLabel('Selected dependency').selectOption('app-logger')
  const state = () =>
    page.evaluate(() => {
      const engine = window.graphoraReductionEngine
      return {
        visible: engine.viewSnapshot().edges.map((edge) => edge.id),
        source: engine.snapshot().edges.length,
        positions: engine
          .viewSnapshot()
          .nodes.map((node) => JSON.stringify(node.position)),
        viewport: JSON.stringify(engine.getViewport()),
        selected: engine.getInteractionState().selectedEdgeIds
      }
    })
  const before = await state()
  const fullCanvas = await canvas.screenshot()

  await page.getByLabel('Hide redundant dependencies').check()
  await expect(status).toHaveText(
    'Reduced view: 5 of 9 dependencies visible; reachability is unchanged.'
  )
  await expect(evidence.getByRole('listitem')).toHaveCount(4)
  await expect(evidence).toContainText(
    'app-core (transitive) hidden: app → api → core via app-api, api-core'
  )
  await expect(evidence).toContainText(
    'api-core-2 (parallel) hidden: api → core via api-core'
  )
  await expect(evidence.locator('[data-edge-id="app-logger"]')).toContainText(
    '(selected, hidden in graph)'
  )
  const reduced = await state()
  expect(reduced.visible).toEqual([
    'app-api',
    'app-ui',
    'api-core',
    'ui-core',
    'core-logger'
  ])
  expect(reduced.source).toBe(9)
  expect(reduced.positions).toEqual(before.positions)
  expect(reduced.viewport).toBe(before.viewport)
  expect(reduced.selected).toEqual(['app-logger'])
  await expect
    .poll(async () => (await canvas.screenshot()).equals(fullCanvas))
    .toBe(false)

  await page.getByLabel('Protect the contract edge app → logger').check()
  await expect(status).toHaveText(
    'Reduced view: 6 of 9 dependencies visible; reachability is unchanged.'
  )
  await expect(evidence.getByRole('listitem')).toHaveCount(3)
  await expect(evidence).not.toContainText('app-logger')

  await page.getByLabel('Add a cycle logger → app').check()
  await expect(status).toContainText('Full view:')
  await expect(status).toContainText('not a DAG')
  await expect(evidence.getByRole('listitem')).toHaveCount(0)
  expect((await state()).visible).toHaveLength(10)

  await page.getByLabel('Add a cycle logger → app').uncheck()
  await page.getByLabel('Hide redundant dependencies').uncheck()
  const restored = await state()
  expect(restored.visible).toHaveLength(9)
  expect(restored.positions).toEqual(before.positions)
  expect(restored.viewport).toBe(before.viewport)
  expect(restored.selected).toEqual(['app-logger'])
  expect(errors).toEqual([])
})
