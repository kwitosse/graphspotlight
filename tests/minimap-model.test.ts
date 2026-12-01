import { describe, expect, it } from 'vitest'
import {
  createMinimapModel,
  minimapToWorld,
  worldToMinimap
} from '@graphspotlight/layer-minimap'
import {
  createViewport,
  DEFAULT_RENDER_THEME,
  DEFAULT_INTERACTION_RENDER_STATE,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const snapshot: RenderSnapshot = {
  viewport: createViewport({
    width: 40,
    height: 20,
    center: { x: 50, y: 50 },
    zoom: 2
  }),
  nodes: [
    {
      id: 'a',
      key: 'a',
      position: { x: 0, y: 0 },
      size: { width: 0, height: 0 },
      radius: 0,
      attributes: {},
      needsLayout: false,
      style: DEFAULT_RENDER_THEME.node
    },
    {
      id: 'b',
      key: 'b',
      position: { x: 100, y: 100 },
      size: { width: 0, height: 0 },
      radius: 0,
      attributes: {},
      needsLayout: false,
      style: DEFAULT_RENDER_THEME.node
    }
  ],
  edges: [
    {
      id: 'ab',
      key: 'ab',
      sourceId: 'a',
      targetId: 'b',
      sourceKey: 'a',
      targetKey: 'b',
      sourcePoint: { x: 0, y: 0 },
      targetPoint: { x: 100, y: 100 },
      attributes: {},
      directed: true,
      style: DEFAULT_RENDER_THEME.edge
    }
  ],
  labels: [],
  theme: DEFAULT_RENDER_THEME,
  interaction: DEFAULT_INTERACTION_RENDER_STATE
}
describe('minimap coordinate model', () => {
  it('fits graph geometry and maps viewport coordinates independently of the main camera', () => {
    const model = createMinimapModel(snapshot, {
      width: 200,
      height: 120,
      padding: 10
    })
    expect(model.transform).toEqual({ center: { x: 50, y: 50 }, scale: 1 })
    expect(model.nodes.map((node) => ({ x: node.x, y: node.y }))).toEqual([
      { x: 50, y: 10 },
      { x: 150, y: 110 }
    ])
    expect(model.viewportRect).toEqual({ x: 90, y: 55, width: 20, height: 10 })
    expect(model.edges[0]).toMatchObject({
      source: { x: 50, y: 10 },
      target: { x: 150, y: 110 }
    })
    expect(minimapToWorld(model, { x: 100, y: 60 })).toEqual({ x: 50, y: 50 })
    expect(worldToMinimap(model, { x: 0, y: 0 })).toEqual({ x: 50, y: 10 })
    expect(structuredClone(model)).toEqual(model)
    expect(Object.isFrozen(model.nodes[0])).toBe(true)
  })
  it('includes resolved node sizes and only current visible endpoints', () => {
    const model = createMinimapModel({
      ...snapshot,
      nodes: [
        { ...snapshot.nodes[0], size: { width: 40, height: 20 } },
        {
          ...snapshot.nodes[1],
          style: { ...snapshot.nodes[1].style, visible: false }
        }
      ]
    })
    expect(model.worldBounds).toEqual({
      minX: -20,
      minY: -10,
      maxX: 20,
      maxY: 10,
      width: 40,
      height: 20
    })
    expect(model.nodes).toHaveLength(1)
    expect(model.edges).toHaveLength(0)
  })
  it('projects measured geometry and resolved appearance as immutable cloneable values', () => {
    const model = createMinimapModel(
      {
        ...snapshot,
        nodes: [
          {
            ...snapshot.nodes[0],
            size: { width: 12, height: 6 },
            style: {
              ...snapshot.nodes[0].style,
              shape: 'diamond',
              fill: '#8c2060',
              opacity: 0.7
            }
          },
          {
            ...snapshot.nodes[1],
            boundary: 'rectangle',
            size: { width: 8, height: 4 }
          }
        ]
      },
      {
        width: 180,
        height: 120,
        padding: 10,
        bounds: {
          minX: 0,
          minY: 0,
          maxX: 200,
          maxY: 200,
          width: 200,
          height: 200
        }
      }
    )
    expect(model.nodes[0]).toMatchObject({
      width: 6,
      height: 3,
      shape: 'diamond',
      fill: '#8c2060',
      opacity: 0.7
    })
    expect(model.nodes[1]).toMatchObject({
      width: 4,
      height: 2,
      shape: 'rectangle'
    })
    expect(Object.isFrozen(model.nodes)).toBe(true)
    expect(Object.isFrozen(model.nodes[0])).toBe(true)
    expect(structuredClone(model)).toEqual(model)
  })
  it('handles empty/single-node/degenerate graphs without a zero or infinite scale', () => {
    const empty = createMinimapModel({ ...snapshot, nodes: [], edges: [] })
    expect(empty.empty).toBe(true)
    expect(empty.viewportRect).toBeNull()
    expect(minimapToWorld(empty, { x: 1, y: 1 })).toBeNull()
    const single = createMinimapModel({
      ...snapshot,
      nodes: [snapshot.nodes[0]],
      edges: []
    })
    expect(single.transform!.scale).toBeGreaterThan(0)
    expect(single.nodes[0]).toMatchObject({ x: 100, y: 70 })
  })
  it('clips an oversized viewport and represents a completely off-overview camera at the edge', () => {
    const large = createMinimapModel(
      { ...snapshot, viewport: createViewport({ width: 1000, height: 1000 }) },
      { width: 200, height: 120, padding: 10 }
    )
    expect(large.viewportIndicator).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 120
    })
    const off = createMinimapModel(
      {
        ...snapshot,
        viewport: createViewport({
          width: 20,
          height: 20,
          center: { x: 10000, y: 10000 }
        })
      },
      { width: 200, height: 120, padding: 10 }
    )
    expect(off.viewportOutside).toBe(true)
    expect(off.viewportRect!.x).toBeGreaterThan(off.width)
    expect(off.viewportIndicator).toEqual({
      x: 196,
      y: 116,
      width: 4,
      height: 4
    })
  })
  it('updates visible/grouped snapshots, camera changes and minimap resize without mutating inputs', () => {
    const before = structuredClone(snapshot)
    const full = createMinimapModel(snapshot)
    const filtered = createMinimapModel(
      {
        ...snapshot,
        nodes: [
          {
            ...snapshot.nodes[0],
            id: 'synthetic-group',
            key: 'synthetic-group'
          }
        ],
        edges: []
      },
      { width: 240, height: 160 }
    )
    expect(filtered.nodes[0].id).toBe('synthetic-group')
    expect(filtered.width).toBe(240)
    const zoomed = createMinimapModel({
      ...snapshot,
      viewport: createViewport({ ...snapshot.viewport, zoom: 4 })
    })
    expect(zoomed.viewportRect!.width).toBe(full.viewportRect!.width / 2)
    expect(snapshot).toEqual(before)
  })
  it('rejects invalid sizes and unrepresentable bounds instead of producing NaNs', () => {
    expect(() => createMinimapModel(snapshot, { padding: 100 })).toThrow()
    expect(() => createMinimapModel(snapshot, { width: NaN })).toThrow()
    expect(() =>
      createMinimapModel({
        ...snapshot,
        nodes: [{ ...snapshot.nodes[0], position: { x: Infinity, y: 0 } }]
      })
    ).toThrow()
    expect(() =>
      createMinimapModel({
        ...snapshot,
        nodes: [
          { ...snapshot.nodes[0], position: { x: -1e308, y: 0 } },
          { ...snapshot.nodes[1], position: { x: 1e308, y: 0 } }
        ]
      })
    ).toThrow(/bounds/)
  })
})
