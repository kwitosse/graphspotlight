// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE as SIZE } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { createViewport, CanvasGraphRenderer } from '@graphspotlight/renderer'

const node = (id: string, x: number, y: number, width = 40, height = 20) => ({
  id,
  position: { x, y },
  attributes: { [SIZE]: { width, height } }
})
type Node = ReturnType<typeof node>

let surface: HTMLElement
beforeEach(() => {
  surface = document.createElement('div')
})

/** World and screen share their scale. The middle of the view is (0, 0). */
async function setup(
  nodes: readonly Node[],
  snapDrag: GraphInputPolicy['snapDrag'] = true,
  more: GraphInputPolicy = {}
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: { nodes, edges: [] },
    viewport: createViewport({ width: 800, height: 600 })
  })
  const onDragEnd = vi.fn()
  const input = createGraphInputController(engine, renderer, {
    surface,
    policy: { snapDrag, ...more },
    onDragEnd
  })
  const at = (x: number, y: number, ctrlKey = false) => ({
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    ctrlKey,
    point: { x: x + 400, y: y + 300 }
  })
  // The first event asks for the code.
  input.pointerMove(at(390, 290))
  await vi.dynamicImportSettled()
  const place = (id: string) => engine.store.getNode(id)!.position
  const lines = () => surface.querySelector('path')?.getAttribute('d') ?? ''
  return { engine, input, at, place, lines, onDragEnd }
}

it('lines up centers and shows the line until the release', async () => {
  const { input, at, place, lines, onDragEnd } = await setup([
    node('a', 0, 0),
    node('b', 100, 100)
  ])
  input.pointerDown(at(0, 0))
  input.pointerMove(at(96, 30))
  expect(place('a')).toEqual({ x: 100, y: 30 })
  expect(lines()).toBe('M500.0 320.0V410.0')
  // Beyond six pixels the node follows the pointer again.
  input.pointerMove(at(93, 30))
  expect(place('a')).toEqual({ x: 93, y: 30 })
  expect(lines()).toBe('')
  input.pointerMove(at(97, 98))
  expect(place('a')).toEqual({ x: 100, y: 100 })
  input.pointerUp(at(97, 98))
  expect(onDragEnd.mock.calls[0]![0].position).toEqual({ x: 100, y: 100 })
  expect(surface.childElementCount).toBe(0)
})

it('lines up edges of nodes with other sizes', async () => {
  const { input, at, place } = await setup([
    node('a', 0, 0),
    node('wide', 100, 100, 120, 20)
  ])
  input.pointerDown(at(0, 0))
  // The left edges meet at 40.
  input.pointerMove(at(63, 40))
  expect(place('a')).toEqual({ x: 60, y: 40 })
  // The right edge of one meets the left edge of the other.
  input.pointerMove(at(17, 40))
  expect(place('a')).toEqual({ x: 20, y: 40 })
})

it('keeps equal gaps between and next to others', async () => {
  const { input, at, place, lines } = await setup(
    [node('a', 0, -200), node('b', -100, 0), node('c', 130, 0)],
    { guides: false }
  )
  input.pointerDown(at(0, -200))
  input.pointerMove(at(12, 3))
  expect(place('a')).toEqual({ x: 15, y: 3 })
  expect(lines()).toContain('M320.0')
  input.pointerUp(at(12, 3))

  input.pointerDown(at(15, 3))
  // The gap from -80 to 110 is 190 wide, so the next node begins at 340.
  input.pointerMove(at(357, 3))
  expect(place('a')).toEqual({ x: 360, y: 3 })
})

it('puts the node on a grid where nothing else fits', async () => {
  const { input, at, place } = await setup(
    [node('a', 3, 4), node('b', 100, 200)],
    { grid: { x: 20, y: 50 } }
  )
  input.pointerDown(at(3, 4))
  input.pointerMove(at(34, 60))
  expect(place('a')).toEqual({ x: 40, y: 50 })
  // A neighbor beside the grid comes first.
  input.pointerMove(at(98, 60))
  expect(place('a')).toEqual({ x: 100, y: 50 })
})

