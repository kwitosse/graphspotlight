import { describe, expect, it } from 'vitest'
import {
  resolveEdgeGeometries,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { raiseRecords } from '../packages/renderer/src/record-changes.js'
import { freezeRenderSnapshot } from '../packages/renderer/src/immutable-snapshot.js'
import { resolveEdgeMarkerGeometries } from '../packages/renderer/src/edge-decorations.js'
import {
  EdgeShapes,
  ScreenBoxes
} from '../packages/renderer/src/packed-edges.js'
import {
  createSpatialScene,
  edgeScreenBounds
} from '../packages/renderer/src/spatial-scene.js'
import { createGraphEngine, type GraphInput } from '@graphspotlight/engine'
import { GRAPHORA_STYLE_ATTRIBUTE as STYLE } from '@graphspotlight/renderer'

/** The snapshot that an engine hands to its renderer. */
function snapshotOf(graph: GraphInput): RenderSnapshot {
  let last: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph,
    viewport: {
      width: 400,
      height: 300,
      center: { x: 0, y: 0 },
      zoom: 1.5,
      minZoom: 0.1,
      maxZoom: 4
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        last = snapshot
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return freezeRenderSnapshot(last!)
}

const styles = [
  {},
  { arrow: { end: false } },
  { shape: 'curve' },
  { startMarker: { shape: 'circle', size: 7 } },
  { endMarker: { shape: 'triangle', size: 9 } },
  { endMarker: { shape: 'bar', size: 9 } },
  { startMarker: { shape: 'triangle', size: 5 } }
]
const shapes = ['circle', 'square', 'diamond', 'ellipse', 'hexagon', 'pill']
const mixed = () =>
  snapshotOf({
    nodes: Array.from({ length: 12 }, (_, id) => ({
      id,
      position: { x: ((id * 37) % 90) - 40.5, y: ((id * 53) % 70) - 30.25 },
      attributes: { [STYLE]: { shape: shapes[id % shapes.length] } }
    })),
    edges: [
      ...Array.from({ length: 40 }, (_, index) => ({
        id: `e${index}`,
        source: index % 12,
        target: (index * 5 + 1 + Math.floor(index / 12)) % 12,
        attributes: { [STYLE]: styles[index % styles.length] }
      })),
      { id: 'loop', source: 3, target: 3 }
    ]
  } as GraphInput)

describe('packed edges', () => {
  it('holds the same shapes and markers as objects, in any order', () => {
    const plain = mixed()
    for (const snapshot of [
      plain,
      freezeRenderSnapshot({
        ...plain,
        edges: raiseRecords(plain.edges, [7, 2, 20])
      })
    ]) {
      const expected = resolveEdgeGeometries(plain)
      const shapes = new EdgeShapes(snapshot)
      const scene = createSpatialScene(snapshot, { geometries: shapes })
      expect(shapes.size).toBe(expected.size)
      expect(new Map(shapes)).toEqual(new Map(expected))
      const { edges } = snapshot
      for (const edge of [
        ...edges,
        ...edges.toReversed(),
        edges[5],
        edges[5]
      ]) {
        const shape = expected.get(edge.key)!
        expect(shapes.get(edge.key)).toEqual(shape)
        const markers = resolveEdgeMarkerGeometries(edge, shape)
        expect(scene.edgeMarkers.get(edge.key) ?? []).toEqual(markers)
      }
      edges.forEach((edge, index) => {
        const shape = expected.get(edge.key)!
        expect(scene.edgeBounds.at(index)).toEqual(
          edgeScreenBounds(
            edge.style,
            shape,
            resolveEdgeMarkerGeometries(edge, shape)
          )
        )
      })
      expect(shapes.get('missing')).toBeUndefined()
      expect(scene.edgeMarkers.has('missing')).toBe(false)
    }
  })

  it('knows the kind of a shape without building it', () => {
    const snapshot = mixed()
    const shapes = new EdgeShapes(snapshot)
    const kinds = snapshot.edges.map((_, place) => shapes.kindAt(place))
    expect(kinds).toEqual(
      snapshot.edges.map((_, place) => shapes.at(place)?.kind)
    )
    expect(new Set(kinds)).toEqual(new Set(['line', 'quadratic', 'loop']))
  })

  it('tests rectangles against the page', () => {
    const boxes = ScreenBoxes.from([
      { minX: -9, minY: 0, maxX: -4, maxY: 5 },
      { minX: 90, minY: 90, maxX: 120, maxY: 120 }
    ])
    expect(boxes.at(1)).toEqual({ minX: 90, minY: 90, maxX: 120, maxY: 120 })
    expect(boxes.shows(0, 100, 100)).toBe(false)
    expect(boxes.shows(0, 100, 100, 6)).toBe(true)
    expect(boxes.shows(1, 100, 100)).toBe(true)
  })
})
