import { describe, expect, it } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
  fitBounds,
  fitSceneExtents,
  worldToScreen,
  type SceneExtentItem,
  type ViewportState
} from '@graphspotlight/renderer'

const viewport: ViewportState = {
  width: 400,
  height: 280,
  center: { x: 0, y: 0 },
  zoom: 1,
  minZoom: 0.1,
  maxZoom: 4
}

function screenBox(view: ViewportState, item: SceneExtentItem) {
  const center = worldToScreen(view, item.center)
  const half = Math.max(
    item.halfWidth * view.zoom,
    (item.labelBelow?.width ?? 0) / 2
  )
  return {
    left: center.x - half,
    right: center.x + half,
    top: center.y - item.halfHeight * view.zoom,
    bottom:
      center.y + item.halfHeight * view.zoom + (item.labelBelow?.height ?? 0)
  }
}

describe('fitSceneExtents', () => {
  const items: SceneExtentItem[] = [
    {
      center: { x: -135, y: 55 },
      halfWidth: 18,
      halfHeight: 18,
      labelBelow: { width: 60, height: 20 }
    },
    {
      center: { x: 0, y: -65 },
      halfWidth: 18,
      halfHeight: 18,
      labelBelow: { width: 50, height: 20 }
    },
    {
      center: { x: 135, y: 55 },
      halfWidth: 18,
      halfHeight: 18,
      labelBelow: { width: 70, height: 20 }
    }
  ]

  it('keeps every body and label inside the padded viewport', () => {
    const padding = 24
    const fitted = fitSceneExtents(viewport, items, { padding })
    for (const item of items) {
      const box = screenBox(fitted, item)
      expect(box.left).toBeGreaterThanOrEqual(padding - 1e-6)
      expect(box.top).toBeGreaterThanOrEqual(padding - 1e-6)
      expect(box.right).toBeLessThanOrEqual(viewport.width - padding + 1e-6)
      expect(box.bottom).toBeLessThanOrEqual(viewport.height - padding + 1e-6)
    }
    // The tight dimension touches the padding, so the zoom is not wasted.
    const boxes = items.map((item) => screenBox(fitted, item))
    const left = Math.min(...boxes.map((box) => box.left))
    const right = Math.max(...boxes.map((box) => box.right))
    const top = Math.min(...boxes.map((box) => box.top))
    const bottom = Math.max(...boxes.map((box) => box.bottom))
    expect(
      Math.max(
        (right - left) / (viewport.width - 2 * padding),
        (bottom - top) / (viewport.height - 2 * padding)
      )
    ).toBeCloseTo(1, 3)
  })

  it('differs from a center-only fit that would clip the bottom label', () => {
    const centers = fitBounds(
      viewport,
      { minX: -135, maxX: 135, minY: -65, maxY: 55, width: 270, height: 120 },
      { padding: 24 }
    )
    const clipped = screenBox(centers, items[0]!)
    expect(clipped.bottom).toBeGreaterThan(viewport.height - 24)
  })

  it('centers within uneven padding', () => {
    const fitted = fitSceneExtents(
      viewport,
      [{ center: { x: 10, y: 10 }, halfWidth: 10, halfHeight: 10 }],
      { padding: { top: 80, bottom: 0, left: 0, right: 0 } }
    )
    const box = screenBox(fitted, {
      center: { x: 10, y: 10 },
      halfWidth: 10,
      halfHeight: 10
    })
    expect((box.top + box.bottom) / 2).toBeCloseTo(80 + 200 / 2, 6)
  })

  it('keeps the viewport for empty scenes and rejects invalid extents', () => {
    expect(fitSceneExtents(viewport, [])).toEqual(viewport)
    expect(() =>
      fitSceneExtents(viewport, [
        { center: { x: 0, y: 0 }, halfWidth: -1, halfHeight: 0 }
      ])
    ).toThrow(/nonnegative/)
  })
})

describe('Engine rendered fit extent', () => {
  const graph = {
    nodes: [
      { id: 'gateway', label: 'Gateway', position: { x: -135, y: 55 } },
      { id: 'orders', label: 'Orders', position: { x: 0, y: -65 } },
      { id: 'database', label: 'Database', position: { x: 135, y: 55 } }
    ],
    edges: []
  }

  it('frames node bodies and labels while positions stay the default', () => {
    const engine = createGraphEngine({
      graph,
      viewport,
      theme: { node: { radius: 18 }, label: { visible: true } }
    })
    const positions = engine.fitToView({ padding: 24 })
    const rendered = engine.fitToView({ padding: 24, extent: 'rendered' })
    expect(rendered.zoom).toBeLessThan(positions.zoom)
    const bottom = worldToScreen(rendered, { x: 135, y: 55 })
    // Body (18 * zoom) plus a 12px label block stays above the bottom padding.
    expect(bottom.y + 18 * rendered.zoom + 4 + 15).toBeLessThanOrEqual(
      viewport.height - 24 + 1e-6
    )
    engine.destroy()
  })

  it('uses layout result positions for runLayout fits', async () => {
    const engine = createGraphEngine({
      graph: { nodes: graph.nodes.map(({ id }) => ({ id, label: 'Node' })) },
      viewport,
      layout: {
        name: 'fixture',
        run: (snapshot) => ({
          positions: snapshot.nodes.map((node, index) => ({
            id: node.id,
            key: node.key,
            position: { x: index * 300, y: 0 }
          })),
          bounds: {
            minX: 0,
            maxX: 600,
            minY: 0,
            maxY: 0,
            width: 600,
            height: 0
          }
        })
      }
    })
    const run = await engine.runLayout({
      fitToView: { padding: 0, extent: 'rendered' }
    })
    expect(run?.viewport.center.x).toBeCloseTo(300, 6)
    expect(run?.viewport.zoom).toBeLessThan(400 / 600)
    engine.destroy()
  })

  it('rejects unknown extents', () => {
    const engine = createGraphEngine({ graph, viewport })
    expect(() =>
      engine.fitToView({ extent: 'labels' as unknown as 'rendered' })
    ).toThrow(/Fit extent/)
    engine.destroy()
  })
})

describe('Engine fit below minZoom (#383)', () => {
  // A clustered ring like the 50k harness cell: the bounds center is empty.
  const nodes = Array.from({ length: 24 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2
    return {
      id: `n${String(index)}`,
      position: { x: Math.cos(angle) * 12_000, y: Math.sin(angle) * 12_000 }
    }
  })
  const graph = { nodes, edges: [] }

  for (const extent of ['positions', 'rendered'] as const) {
    it(`shows every node with the ${extent} extent`, () => {
      const engine = createGraphEngine({ graph, viewport })
      const fitted = engine.fitToView({ padding: 8, extent })
      expect(fitted.zoom).toBeLessThan(viewport.minZoom)
      expect(fitted.minZoom).toBeLessThanOrEqual(fitted.zoom)
      for (const node of nodes) {
        const point = worldToScreen(fitted, node.position)
        expect(point.x).toBeGreaterThanOrEqual(-1e-6)
        expect(point.x).toBeLessThanOrEqual(viewport.width + 1e-6)
        expect(point.y).toBeGreaterThanOrEqual(-1e-6)
        expect(point.y).toBeLessThanOrEqual(viewport.height + 1e-6)
      }
      engine.destroy()
    })
  }

  it('keeps the floor with belowMinZoom: clamp', () => {
    const engine = createGraphEngine({ graph, viewport })
    const fitted = engine.fitToView({ belowMinZoom: 'clamp' })
    expect(fitted.zoom).toBe(viewport.minZoom)
    engine.destroy()
  })
})
