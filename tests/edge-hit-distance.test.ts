import { expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  distanceToEdgePath,
  type CanvasEdgeVisual,
  type EdgePathGeometry,
  type ScreenPoint
} from '@graphspotlight/renderer'

const point = { x: 400, y: 300 }
const viewport = createViewport({ width: 800, height: 600 })
const graph = {
  nodes: [
    { id: 'a', position: { x: -200, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 } },
    { id: 'c', position: { x: -200, y: 8 } },
    { id: 'd', position: { x: 200, y: 8 } }
  ],
  edges: [
    { id: 'near', source: 'a', target: 'b' },
    { id: 'far', source: 'c', target: 'd' }
  ]
}
const bounds = () => ({ minX: 0, minY: 200, maxX: 800, maxY: 400 })
const measured: CanvasEdgeVisual = {
  bounds,
  draw() {},
  hitTest(point, { geometry }) {
    const distance = distanceToEdgePath(point, geometry)
    return distance <= 10 ? distance : false
  }
}
const legacy: CanvasEdgeVisual = {
  ...measured,
  hitTest(point, { geometry }) {
    return distanceToEdgePath(point, geometry) <= 10
  }
}

function scene(
  edge: (id: string) => CanvasEdgeVisual | null,
  input = graph,
  zoom = 1
) {
  const renderer = new CanvasGraphRenderer({
    visuals: { edge: (current) => edge(String(current.id)) }
  })
  return createGraphEngine({
    graph: input,
    renderer,
    viewport: createViewport({ ...viewport, zoom })
  })
}

it('ranks numeric custom hits and keeps legacy boolean hits compatible', () => {
  const ranked = scene(() => measured)
  const boolean = scene(() => legacy)
  try {
    expect(ranked.pick(point)).toMatchObject({
      type: 'edge',
      edgeId: 'near',
      distance: 0
    })
    expect(ranked.pick({ x: 400, y: 304 })).toMatchObject({
      type: 'edge',
      edgeId: 'far',
      distance: 4
    })
    expect(boolean.pick(point)).toMatchObject({
      type: 'edge',
      edgeId: 'far',
      distance: 0
    })
  } finally {
    ranked.destroy()
    boolean.destroy()
  }
})

it('compares built-in distances to custom candidates and honors custom hit tolerance', () => {
  const mixed = scene((id) => (id === 'far' ? measured : null))
  const zoomed = scene(() => measured, graph, 2)
  try {
    expect(mixed.pick(point)).toMatchObject({ type: 'edge', edgeId: 'near' })
    expect(mixed.pick({ x: 400, y: 317 })).toMatchObject({
      type: 'edge',
      edgeId: 'far',
      distance: 9
    })
    expect(zoomed.pick({ x: 400, y: 312 })).toMatchObject({
      type: 'edge',
      edgeId: 'far',
      distance: 2
    })
  } finally {
    mixed.destroy()
    zoomed.destroy()
  }
})

it('ranks a precise curved hit against a crossing built-in edge', () => {
  const geometries: EdgePathGeometry[] = []
  const input = {
    nodes: [
      ...graph.nodes.slice(0, 2),
      { id: 'c', position: { x: 0, y: -90 } },
      { id: 'd', position: { x: 0, y: 90 } }
    ],
    edges: [
      {
        ...graph.edges[0],
        attributes: { 'graphora:style': { curved: true } }
      },
      graph.edges[1]
    ]
  }
  const engine = scene(
    (id) =>
      id === 'near'
        ? {
            ...measured,
            bounds(context) {
              geometries.push(context.geometry)
              return bounds()
            }
          }
        : null,
    input
  )
  try {
    engine.pick(point)
    const curve = geometries.at(-1)
    expect(curve?.kind).toBe('quadratic')
    if (curve?.kind !== 'quadratic') throw new Error('Expected a curve.')
    const onCurve = (t: number): ScreenPoint => ({
      x:
        (1 - t) ** 2 * curve.source.x +
        2 * (1 - t) * t * curve.control.x +
        t ** 2 * curve.target.x,
      y:
        (1 - t) ** 2 * curve.source.y +
        2 * (1 - t) * t * curve.control.y +
        t ** 2 * curve.target.y
    })
    const crossing = onCurve(0.5)
    expect(engine.pick({ x: 400, y: crossing.y + 3 })).toMatchObject({
      type: 'edge',
      edgeId: 'far'
    })
    expect(engine.pick({ x: crossing.x + 4, y: crossing.y })).toMatchObject({
      type: 'edge',
      edgeId: 'near'
    })
  } finally {
    engine.destroy()
  }
})

it.each([NaN, Infinity, -1])('rejects the invalid distance %s', (distance) => {
  const engine = scene(() => ({ ...measured, hitTest: () => distance }))
  try {
    expect(() => engine.pick(point)).toThrow(/finite and non-negative/)
  } finally {
    engine.destroy()
  }
})
