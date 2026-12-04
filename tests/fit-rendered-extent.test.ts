import { describe, expect, it } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
  fitBounds,
  fitSceneExtents,
  worldToScreen,
  type SceneExtentItem,
  type ViewportState
} from '@graphspotlight/renderer'

import {
  fitAffineBounds,
  highestAffineFit
} from '../packages/renderer/src/fit-affine.js'
import { fitMeasuredScene } from '../packages/renderer/src/viewport.js'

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

describe('measured CSS extent search', () => {
  it.each([
    { name: 'CSS labels', segment: undefined },
    { name: 'capped world labels', segment: { minZoom: 1, maxZoom: 2.2 } }
  ])('keeps the affine lookup on a single segment ($name)', ({ segment }) => {
    const view = { ...viewport, width: 300, maxZoom: 8 }
    const box = (zoom: number) => ({
      minX: 150 - zoom * 80,
      maxX: 150 + zoom * 80,
      minY: 100,
      maxY: 130
    })
    const affine = fitAffineBounds([box(1)], [box(2)])!
    const probes: number[] = []
    const target = fitMeasuredScene(
      view,
      { padding: 30 },
      ({ zoom }) => {
        probes.push(zoom)
        return box(zoom)
      },
      viewport.center,
      undefined,
      affine,
      segment
    )
    expect(target.zoom).toBe(1.5)
    expect(probes).toEqual([8, 1.5])
  })

  it.each(['clamp', 'extend'] as const)(
    'finds an interior fit only 1e-8 wide and bounds probe cost (%s)',
    (belowMinZoom) => {
      const low = 2.3713
      const high = low + 1e-8
      let probes = 0
      const target = fitMeasuredScene(
        { ...viewport, width: 300, maxZoom: 8 },
        { padding: 30, belowMinZoom },
        ({ zoom }) => {
          probes++
          // An inward-offset label pair shrinks while the outer body pair
          // grows. Their combined envelope has two competing affine sides.
          const span = 240 + Math.max((low - zoom) * 65, (zoom - high) * 100)
          return { minX: 0, maxX: span, minY: 0, maxY: 120 }
        }
      )
      expect(target.zoom).toBeGreaterThanOrEqual(low)
      expect(target.zoom).toBeLessThanOrEqual(high)
      expect(high - target.zoom).toBeLessThan(1e-8)
      expect(target.minZoom).toBe(viewport.minZoom)
      expect(probes).toBeLessThanOrEqual(77)
    }
  )

  it('solves many affine bounds including separate pan-extent regimes', () => {
    const boxesAt = (zoom: number) =>
      Array.from({ length: 10_000 }, (_, index) => {
        const x = (100 * index) / 9999 - 50
        return {
          minX: 150 + (x - 1) * zoom - 1,
          maxX: 150 + (x + 1) * zoom + 1,
          minY: 110 - zoom - 1,
          maxY: 110 + zoom + 1
        }
      })
    const bounds = fitAffineBounds(boxesAt(1), boxesAt(2))!
    const range = highestAffineFit(
      bounds,
      { width: 300, height: 220 },
      { left: 30, top: 30, right: 30, bottom: 30 },
      [0.1, 10000],
      { x: 0, y: 0 },
      { minX: -60, maxX: 100, minY: -100, maxY: 100 }
    )
    expect(range?.[1]).toBeCloseTo(119 / 71, 10)
  })

  it('keeps a bounded search when every zoom is too large in CSS pixels', () => {
    let probes = 0
    const target = fitMeasuredScene(viewport, { padding: 30 }, () => {
      probes++
      return { minX: 0, maxX: 1000, minY: 0, maxY: 1000 }
    })
    expect(target.zoom).toBe(viewport.minZoom)
    expect(probes).toBeLessThanOrEqual(55)
  })

  it('keeps relative precision when the fit needs a smaller zoom floor', () => {
    const target = fitMeasuredScene(viewport, {}, ({ zoom }) => ({
      minX: 0,
      maxX: 4e12 * zoom,
      minY: 0,
      maxY: 10
    }))
    expect(target.zoom / 1e-10).toBeCloseTo(1, 6)
    expect(target.minZoom).toBe(target.zoom)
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