it('moves freely with Ctrl and without the option', async () => {
  const nodes = [node('a', 0, 0), node('b', 100, 100)]
  const held = await setup(nodes)
  held.input.pointerDown(held.at(0, 0))
  held.input.pointerMove(held.at(96, 30))
  held.input.pointerMove(held.at(96, 30, true))
  expect(held.place('a')).toEqual({ x: 96, y: 30 })
  expect(held.lines()).toBe('')

  const off = await setup(nodes, false)
  off.input.pointerDown(off.at(0, 0))
  off.input.pointerMove(off.at(96, 30))
  expect(off.place('a')).toEqual({ x: 96, y: 30 })
})

it.each([false, true])(
  'lines up again after Ctrl, also with a selection: %s',
  async (dragSelectedNodes) => {
    const { engine, input, at, place, lines } = await setup(
      [node('a', 0, 0), node('b', 100, 100)],
      true,
      { dragSelectedNodes }
    )
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['a']
    })
    input.pointerDown(at(0, 0))
    input.pointerMove(at(50, 30))
    input.pointerMove(at(60, 30, true))
    expect(lines()).toBe('')
    input.pointerMove(at(97, 30))
    expect(place('a')).toEqual({ x: 100, y: 30 })
  }
)

it.each([false, true])(
  'lines up when the option comes on during a drag, selection: %s',
  async (dragSelectedNodes) => {
    // As when the code arrives in the middle of the first drag.
    const policy = { snapDrag: false, dragSelectedNodes }
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      renderer,
      graph: { nodes: [node('a', 0, 0), node('b', 100, 100)], edges: [] },
      viewport: createViewport({ width: 800, height: 600 })
    })
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['a']
    })
    const input = createGraphInputController(engine, renderer, {
      surface,
      policy: () => policy
    })
    const at = (x: number, y: number) => ({
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      point: { x: x + 400, y: y + 300 }
    })
    input.pointerDown(at(0, 0))
    input.pointerMove(at(60, 30))
    policy.snapDrag = true
    input.pointerMove(at(61, 30))
    await vi.dynamicImportSettled()
    input.pointerMove(at(97, 30))
    expect(engine.store.getNode('a')!.position).toEqual({ x: 100, y: 30 })
  }
)

it('lines up a selection by its outline and keeps its shape', async () => {
  const { engine, input, at, place } = await setup(
    [node('a', 0, 0), node('b', 60, 0), node('c', 200, 150)],
    true,
    { dragSelectedNodes: true }
  )
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['a', 'b']
  })
  input.pointerDown(at(0, 0))
  // The right edge of b comes to 178, near the left edge of c at 180.
  input.pointerMove(at(98, 40))
  expect(place('a')).toEqual({ x: 100, y: 40 })
  expect(place('b')).toEqual({ x: 160, y: 40 })
})

it('does not line up with nodes outside the view', async () => {
  const { input, at, place } = await setup([
    node('a', 0, 0),
    node('far', 100, 900)
  ])
  input.pointerDown(at(0, 0))
  input.pointerMove(at(97, 30))
  expect(place('a')).toEqual({ x: 97, y: 30 })
})

it('returns to the start when a drag is cancelled', async () => {
  const { input, at, place, onDragEnd } = await setup(
    [node('a', 1, 2), node('b', 100, 100)],
    { grid: 10 },
    { dragCancelBehavior: 'restore' }
  )
  input.pointerDown(at(1, 2))
  input.pointerMove(at(50, 30))
  input.pointerCancel(1, 'escape')
  expect(onDragEnd).toHaveBeenCalledOnce()
  expect(place('a')).toEqual({ x: 1, y: 2 })
  expect(surface.childElementCount).toBe(0)
})

it('names a wrong option', async () => {
  const { input, at } = await setup([node('a', 0, 0)], { grid: -1 })
  input.pointerDown(at(0, 0))
  expect(() => input.pointerMove(at(50, 30))).toThrow('snapDrag')
})
