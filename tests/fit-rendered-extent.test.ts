import { describe, expect, it } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
  fitBounds,
  resolveEdgeGeometries,
  worldToScreen,
  type RenderSnapshot,
  type ViewportState
} from '@graphspotlight/renderer'
import {
  fitSceneExtents,
  type SceneExtentItem
} from '@graphspotlight/renderer/internal'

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
    { name: 'CSS labels', breaks: [], expectedSamples: 3 },
    { name: 'capped world labels', breaks: [1, 2.2], expectedSamples: 5 }
  ])('keeps a bounded affine lookup ($name)', ({ breaks, expectedSamples }) => {
    const view = { ...viewport, width: 300, maxZoom: 8 }
    const box = (zoom: number) => ({
      minX: 150 - zoom * 80,
      maxX: 150 + zoom * 80,
      minY: 100,
      maxY: 130
    })
    const probes: number[] = []
    const samples: number[] = []
    const target = fitMeasuredScene(
      view,
      { padding: 30 },
      ({ zoom }) => {
        probes.push(zoom)
        return box(zoom)
      },
      viewport.center,
      undefined,
      {
        zoomBreaks: new Set(breaks),
        boxesAt: (zoom) => {
          samples.push(zoom)
          return [box(zoom)]
        }
      }
    )
    expect(target.zoom).toBeCloseTo(1.5, 12)
    expect(probes).toHaveLength(2)
    expect(samples).toHaveLength(expectedSamples)
  })

  it('finds the highest fitting interval across both pan and size transitions', () => {
    const view = { ...viewport, width: 300, maxZoom: 8 }
    const pan = { minX: -100, maxX: 100, minY: -1000, maxY: 1000 }
    const box = (zoom: number) => ({
      minX: 110 - zoom * 80,
      maxX: 150 + zoom * 30 + Math.min(10, Math.max(0, 100 * (zoom - 2.1))),
      minY: 100,
      maxY: 130
    })
    const zoomBreaks = new Set([2.1, 2.2])
    const geometry = { zoomBreaks, boxesAt: (zoom: number) => [box(zoom)] }
    for (const belowMinZoom of ['clamp', 'extend'] as const) {
      const target = fitMeasuredScene(
        view,
        { belowMinZoom },
        ({ zoom }) => box(zoom),
        viewport.center,
        pan,
        geometry
      )
      // The fixed pan center fits below 1.375. The free center starts
      // fitting again at 2, up to the box width reaching 300 CSS pixels.
      expect(target.zoom).toBeCloseTo(250 / 110, 12)
      expect(target.minZoom).toBe(view.minZoom)
    }
  })

  it('reuses boundary measurements across many distinct native segments', () => {
    const zoomBreaks = new Set(
      Array.from({ length: 12 }, (_, index) => 1 + index / 64)
    )
    const box = { minX: 0, maxX: 1000, minY: 0, maxY: 1000 }
    let samples = 0
    const target = fitMeasuredScene(
      viewport,
      { padding: 30 },
      () => box,
      viewport.center,
      undefined,
      {
        zoomBreaks,
        boxesAt: () => {
          samples++
          return [box]
        }
      }
    )
    expect(target.zoom).toBe(viewport.minZoom)
    // One upper-bound sample, then just the lower bound and midpoint per piece.
    expect(samples).toBe(1 + 2 * (zoomBreaks.size + 1))
  })

  it('prunes native scenes above the necessary body span with asymmetric padding', () => {
    const view = { ...viewport, width: 300, maxZoom: 8 }
    const samples: number[] = []
    const boxAt = (zoom: number) => {
      samples.push(zoom)
      return { minX: 0, maxX: 160 * zoom + 20, minY: 0, maxY: 120 }
    }
    const target = fitMeasuredScene(
      view,
      { padding: { left: 13, right: 47 } },
      ({ zoom }) => boxAt(zoom),
      view.center,
      undefined,
      {
        zoomBreaks: new Set(
          Array.from({ length: 100 }, (_, index) => 2 + index / 100)
        ),
        nodeBodySpan: { width: 160, height: 0 },
        boxesAt: (zoom) => [boxAt(zoom)]
      }
    )
    expect(target.zoom).toBeCloseTo(220 / 160, 12)
    expect(target.maxZoom).toBe(view.maxZoom)
    expect(Math.max(...samples)).toBeLessThan(1.500000001)
    expect(samples).toHaveLength(5)
  })

  it.each([true, false])(
    'bounds pathological segment work with a fitting floor (%s)',
    (fitsAtFloor) => {
      let samples = 0
      const fittingZoom = 1.4
      const boxAt = (zoom: number) => {
        samples++
        return {
          minX: 0,
          maxX: fitsAtFloor ? 340 + 100 * (zoom - fittingZoom) : 1000,
          minY: 0,
          maxY: 100
        }
      }
      const target = fitMeasuredScene(
        viewport,
        { padding: 30, belowMinZoom: 'clamp' },
        ({ zoom }) => boxAt(zoom),
        viewport.center,
        undefined,
        {
          zoomBreaks: new Set(
            Array.from({ length: 200 }, (_, index) => 2 + index / 100)
          ),
          boxesAt: (zoom) => [boxAt(zoom)]
        }
      )
      expect(samples).toBeGreaterThan(64)
      expect(samples).toBeLessThanOrEqual(90)
      if (fitsAtFloor) {
        expect(target.zoom).toBeLessThanOrEqual(fittingZoom)
        expect(target.zoom).toBeCloseTo(fittingZoom, 6)
      } else expect(target.zoom).toBe(viewport.minZoom)
    }
  )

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

  it('solves an equally narrow native interval between non-fitting segment ends', () => {
    const low = 2.3713
    const high = low + 1e-8
    const boxesAt = (zoom: number) =>
      [240 + (low - zoom) * 20, 240 + (zoom - high) * 30].map((maxX) => ({
        minX: 0,
        maxX,
        minY: 0,
        maxY: 120
      }))
    const target = fitMeasuredScene(
      { ...viewport, width: 300, maxZoom: 8 },
      { padding: 30 },
      ({ zoom }) => {
        const [left, right] = boxesAt(zoom)
        return { ...left, maxX: Math.max(left.maxX, right.maxX) }
      },
      viewport.center,
      undefined,
      { zoomBreaks: new Set([1, 2, 4]), boxesAt }
    )
    expect(target.zoom).toBeGreaterThanOrEqual(low)
    expect(target.zoom).toBeCloseTo(high, 12)
  })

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

