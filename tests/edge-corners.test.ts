import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  distanceToEdgePath,
  resolveEdgeGeometries,
  type EdgePathGeometry,
  type GraphRenderer,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { isZoomDependentEdge } from '@graphspotlight/renderer/internal'

const corner = { x: 200, y: 0 }

function scene(
  options: {
    cornerRadius?: number
    zoom?: number
    target?: ScreenPoint
    bends?: readonly ScreenPoint[]
    attributes?: Record<string, never> | { 'graphora:style': object }
  } = {}
) {
  const { zoom = 1, target = { x: 200, y: 200 } } = options
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: target }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          directed: true,
          attributes: options.attributes
        }
      ]
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (next: RenderSnapshot) => void (snapshot = next),
      pick: () => null
    } as GraphRenderer,
    // Screen coordinates are world coordinates times zoom.
    viewport: createViewport({
      width: 2,
      height: 2,
      center: { x: 1 / zoom, y: 1 / zoom },
      zoom
    }),
    theme: {
      node: { radius: 20, maxSize: 0 },
      edge: { cornerRadius: options.cornerRadius }
    }
  })
  const bends = options.bends ?? [corner]
  engine.setLayoutGeometry(engine.createLayoutGeometry())
  const { bounds } = engine.viewSnapshot()
  engine.applyLayoutResult({
    positions: [],
    bounds,
    provenance: engine.createLayoutGeometry().provenance,
    edgeRoutes: {
      mode: 'replace',
      items: [
        {
          id: 'ab',
          key: 'ab',
          kind: 'polyline',
          points: [{ x: 0, y: 0 }, ...bends, target]
        }
      ]
    }
  })
  engine.render()
  return { engine, snapshot: () => snapshot! }
}

function path(options?: Parameters<typeof scene>[0]) {
  const { snapshot, engine } = scene(options)
  const geometry = resolveEdgeGeometries(snapshot()).get('ab')!
  engine.destroy()
  if (geometry.kind !== 'polyline') throw new Error('Expected a polyline')
  return geometry
}

const near = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 1e-6

describe('rounded bends of routed edges', () => {
  it('replaces a right angle with an arc of the default radius', () => {
    const { points, source, target, arrowFrom } = path()
    expect(source).toEqual({ x: 20, y: 0 })
    expect(target).toEqual({ x: 200, y: 180 })
    expect(points.some((point) => near(point, { x: 192, y: 0 }))).toBe(true)
    expect(arrowFrom.x).toBeCloseTo(200)
    expect(arrowFrom.y).toBeCloseTo(8)
    for (const point of points.slice(1, -1))
      expect(Math.hypot(point.x - 192, point.y - 8)).toBeCloseTo(8)
  })

  it('has sharp bends with radius 0 and follows theme and edge styles', () => {
    expect(path({ cornerRadius: 0 }).points).toEqual([
      { x: 20, y: 0 },
      corner,
      { x: 200, y: 180 }
    ])
    const wide = path({ cornerRadius: 30 })
    expect(wide.points.some((p) => near(p, { x: 170, y: 0 }))).toBe(true)
    const own = path({
      cornerRadius: 30,
      attributes: { 'graphora:style': { cornerRadius: 0 } }
    })
    expect(own.points).toHaveLength(3)
  })

  it('shares short lines between bends and turns left as well as right', () => {
    const { points } = path({
      cornerRadius: 40,
      target: { x: 200, y: 30 },
      bends: [
        { x: 100, y: 0 },
        { x: 100, y: 30 }
      ]
    })
    // Two bends 30 apart leave a radius of 15 each.
    expect(points.some((p) => near(p, { x: 85, y: 0 }))).toBe(true)
    expect(points.filter((p) => near(p, { x: 100, y: 15 }))).not.toHaveLength(0)
    expect(points.some((p) => near(p, { x: 115, y: 30 }))).toBe(true)
    for (let i = 1; i < points.length; i++) {
      expect(points[i].x).toBeGreaterThanOrEqual(points[i - 1].x - 1e-9)
      expect(points[i].y).toBeGreaterThanOrEqual(points[i - 1].y - 1e-9)
    }
  })

  it('keeps nearly straight and folded routes as they are', () => {
    for (const bends of [
      [{ x: 100, y: 1 }],
      [
        { x: 100, y: 100 },
        { x: 60, y: 100 },
        { x: 100, y: 100 }
      ]
    ]) {
      const { points } = path({ bends, target: { x: 200, y: 0 } })
      expect(
        points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
      ).toBe(true)
    }
    expect(
      path({ bends: [{ x: 100, y: 1 }], target: { x: 200, y: 0 } }).points
    ).toHaveLength(3)
  })

  it('only scales with the zoom, so that zoomed scenes can be reused', () => {
    const base = path()
    const { snapshot, engine } = scene()
    expect(isZoomDependentEdge(snapshot().edges[0], 'polyline')).toBe(false)
    engine.destroy()
    for (const zoom of [0.1, 0.5, 3, 8]) {
      const { points, label } = path({ zoom })
      expect(points).toHaveLength(base.points.length)
      points.forEach((point, index) => {
        expect(point.x).toBeCloseTo(base.points[index].x * zoom)
        expect(point.y).toBeCloseTo(base.points[index].y * zoom)
      })
      expect(label.x).toBeCloseTo(base.label.x * zoom)
    }
  })

  it('gives picking, bounds and the label the painted path', () => {
    const geometry: EdgePathGeometry = path({ cornerRadius: 40 })
    const middle = {
      x: 160 + 40 * Math.SQRT1_2,
      y: 40 - 40 * Math.SQRT1_2
    }
    expect(distanceToEdgePath(middle, geometry)).toBeLessThan(0.11)
    expect(distanceToEdgePath(corner, geometry)).toBeGreaterThan(16)
    expect(distanceToEdgePath(geometry.label, geometry)).toBeLessThan(1e-6)
    expect(geometry.label.x).toBeCloseTo(middle.x)
    // The arc stays inside the bends, so culling by route points still holds.
    for (const { x, y } of geometry.points)
      expect(x >= 20 && x <= 200 && y >= 0 && y <= 180).toBe(true)
  })

  it('keeps the radius while an edge is hovered', () => {
    const { engine, snapshot } = scene()
    engine.setInteractionState({ hoveredEdgeId: 'ab' })
    engine.render()
    expect(snapshot().edges[0].style.cornerRadius).toBe(8)
    engine.destroy()
  })

  it('validates the radius in style rules', () => {
    const rules = (cornerRadius: unknown) =>
      createGraphEngine({
        graph: { nodes: [] },
        styleRules: {
          edges: [{ id: 'r', appearance: { edge: { cornerRadius } } }]
        } as never
      })
    expect(() => rules(-1)).toThrow(/cornerRadius/)
    rules(4).destroy()
  })
})
