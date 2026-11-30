import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  contextMenuEventFromPick,
  createGraphInputController
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const point = { x: 220, y: 150 }
const viewport = createViewport({ width: 400, height: 300 })
const graph = {
  nodes: [
    { id: 'lower', position: { x: 0, y: 0 } },
    {
      id: 'upper',
      position: { x: 60, y: 0 },
      attributes: { 'graphora:style': { shape: 'square' as const } }
    }
  ],
  edges: []
}

it.each([
  ['Canvas', () => new CanvasGraphRenderer()],
  ['WebGL', () => new WebGLGraphRenderer()]
])(
  'picks the upper painted node in %s for hover, click, context and drag',
  (_backend, makeRenderer) => {
    const renderer = makeRenderer()
    const engine = createGraphEngine({
      graph,
      renderer,
      viewport,
      theme: { node: { radius: 50 } }
    })
    const onHoverChange = vi.fn()
    const onClick = vi.fn()
    const onDragStart = vi.fn()
    const input = createGraphInputController(engine, renderer, {
      onHoverChange,
      onClick,
      onDragStart
    })
    const pointer = { pointerId: 1, pointerType: 'mouse', point, button: 0 }
    const hit = { type: 'node', nodeId: 'upper', distance: 40 }
    try {
      expect(engine.pick(point)).toMatchObject(hit)
      input.pointerMove(pointer)
      expect(onHoverChange).toHaveBeenCalledWith(expect.objectContaining(hit))
      input.pointerDown(pointer)
      input.pointerUp(pointer)
      expect(onClick.mock.calls[0][0]).toMatchObject(hit)
      expect(
        contextMenuEventFromPick(engine.pick(point), viewport)
      ).toMatchObject({
        type: 'node:context-menu',
        nodeId: 'upper'
      })
      onDragStart.mockClear()
      input.pointerDown(pointer)
      input.pointerMove({ ...pointer, point: { x: point.x + 10, y: point.y } })
      expect(onDragStart.mock.calls[0][0]).toMatchObject({ nodeId: 'upper' })
    } finally {
      input.dispose()
      engine.destroy()
    }
  }
)

it('picks the highest containing custom visual and respects its transparent hole', () => {
  const renderer = new CanvasGraphRenderer({
    visuals: {
      node: (node) =>
        node.id === 'ring'
          ? {
              bounds: () => ({ minX: -30, minY: -30, maxX: 30, maxY: 30 }),
              draw() {},
              hitTest: ({ x, y }) => {
                const radius = Math.hypot(x, y)
                return radius >= 10 && radius <= 30
              }
            }
          : null
    }
  })
  const engine = createGraphEngine({
    graph: {
      ...graph,
      nodes: [...graph.nodes, { id: 'ring', position: { x: 33, y: 0 } }]
    },
    renderer,
    viewport,
    theme: { node: { radius: 50 } }
  })
  try {
    expect(engine.pick(point)).toMatchObject({ type: 'node', nodeId: 'ring' })
    expect(engine.pick({ x: 233, y: 150 })).toMatchObject({
      type: 'node',
      nodeId: 'upper'
    })
  } finally {
    engine.destroy()
  }
})