describe('fit after a layout', () => {
  const layout = (scale: number) => ({
    name: 'ends',
    run: () => ({
      positions: [
        { id: 'a', position: { x: -100 * scale, y: 0 } },
        { id: 'b', position: { x: 100 * scale, y: 0 } }
      ]
    })
  })
  const fitted = async (
    scale: number,
    fitToView:
      true | Parameters<ReturnType<typeof createGraphEngine>['fitToView']>[0]
  ) => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout: layout(scale),
      viewport
    })
    await engine.runLayout({ fitToView })
    const view = engine.getViewport()
    engine.destroy()
    return view
  }

  it('shows whole nodes with a margin', async () => {
    const view = await fitted(10, true)
    const radius = 16
    for (const x of [-1000 - radius, 1000 + radius]) {
      const point = worldToScreen(view, { x, y: 0 })
      expect(point.x).toBeGreaterThanOrEqual(23)
      expect(point.x).toBeLessThanOrEqual(viewport.width - 23)
    }
  })

  it('does not blow up a small graph unless asked', async () => {
    expect((await fitted(0.2, true)).zoom).toBe(1.25)
    expect((await fitted(0.2, { padding: 10 })).zoom).toBe(2)
    expect((await fitted(0.2, { padding: 10, extent: 'rendered' })).zoom).toBe(
      2
    )
    expect((await fitted(0.2, { padding: 10, maxZoom: 3 })).zoom).toBe(3)
  })
})

describe('fitting loops', () => {
  it.each([
    ['small nodes', 1, 0.2],
    ['small nodes with three loops', 3, 0.2],
    ['large nodes with three loops', 3, 4]
  ])('shows the whole loop above %s', (_name, count, scale) => {
    let scene!: RenderSnapshot
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'top', position: { x: 0, y: 0 } },
          { id: 'bottom', position: { x: 0, y: 200 / scale } }
        ],
        edges: Array.from({ length: count }, (_, index) => ({
          id: `loop${index}`,
          source: 'top',
          target: 'top'
        }))
      },
      viewport,
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        render: (value) => void (scene = value)
      }
    })
    for (const nodeIds of [undefined, ['top']]) {
      engine.fitToView({ padding: 10, extent: 'rendered', nodeIds })
      engine.render()
      const tops = [...resolveEdgeGeometries(scene).values()].map((shape) =>
        shape.kind === 'loop' ? shape.center.y - shape.radius : NaN
      )
      expect(Math.min(...tops)).toBeGreaterThanOrEqual(10)
      expect(Math.min(...tops)).toBeLessThan(viewport.height)
    }
    engine.destroy()
  })
})
