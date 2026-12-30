import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  resolveRenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'

// VIS-04 (#109): halo, node gap, decoration layers and node-relative sizes.
function snapshot(radius = 10, strokeWidth = 1, zoom = 1): RenderSnapshot {
  return {
    viewport: createViewport({
      width: 300,
      height: 200,
      center: { x: 0, y: 0 },
      zoom
    }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [
      {
        id: 'a',
        key: 'a',
        position: { x: 0, y: 0 },
        radius,
        size: { width: radius * 2, height: radius * 2 },
        attributes: {},
        needsLayout: false,
        style: { ...DEFAULT_RENDER_THEME.node, radius, strokeWidth }
      }
    ],
    edges: [],
    labels: [
      {
        id: 'node:a',
        ownerType: 'node',
        ownerId: 'a',
        ownerKey: 'a',
        text: 'Orders',
        position: { x: 0, y: 0 },
        style: DEFAULT_RENDER_THEME.label
      }
    ]
  }
}
const measure = (text: string) => ({ width: text.length * 7 })
const only = (
  input: RenderSnapshot,
  options: Parameters<typeof resolveRenderLabelLayouts>[2] = {}
) => resolveRenderLabelLayouts(input, measure, options).labels[0]

/** A host whose Canvas notes what is drawn, in order. */
function recordingContainer() {
  const order: string[] = []
  const context = new Proxy(
    {
      measureText: (text: string) => ({ width: text.length * 7 }),
      fillText: (text: string) => order.push(`text:${text}`),
      strokeText: () => order.push('halo')
    } as unknown as CanvasRenderingContext2D,
    {
      get(target, key) {
        if (key in target) return Reflect.get(target, key)
        if (key === 'arc') return () => order.push('node')
        return () => undefined
      },
      set(target, key, value) {
        if (key === 'lineWidth') order.push(`lineWidth:${value}`)
        return Reflect.set(target, key, value)
      }
    }
  )
  const container = {
    style: {},
    appendChild: vi.fn(),
    removeChild: vi.fn(),
    ownerDocument: {
      createElement: () => ({
        width: 0,
        height: 0,
        style: {},
        parentNode: null,
        setAttribute: vi.fn(),
        getContext: () => context
      })
    }
  }
  return { container: container as unknown as HTMLElement, order }
}

describe('node label readability', () => {
  it('places below-node labels past the outer stroke with a size-relative gap', () => {
    const base = only(snapshot(10, 4, 2))
    const anchorTop =
      base.screenPoint.y - base.textLayout.nodeAnchorOffset - 100
    const gap = Math.max(6, DEFAULT_RENDER_THEME.label.fontSize * 0.75)
    expect(anchorTop).toBeCloseTo(20 + 2 + gap)
    const reserved = only(snapshot(10, 4, 2), { nodeGap: 12 })
    expect(reserved.screenPoint.y - base.screenPoint.y).toBeCloseTo(12 - gap)
    expect(() => only(snapshot(), { nodeGap: -1 })).toThrow(RangeError)
  })

  it('follows a zoom limit unless a host requests all labels', () => {
    const graph = snapshot(10, 1, 0.3)
    expect(
      resolveRenderLabelLayouts(graph, measure, { minZoom: 0.4 }).labels
    ).toHaveLength(0)
    expect(
      resolveRenderLabelLayouts(graph, measure, { mode: 'all' }).labels
    ).toHaveLength(1)
    const focused = {
      ...graph,
      interaction: { ...graph.interaction, focusedNodeId: 'a' }
    }
    expect(
      resolveRenderLabelLayouts(focused, measure).labels.map(({ id }) => id)
    ).toEqual(['node:a'])
  })

  it('closes word gaps over edges while keeping an explicit halo override', () => {
    const graph = snapshot()
    const label = graph.labels[0]!
    const edgeGraph: RenderSnapshot = {
      ...graph,
      labels: [
        {
          ...label,
          id: 'edge:e',
          ownerType: 'edge',
          ownerId: 'e',
          ownerKey: 'e'
        }
      ]
    }
    expect(only(graph).haloWidth).toBeCloseTo(label.style.fontSize / 2.4)
    expect(only(edgeGraph).haloWidth).toBeCloseTo(label.style.fontSize / 3)
    expect(only(edgeGraph, { haloWidth: 0 }).haloWidth).toBe(0)
    expect(only(snapshot(), { haloWidth: 6 }).haloWidth).toBe(6)
    expect(only(snapshot(), { haloWidth: 0 }).haloWidth).toBe(0)
    expect(() => only(snapshot(), { haloWidth: Number.NaN })).toThrow(
      RangeError
    )
  })

  it.each([
    [2, 11 / 3],
    [5, 8],
    [20, 8]
  ])('hides an edge %i px wide between two words', (strokeWidth, expected) => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: -150, y: 0 } },
          { id: 'b', position: { x: 150, y: 0 } }
        ],
        edges: [{ id: 'e', source: 'a', target: 'b', label: 'two words' }]
      },
      styleRules: {
        edges: [{ id: 'wide', appearance: { edge: { strokeWidth } } }]
      },
      viewport: createViewport({ width: 600, height: 400 }),
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render: (next) => void (latest = next),
        pick: () => null
      }
    })
    let latest!: RenderSnapshot
    engine.render()
    expect(only(latest).haloWidth).toBeCloseTo(expected)
    expect(only(latest, { haloWidth: 1 }).haloWidth).toBe(1)
    engine.destroy()
  })

  it('scales node label fonts with world node size, zoom-independently and clamped', () => {
    const fontSize = (radius: number, zoom = 1) =>
      only(snapshot(radius, 1, zoom), { mode: 'all', sizeToNode: true }).style
        .fontSize
    const size = DEFAULT_RENDER_THEME.label.fontSize
    expect(fontSize(16)).toBe(size)
    expect(fontSize(20)).toBeCloseTo(size * 1.25)
    expect(fontSize(20, 0.5)).toBeCloseTo(size * 1.25)
    expect(fontSize(50)).toBeCloseTo(size * 1.6)
    expect(fontSize(3)).toBeCloseTo(size * 0.85)
    expect(only(snapshot(50)).style.fontSize).toBe(size)
    expect(
      only(snapshot(20), { sizeToNode: { reference: 20, max: 1.5 } }).style
        .fontSize
    ).toBeCloseTo(size * 1.5)
    expect(() => only(snapshot(), { sizeToNode: { min: 2, max: 1 } })).toThrow(
      RangeError
    )
  })

  it('paints decoration layers after nodes but before labels, in Canvas and SVG', () => {
    const { container, order } = recordingContainer()
    const renderer = new CanvasGraphRenderer({
      pixelRatio: () => 1,
      labels: { haloWidth: 5 }
    })
    renderer.mount(container)
    renderer.resize({ width: 300, height: 200 })
    renderer.addLayer({
      id: 'rings',
      type: 'canvas',
      order: 'decoration',
      draw: () => void order.push('decoration'),
      svg: () => [
        { type: 'circle', cx: 150, cy: 100, r: 18, stroke: '#7c3aed' }
      ]
    })
    renderer.render(snapshot())
    const node = order.indexOf('node'),
      decoration = order.indexOf('decoration'),
      text = order.indexOf('text:Orders')
    expect(node).toBeGreaterThanOrEqual(0)
    expect(decoration).toBeGreaterThan(node)
    expect(text).toBeGreaterThan(decoration)
    expect(order.slice(decoration, text)).toContain('lineWidth:5')
    expect(order.slice(decoration, text)).toContain('halo')

    const svg = renderer.exportSvg({ scope: 'graph' }).svg
    expect(svg.indexOf('<circle')).toBeLessThan(svg.indexOf('<text'))
    expect(svg).toContain('stroke-width="5" stroke-linejoin="round"')
    renderer.destroy()
  })

  it('takes new label options while it is mounted', () => {
    const { container, order } = recordingContainer()
    const renderer = new CanvasGraphRenderer({ labels: { minZoom: 0.4 } })
    renderer.mount(container)
    renderer.resize({ width: 300, height: 200 })
    const graph = snapshot(10, 1, 0.3)
    const drawsLabel = () => {
      order.length = 0
      renderer.render(graph)
      return order.includes('text:Orders')
    }
    expect(drawsLabel()).toBe(false)
    renderer.setLabels({ mode: 'all' })
    expect(drawsLabel()).toBe(true)
    expect(() => renderer.setLabels({ nodeGap: -1 })).toThrow(RangeError)
    expect(drawsLabel()).toBe(true)
    renderer.setLabels({ minZoom: 0.4 })
    expect(drawsLabel()).toBe(false)
    renderer.setLabels()
    expect(drawsLabel()).toBe(true)
    renderer.destroy()
  })

  it('rejects unknown layer orders and invalid renderer label options', () => {
    const renderer = new CanvasGraphRenderer()
    expect(() =>
      renderer.addLayer({
        id: 'bad',
        type: 'canvas',
        order: 'labels' as never,
        draw: () => undefined
      })
    ).toThrow()
    expect(
      () => new CanvasGraphRenderer({ labels: { nodeGap: Number.NaN } })
    ).toThrow(RangeError)
    expect(
      () =>
        new CanvasGraphRenderer({ labels: { sizeToNode: { reference: 0 } } })
    ).toThrow(RangeError)
  })
})

