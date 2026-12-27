import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import type { GraphInputPolicy } from '@graphspotlight/interactions'
// The entry point of the components, which loads the code on demand.
import {
  createGraphInputController,
  loadRegionGesture
} from '@graphspotlight/interactions/internal'
import {
  createViewport,
  SlimCanvasGraphRenderer
} from '@graphspotlight/renderer'

const input = (x: number, y: number, shiftKey = true) => ({
  pointerId: 1,
  pointerType: 'mouse',
  point: { x, y },
  shiftKey
})

it('loads region selection when a policy asks for it and drops an earlier press', async () => {
  const renderer = new SlimCanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 400, height: 300 })
  })
  engine.loadGraph({
    nodes: [{ id: 'a', position: { x: 0, y: 0 } }],
    edges: []
  })
  let regionSelection: GraphInputPolicy['regionSelection'] = false
  const onRegionChange = vi.fn()
  const onCapture = vi.fn()
  const controller = createGraphInputController(engine, renderer, {
    policy: () => ({ regionSelection }),
    onRegionChange,
    onCapture
  })
  const select = () => {
    controller.pointerDown(input(100, 80))
    controller.pointerMove(input(300, 220))
    controller.pointerUp(input(300, 220))
  }
  const before = engine.getViewport()

  regionSelection = { shape: 'rectangle' }
  select()
  expect(onRegionChange.mock.calls).toEqual([
    [expect.objectContaining({ phase: 'rejected', reason: 'loading' })]
  ])
  expect(engine.getViewport()).toEqual(before)
  expect(engine.getInteractionState().selectedNodeIds).toEqual([])

  await loadRegionGesture()
  onRegionChange.mockClear()
  select()
  expect(onRegionChange.mock.calls.at(-1)![0]).toMatchObject({
    phase: 'applied',
    nodeHits: 1
  })
  expect(engine.getInteractionState().selectedNodeIds).toEqual(['a'])

  // The next press after a region is an ordinary one again.
  controller.pointerDown(input(20, 20, false))
  controller.pointerMove(input(60, 20, false))
  controller.pointerUp(input(60, 20, false))
  expect(engine.getViewport().center.x).toBe(before.center.x - 40)
  controller.dispose()
  engine.destroy()
})
