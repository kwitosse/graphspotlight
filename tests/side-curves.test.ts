import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  distanceToEdgePath,
  resolveEdgeGeometries,
  type BuiltInEdgeShape,
  type EdgePathGeometry,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import type { GraphEdgeAnchorResolver } from '@graphspotlight/engine'

interface Scene {
  shape?: BuiltInEdgeShape
  target?: { x: number; y: number }
  zoom?: number
  edges?: readonly (readonly [string, string])[]
  anchors?: GraphEdgeAnchorResolver
}

function paths({
  shape = 'curve-horizontal',
  target = { x: 200, y: 100 },
  zoom = 1,
  edges = [['a', 'b']],
  anchors
}: Scene): EdgePathGeometry[] {
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: target }
      ],
      edges: edges.map(([source, target], index) => ({
        id: String(index),
        source,
        target
      }))
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (next: RenderSnapshot) => void (snapshot = next),
      pick: () => null,
      destroy() {}
    } as unknown as GraphRenderer,
    viewport: createViewport({
      width: 2,
      height: 2,
      // Screen coordinates are world coordinates times zoom.
      center: { x: 1 / zoom, y: 1 / zoom },
      zoom
    }),
    theme: { node: { radius: 20 }, edge: { cornerRadius: 0 } },
    styleRules: { edges: [{ id: 'shape', appearance: { edge: { shape } } }] },
    edgeAnchors: anchors
  })
  engine.render()
  const geometries = resolveEdgeGeometries(snapshot!)
  return edges.map((_, index) => geometries.get(String(index))!)
}
const points = (path: EdgePathGeometry) => {
  if (path.kind !== 'polyline') throw new Error(`Unexpected ${path.kind}.`)
  return path.points
}

describe('side curves', () => {
  it('leaves and enters on the facing sides along the axis', () => {
    const [path] = paths({})
    const curve = points(path!)
    expect(curve[0]).toEqual({ x: 20, y: 0 })
    expect(curve.at(-1)).toEqual({ x: 180, y: 100 })
    const [first, second] = curve
    expect(second!.y - first!.y).toBeLessThan((second!.x - first!.x) * 0.2)
    expect(path!.kind === 'polyline' && path.label.x).toBeCloseTo(100)
    expect(path!.kind === 'polyline' && path.label.y).toBeCloseTo(50)
    expect(distanceToEdgePath({ x: 100, y: 50 }, path!)).toBeLessThan(0.5)
    // Behind the source, the curve uses the other two sides.
    const [back] = paths({ target: { x: -200, y: 100 } })
    expect(points(back!)[0]).toEqual({ x: -20, y: 0 })
  })

  it('uses top and bottom for the vertical shape', () => {
    const [path] = paths({
      shape: 'curve-vertical',
      target: { x: 100, y: 200 }
    })
    const curve = points(path!)
    expect(curve[0]).toEqual({ x: 0, y: 20 })
    expect(curve.at(-1)).toEqual({ x: 100, y: 180 })
  })

  it('falls back to a line when the nodes leave no gap', () => {
    expect(paths({ target: { x: 10, y: 200 } })[0]!.kind).toBe('line')
    expect(paths({ edges: [['a', 'a']] })[0]!.kind).toBe('loop')
  })

  it('keeps parallel and opposite edges apart', () => {
    const [first, second] = paths({
      edges: [
        ['a', 'b'],
        ['b', 'a']
      ]
    })
    expect(points(second!)[0]!.y - points(first!).at(-1)!.y).toBeCloseTo(10)
    expect(points(second!).at(-1)!.y - points(first!)[0]!.y).toBeCloseTo(10)
  })

  it('only scales when the camera zooms', () => {
    const [near] = paths({ zoom: 2 })
    const [far] = paths({ zoom: 0.25 })
    expect(points(near!)).toHaveLength(points(far!).length)
    points(near!).forEach((point, index) => {
      expect(point.x / 2).toBeCloseTo(points(far!)[index]!.x * 4)
      expect(point.y / 2).toBeCloseTo(points(far!)[index]!.y * 4)
    })
  })

  it('starts at ports on the facing sides', () => {
    const [path] = paths({
      anchors: () => ({ source: { x: 19, y: 6 }, target: { x: 181, y: 94 } })
    })
    const curve = points(path!)
    expect(curve[0]).toEqual({ x: 19, y: 6 })
    expect(curve.at(-1)).toEqual({ x: 181, y: 94 })
    expect(curve.length).toBeGreaterThan(8)
  })
})

describe('port stubs', () => {
  const anchors: GraphEdgeAnchorResolver = () => ({
    source: { x: 20, y: 0 },
    target: { x: 180, y: 0 },
    waypoints: [
      { x: 50, y: 0 },
      { x: 50, y: 60 },
      { x: 150, y: 60 },
      { x: 150, y: 0 }
    ]
  })
  it('keeps the full stub when there is room', () => {
    const [path] = paths({ shape: 'line', target: { x: 200, y: 0 }, anchors })
    expect(points(path!)[1]!.x).toBeCloseTo(34)
  })
  it('does not overshoot the next bend when zoomed out', () => {
    const [path] = paths({
      shape: 'line',
      target: { x: 200, y: 0 },
      zoom: 0.25,
      anchors
    })
    expect(points(path!)[0]!.x).toBeCloseTo(5)
    expect(
      Math.max(
        ...points(path!)
          .slice(0, 3)
          .map(({ x }) => x)
      )
    ).toBe(12.5)
    expect(
      Math.min(
        ...points(path!)
          .slice(-3)
          .map(({ x }) => x)
      )
    ).toBe(37.5)
  })
})