describe('artifact label centers away from the reference zoom', () => {
  const blockedAt = (zoom: number, screenOffset = false) => {
    const base = snapshot(20, 1, zoom)
    // Accepted at zoom 1 with a 0.5 px gap below the outer stroke: radius 20,
    // half stroke, 3 px collision padding and half of the 14.4 px text block.
    const center = { x: 0, y: 20.5 + 3 + 7.2 + 0.5 }
    return resolveRenderLabelLayouts(
      {
        ...base,
        labels: base.labels.map((label) =>
          screenOffset
            ? { ...label, screenOffset: { x: 0, y: -40 } }
            : { ...label, layoutCenter: center }
        )
      },
      measure,
      { mode: 'placement' }
    )
  }

  it('keeps the accepted center where it still fits', () => {
    const result = blockedAt(1)
    const placement = result.placementReport!.placements[0]
    expect(placement.status).toBe('placed')
    expect(placement.worldCenter!.y).toBeCloseTo(31.2)
    expect(result.placementReport!.placements[0].fallback).toBeUndefined()
  })

  it('falls back to the owner candidates instead of dropping the label', () => {
    const result = blockedAt(0.9)
    const placement = result.placementReport!.placements[0]
    expect(placement).toMatchObject({ status: 'placed', fallback: 'owner' })
    expect(result.labels.map((label) => label.id)).toEqual(['node:a'])
    // The owner's first candidate is below the node, clear of its stroke.
    expect(placement.bounds!.top).toBeGreaterThanOrEqual(100 + 18 + 0.5)
  })

  it('keeps application screen offsets as fixed candidates', () => {
    const placement = blockedAt(0.9, true).placementReport!.placements[0]
    expect(placement.status).toBe('conflict')
  })
})
