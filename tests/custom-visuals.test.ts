import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createCanvasEdgeStrokeVisual,
  createWaterpipeEdgeVisual,
  createViewport,
  distanceToEdgePath,
  traceEdgePath,
  freezeRenderSnapshot,
  resolveDisplayDetail,
  resolveEdgeGeometries,
  type CanvasNodeVisual,
  type CanvasEdgeVisual,
  type RenderSnapshot
} from '@graphspotlight/renderer'

it('measures the painted arc at large loop radii and excludes the gap', () => {
  const geometry = {
    kind: 'loop',
    center: { x: 0, y: 0 },
    radius: 512,
    startAngle: 0.6,
    endAngle: Math.PI - 0.6,
    counterclockwise: true,
    arrowFrom: { x: 0, y: 0 },
    target: { x: 0, y: 0 },
    label: { x: 0, y: -512 }
  } as const
  const point = { x: 442.0056045, y: -272.9675724 }
  expect(distanceToEdgePath(point, geometry)).toBeCloseTo(7.5, 6)
  expect(distanceToEdgePath({ x: 0, y: 512 }, geometry)).toBeGreaterThan(8)
})

function fixture(): RenderSnapshot {
  const node = (id: string, x: number) => ({
    id,
    key: id,
    position: { x, y: 0 },
    radius: 20,
    size: { width: 40, height: 40 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, radius: 20 }
  })
  return {
    viewport: createViewport({ width: 300, height: 200 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [node('a', -50), node('b', 50)],
    edges: [
      {
        id: 'ab',
        key: 'ab',
        sourceId: 'a',
        targetId: 'b',
        sourceKey: 'a',
        targetKey: 'b',
        sourcePoint: { x: -50, y: 0 },
        targetPoint: { x: 50, y: 0 },
        attributes: {},
        directed: false,
        style: DEFAULT_RENDER_THEME.edge
      }
    ],
    labels: []
  }
}
const donut: CanvasNodeVisual = {
  bounds: () => ({ minX: -18, minY: -18, maxX: 18, maxY: 18 }),
  draw: () => {},
  hitTest: (point) =>
    Math.hypot(point.x, point.y) >= 8 && Math.hypot(point.x, point.y) <= 16
}
function mounted<N, E>(renderer: CanvasGraphRenderer<N, E>) {
  const context = {
    lineWidth: 0,
    strokeStyle: '',
    save: vi.fn(),
    restore: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    quadraticCurveTo: vi.fn(),
    measureText: () => ({ width: 10 }),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    drawImage: vi.fn()
  }
  const canvas = {
    style: {},
    width: 0,
    height: 0,
    parentNode: null,
    setAttribute() {},
    getContext: () => context,
    toDataURL: () => 'data:image/png;base64,test'
  }
  const ownerDocument = {
    createElement: (): unknown => ({ ...canvas, style: {}, ownerDocument })
  }
  const container = {
    ownerDocument,
    appendChild() {},
    removeChild() {}
  }
  renderer.mount(container as unknown as HTMLElement)
  renderer.resize({ width: 300, height: 200 })
  return context
}

describe('custom Canvas visuals', () => {
  it('uses custom selection bounds only for visual selection, not drawing or picking', () => {
    const selectionBounds = vi.fn(() => ({
      minX: -10,
      minY: -10,
      maxX: 10,
      maxY: 10
    }))
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: (node) =>
          node.id === 'a' ? { ...donut, selectionBounds } : donut
      }
    })
    const context = mounted(renderer)
    const snapshot = fixture()
    renderer.render(snapshot)
    expect(context.rect).toHaveBeenCalledWith(-18, -18, 36, 36)
    expect(renderer.pick({ x: 114, y: 100 }, snapshot)).toMatchObject({
      nodeId: 'a'
    })
    expect(renderer.getCustomNodeBounds(snapshot).get('a')).toEqual({
      minX: 82,
      minY: 82,
      maxX: 118,
      maxY: 118
    })
    expect(selectionBounds).not.toHaveBeenCalled()
    const zoomed = { ...snapshot, viewport: { ...snapshot.viewport, zoom: 2 } }
    const selected = renderer.getCustomNodeSelectionBounds(zoomed)
    expect(selected.get('a')).toEqual({
      minX: 30,
      minY: 80,
      maxX: 70,
      maxY: 120
    })
    expect(selected.has('b')).toBe(false)
    expect(selectionBounds).toHaveBeenCalledTimes(1)
    expect(selectionBounds).toHaveBeenCalledWith(snapshot.nodes[0])
  })

  it('keeps invalid selection geometry isolated to the region query', () => {
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          ...donut,
          selectionBounds: () => ({
            minX: 9,
            minY: -8,
            maxX: 8,
            maxY: 8
          })
        })
      }
    })
    mounted(renderer)
    const snapshot = fixture()
    expect(() => renderer.render(snapshot)).not.toThrow()
    expect(() => renderer.getCustomNodeSelectionBounds(snapshot)).toThrow(
      /finite with positive/
    )
  })

  it('paints the Waterpipe contour, reservoir and one solid utilization band', () => {
    type Data = { load: number }
    const renderer = new CanvasGraphRenderer<unknown, Data>({
      visuals: {
        edge: createWaterpipeEdgeVisual({ utilization: 'load', width: 20 })
      }
    })
    const context = mounted(renderer)
    const strokes: [string, number][] = []
    context.stroke.mockImplementation(() => {
      strokes.push([context.strokeStyle, context.lineWidth])
    })
    const base = fixture()
    renderer.render({
      ...base,
      nodes: base.nodes.map((node) => ({
        ...node,
        style: { ...node.style, strokeWidth: 0 }
      })),
      edges: [{ ...base.edges[0], data: { load: 72 } }]
    })
    expect(strokes).toEqual([
      [DEFAULT_RENDER_THEME.edge.stroke, 20],
      ['#0d2638', 20 * 0.76],
      ['#22d3ee', 20 * 0.76 * 0.72]
    ])
  })

  it.each(['css-pixel', 'world'] as const)(
    'exports rounded, concentric Waterpipe strokes in %s units',
    (widthUnit) => {
      type Data = { load: number; width: number }
      const renderer = new CanvasGraphRenderer<unknown, Data>({
        visuals: {
          edge: createWaterpipeEdgeVisual({
            utilization: 'load',
            width: 18,
            widthUnit,
            getWidth: (edge) => edge.data?.width
          })
        }
      })
      const context = mounted(renderer)
      for (const zoom of [0.25, 1, 2]) {
        const base = fixture()
        const edge = {
          ...base.edges[0],
          data: { load: 72, width: 20 },
          route: [
            { x: -50, y: 0 },
            { x: 0, y: 10 },
            { x: 50, y: 0 }
          ],
          style: { ...base.edges[0].style, cornerRadius: 0, opacity: 0.65 }
        }
        const snapshot = {
          ...base,
          viewport: createViewport({ ...base.viewport, zoom }),
          nodes: base.nodes.map((node) => ({
            ...node,
            style: { ...node.style, strokeWidth: 0 }
          })),
          edges: [edge]
        }
        const canvasStrokes: [string, number][] = []
        context.stroke.mockImplementation(() => {
          canvasStrokes.push([context.strokeStyle, context.lineWidth])
        })
        renderer.render(snapshot)
        const result = renderer.exportSvg({
          scope: 'graph',
          unsupportedVisuals: 'error'
        })
        const paths = [
          ...result.svg.matchAll(
            /<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([^"]+)" stroke-linecap="round" stroke-linejoin="round">/g
          )
        ]
        expect(paths).toHaveLength(3)
        expect(new Set(paths.map((path) => path[1])).size).toBe(1)
        expect(paths[0][1].match(/ L/g)).toHaveLength(2)
        expect(paths.map((path) => [path[2], Number(path[3])])).toEqual(
          canvasStrokes
        )
        const outer = widthUnit === 'world' ? 20 * zoom : 20
        expect(canvasStrokes.map(([, width]) => width)).toEqual([
          outer,
          outer * 0.76,
          outer * 0.76 * 0.72
        ])
        expect(result.svg).toContain('<g opacity="0.65"')
        expect(result.omittedVisuals).toEqual([])
        expect(result.containsRasterImages).toBe(false)

        renderer.render({
          ...snapshot,
          edges: [{ ...edge, data: { ...edge.data, load: 0 } }]
        })
        const empty = renderer.exportSvg({ unsupportedVisuals: 'error' })
        expect(empty.svg).toContain('stroke="#0d2638"')
        expect(empty.svg).not.toContain('stroke="#22d3ee"')
      }
    }
  )

  it('picks a wide Waterpipe and applies per-edge fallback without changing graph data', () => {
    type Data = { load: number; width: number }
    const renderer = new CanvasGraphRenderer<unknown, Data>({
      visuals: {
        edge: createWaterpipeEdgeVisual({
          utilization: 'load',
          width: 16,
          getWidth: (edge) => edge.data?.width,
          override: (edge) => (edge.data?.load === 0 ? null : undefined)
        })
      }
    })
    mounted(renderer)
    const base = fixture()
    const snapshot = (load: number, width: number) => ({
      ...base,
      edges: [{ ...base.edges[0], data: { load, width } }]
    })
    for (const [load, width, expected] of [
      [72, 32, 'edge'],
      [72, 16, 'canvas'],
      [0, 32, 'canvas']
    ] as const) {
      const graph = snapshot(load, width)
      renderer.render(graph)
      expect(renderer.pick({ x: 150, y: 112 }, graph).type).toBe(expected)
    }
  })

  it('selects a path-bound visual per edge and keeps standard paint and picking as fallback', () => {
    type Data = { monitored: boolean }
    const draw = vi.fn<CanvasEdgeVisual<unknown, Data>['draw']>(
      (context, { geometry }) => {
        expect(context.lineWidth).toBe(20)
        expect(context.strokeStyle).toBe('#7b879a')
        context.beginPath()
        traceEdgePath(context, geometry)
        context.stroke()
      }
    )
    const stroke = createCanvasEdgeStrokeVisual<
      unknown,
      { monitored: boolean }
    >(20, draw)
    const renderer = new CanvasGraphRenderer<unknown, Data>({
      visuals: { edge: (edge) => (edge.data?.monitored ? stroke : null) }
    })
    const context = mounted(renderer)
    const base = fixture()
    const standard = {
      ...base,
      nodes: base.nodes.map((node) => ({
        ...node,
        style: { ...node.style, strokeWidth: 0 }
      })),
      edges: [{ ...base.edges[0], data: { monitored: false } }]
    }
    renderer.render(standard)
    expect(draw).not.toHaveBeenCalled()
    expect(context.moveTo).toHaveBeenCalledWith(120, 100)
    expect(context.lineTo).toHaveBeenCalledWith(180, 100)
    expect(context.stroke).toHaveBeenCalledOnce()
    expect(renderer.pick({ x: 150, y: 106 }, standard).type).toBe('edge')
    expect(renderer.pick({ x: 150, y: 109 }, standard).type).toBe('canvas')

    const custom = {
      ...standard,
      edges: [{ ...standard.edges[0], data: { monitored: true } }]
    }
    renderer.render(custom)
    expect(draw).toHaveBeenCalledOnce()
    expect(draw.mock.calls[0][1]).toMatchObject({
      edge: { data: { monitored: true }, style: DEFAULT_RENDER_THEME.edge },
      geometry: { kind: 'line', label: { x: 150, y: 100 } }
    })
    expect(renderer.pick({ x: 150, y: 109 }, custom).type).toBe('edge')
    expect(renderer.pick({ x: 150, y: 111 }, custom).type).toBe('canvas')

    const reduced = {
      ...custom,
      displayDetail: resolveDisplayDetail(
        { mode: 'structure-only' },
        { zoom: 1, visibleNodeCount: 2, visibleEdgeCount: 1 }
      )
    }
    renderer.render(reduced)
    expect(draw).toHaveBeenCalledOnce()
    expect(context.stroke).toHaveBeenCalledTimes(3)
    expect(renderer.pick({ x: 150, y: 109 }, reduced).type).toBe('canvas')
    renderer.destroy()
  })

  it('retains an explicit measured rectangle body when custom visuals decorate its interior', () => {
    const renderer = new CanvasGraphRenderer({ visuals: { node: () => donut } })
    const snapshot = freezeRenderSnapshot({
      ...fixture(),
      nodes: fixture().nodes.map((node) => ({
        ...node,
        boundary: 'rectangle' as const
      }))
    })
    // The same donut is a replacement on ordinary nodes, but cannot erase the
    // physical body explicitly shared with a measured HTML card.
    expect(renderer.pick({ x: 100, y: 100 }, snapshot)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(renderer.pick({ x: 119, y: 119 }, snapshot)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    renderer.destroy()
  })

  it('lets a measured replacement control painting and point picking without moving its edge boundary', () => {
    const draw = vi.fn()
    const replacement: CanvasNodeVisual = {
      ...donut,
      measuredBody: 'replace',
      draw
    }
    class MeasuredReplacement implements CanvasNodeVisual {
      get measuredBody() {
        return replacement.measuredBody
      }
      bounds = donut.bounds
      hitTest = donut.hitTest
      draw = draw
    }
    const renderer = new CanvasGraphRenderer({
      visuals: { node: () => replacement }
    })
    const context = mounted(renderer)
    const snapshot = freezeRenderSnapshot({
      ...fixture(),
      nodes: fixture().nodes.map((node) => ({
        ...node,
        boundary: 'rectangle' as const
      }))
    })
    renderer.render(snapshot)
    expect(draw).toHaveBeenCalledTimes(2)
    expect(context.fill).not.toHaveBeenCalled()
    expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('canvas')
    expect(renderer.pick({ x: 111, y: 100 }, snapshot)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(renderer.pick({ x: 119, y: 119 }, snapshot).type).toBe('canvas')
    expect(resolveEdgeGeometries(snapshot).get('ab')).toMatchObject({
      source: { x: 120, y: 100 }
    })
    renderer.setVisuals({ node: () => new MeasuredReplacement() })
    expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('canvas')
    expect(renderer.pick({ x: 111, y: 100 }, snapshot).type).toBe('node')
    renderer.destroy()
  })
  it('captures prototype methods while retaining their application-owned receiver', () => {
    class Visual implements CanvasNodeVisual {
      private readonly radius = 10
      bounds() {
        return {
          minX: -this.radius,
          minY: -this.radius,
          maxX: this.radius,
          maxY: this.radius
        }
      }
      draw() {}
      hitTest(point: { x: number; y: number }) {
        return Math.hypot(point.x, point.y) <= this.radius
      }
    }
    const renderer = new CanvasGraphRenderer({
      visuals: { node: () => new Visual() }
    })
    expect(
      renderer.pick({ x: 100, y: 100 }, freezeRenderSnapshot(fixture())).type
    ).toBe('node')
    renderer.destroy()
  })
  it('uses custom edge bounds for viewport culling instead of the distant source path', () => {
    const draw = vi.fn()
    const renderer = new CanvasGraphRenderer({
      visuals: {
        edge: () => ({
          bounds: () => ({ minX: 40, minY: 40, maxX: 60, maxY: 60 }),
          draw,
          hitTest: () => true
        })
      }
    })
    mounted(renderer)
    const base = fixture()
    const snapshot = freezeRenderSnapshot({
      ...base,
      nodes: base.nodes.map((node) => ({
        ...node,
        position: { x: node.position.x - 1000, y: 0 }
      })),
      edges: base.edges.map((edge) => ({
        ...edge,
        sourcePoint: { x: -1050, y: 0 },
        targetPoint: { x: -950, y: 0 }
      }))
    })
    renderer.render(snapshot)
    expect(draw).toHaveBeenCalledOnce()
    expect(renderer.pick({ x: 50, y: 50 }, snapshot).type).toBe('edge')
    renderer.destroy()
  })

  it('restores Canvas state after rejecting asynchronous draw callbacks', () => {
    const renderer = new CanvasGraphRenderer({
      visuals: { node: () => ({ ...donut, draw: async () => {} }) }
    })
    const context = mounted(renderer)
    expect(() => renderer.render(fixture())).toThrow('must be synchronous')
    expect(context.save.mock.calls.length).toBe(
      context.restore.mock.calls.length
    )
    renderer.destroy()
  })
  it.each([false, true])(
    'uses precise node holes and bounded custom edge hits (prepared=%s)',
    (prepared) => {
      const renderer = new CanvasGraphRenderer({
        visuals: {
          node: (node) => (node.id === 'a' ? donut : null),
          edge: () => ({
            bounds: () => ({ minX: 140, minY: 110, maxX: 160, maxY: 130 }),
            draw() {},
            hitTest: (point) => point.y >= 115
          })
        }
      })
      const snapshot = prepared ? freezeRenderSnapshot(fixture()) : fixture()
      expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('canvas')
      expect(renderer.pick({ x: 114, y: 100 }, snapshot)).toMatchObject({
        type: 'node',
        nodeId: 'a'
      })
      expect(renderer.pick({ x: 119, y: 100 }, snapshot).type).toBe('canvas')
      expect(renderer.pick({ x: 150, y: 120 }, snapshot)).toMatchObject({
        type: 'edge',
        edgeId: 'ab'
      })
      expect(renderer.pick({ x: 150, y: 100 }, snapshot).type).toBe('canvas')
      expect(renderer.pick({ x: 150, y: 132 }, snapshot).type).toBe('canvas')
      renderer.destroy()
    }
  )

  it('invalidates captured bounds and spatial indexes even for the identical immutable snapshot', () => {
    let left = 130
    const resolve = vi.fn((): CanvasEdgeVisual => ({
      bounds: () => ({ minX: left, minY: 120, maxX: left + 10, maxY: 130 }),
      draw() {},
      hitTest: () => true
    }))
    const renderer = new CanvasGraphRenderer({ visuals: { edge: resolve } })
    const snapshot = freezeRenderSnapshot(fixture())
    expect(renderer.pick({ x: 135, y: 125 }, snapshot).type).toBe('edge')
    expect(renderer.pick({ x: 135, y: 125 }, snapshot).type).toBe('edge')
    expect(resolve).toHaveBeenCalledOnce()
    left = 160
    renderer.invalidateVisuals()
    expect(renderer.pick({ x: 135, y: 125 }, snapshot).type).toBe('canvas')
    expect(renderer.pick({ x: 165, y: 125 }, snapshot).type).toBe('edge')
    expect(resolve).toHaveBeenCalledTimes(2)
    renderer.setVisuals({})
    expect(renderer.pick({ x: 165, y: 125 }, snapshot).type).toBe('canvas')
    expect(renderer.pick({ x: 150, y: 100 }, snapshot).type).toBe('edge')
    renderer.destroy()
  })

  it('snapshots configuration and definition functions until explicit invalidation', () => {
    const definition = { ...donut }
    const config = { node: () => definition as CanvasNodeVisual | null }
    const renderer = new CanvasGraphRenderer({ visuals: config })
    const snapshot = freezeRenderSnapshot(fixture())
    expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('canvas')
    config.node = () => null
    definition.hitTest = () => true
    expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('canvas')
    renderer.invalidateVisuals()
    expect(renderer.pick({ x: 100, y: 100 }, snapshot).type).toBe('node')
    renderer.destroy()
  })

  it.each([
    { minX: NaN, minY: 0, maxX: 1, maxY: 1 },
    { minX: 0, minY: 0, maxX: Infinity, maxY: 1 },
    { minX: 2, minY: 0, maxX: 1, maxY: 1 },
    { minX: 0, minY: 0, maxX: 0, maxY: 1 }
  ])('rejects invalid visual bounds before picking: %o', (bounds) => {
    const renderer = new CanvasGraphRenderer({
      visuals: { node: () => ({ ...donut, bounds: () => bounds }) }
    })
    expect(() => renderer.pick({ x: 100, y: 100 }, fixture())).toThrow(
      'finite with positive'
    )
    renderer.destroy()
  })

  it('draws, picks and culls a node visual that reaches past its body', () => {
    const draws: string[] = []
    const badge: CanvasNodeVisual = {
      bounds: () => ({ minX: -20, minY: -40, maxX: 40, maxY: 20 }),
      draw: (_, { node }) => void draws.push(String(node.id)),
      hitTest: ({ x, y }) =>
        Math.hypot(x, y) <= 20 || Math.hypot(x - 30, y + 30) <= 10
    }
    const renderer = new CanvasGraphRenderer({
      visuals: { node: (node) => (node.id === 'a' ? badge : null) }
    })
    mounted(renderer)
    const snapshot = fixture()
    renderer.render(snapshot)
    expect(draws).toEqual(['a'])
    // Node a is centered at (100, 100).
    expect(renderer.pick({ x: 130, y: 70 })).toMatchObject({ nodeId: 'a' })
    expect(renderer.pick({ x: 110, y: 65 })?.type).toBe('canvas')
    expect(renderer.pick({ x: 200, y: 100 })).toMatchObject({ nodeId: 'b' })
    // Only the badge is left on screen.
    renderer.render(
      freezeRenderSnapshot({
        ...snapshot,
        viewport: createViewport({
          width: 300,
          height: 200,
          center: { x: 130, y: 0 }
        })
      })
    )
    expect(draws).toEqual(['a', 'a'])
    renderer.destroy()
  })

  it('keeps the body of a measured node clickable next to its badge', () => {
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: () => ({ minX: 10, minY: -40, maxX: 40, maxY: -10 }),
          draw: () => {},
          hitTest: ({ x, y }) => Math.hypot(x - 25, y + 25) <= 15
        })
      }
    })
    mounted(renderer)
    const base = fixture()
    const snapshot = freezeRenderSnapshot({
      ...base,
      nodes: base.nodes
        .slice(0, 1)
        .map((node) => ({ ...node, boundary: 'rectangle' as const })),
      edges: []
    })
    renderer.render(snapshot)
    expect(renderer.pick({ x: 85, y: 115 })).toMatchObject({ nodeId: 'a' })
    expect(renderer.pick({ x: 130, y: 70 })).toMatchObject({ nodeId: 'a' })
    expect(renderer.pick({ x: 130, y: 110 })?.type).toBe('canvas')
    renderer.destroy()
  })

  it('uses identical LOD fallback for drawing and picking, retaining important full details', () => {
    const full = vi.fn()
    const simple = vi.fn()
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: (node) =>
          node.id === 'a'
            ? {
                ...donut,
                draw: full,
                simplified: { ...donut, draw: simple, hitTest: () => true }
              }
            : null
      }
    })
    mounted(renderer)
    const snapshot = fixture()
    const minimal = {
      ...snapshot,
      displayDetail: resolveDisplayDetail(
        { mode: 'minimal' },
        { zoom: 1, visibleNodeCount: 2, visibleEdgeCount: 1 }
      )
    }
    renderer.render(minimal)
    expect(simple).toHaveBeenCalledOnce()
    expect(full).not.toHaveBeenCalled()
    expect(renderer.pick({ x: 100, y: 100 }, minimal).type).toBe('node')
    const selected = {
      ...minimal,
      interaction: { ...snapshot.interaction, selectedNodeIds: ['a'] }
    }
    renderer.render(selected)
    expect(full).toHaveBeenCalledOnce()
    expect(renderer.pick({ x: 100, y: 100 }, selected).type).toBe('canvas')
    renderer.destroy()
  })

  it('falls back to built-in geometry when no simplified custom definition exists', () => {
    const renderer = new CanvasGraphRenderer({ visuals: { node: () => donut } })
    const snapshot = {
      ...fixture(),
      displayDetail: resolveDisplayDetail(
        { mode: 'structure-only' },
        { zoom: 1, visibleNodeCount: 2, visibleEdgeCount: 1 }
      )
    }
    expect(renderer.pick({ x: 100, y: 100 }, snapshot)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    renderer.destroy()
  })

  it('copies nested stationary hysteresis decisions from direct mutable snapshots', () => {
    const stationaryLabels = {
      nodeLabels: 'all' as const,
      edgeLabels: 'all' as const
    }
    const snapshot = freezeRenderSnapshot({
      ...fixture(),
      displayDetail: {
        ...resolveDisplayDetail(
          { mode: 'auto' },
          { zoom: 1, visibleNodeCount: 2, visibleEdgeCount: 1, moving: true }
        ),
        stationaryLabels
      }
    })
    expect(snapshot.displayDetail!.stationaryLabels).not.toBe(stationaryLabels)
    expect(Object.isFrozen(snapshot.displayDetail!.stationaryLabels)).toBe(true)
  })

  it('changes node and edge hit bounds with motion fallback and preserves important owners', () => {
    const heavy = vi.fn()
    const edge: CanvasEdgeVisual = {
      bounds: () => ({ minX: 140, maxX: 160, minY: 60, maxY: 105 }),
      draw: heavy,
      hitTest: (point) => point.y < 80
    }
    const renderer = new CanvasGraphRenderer({
      visuals: { node: () => ({ ...donut, draw: heavy }), edge: () => edge }
    })
    mounted(renderer)
    const base = fixture()
    const moving = {
      ...base,
      displayDetail: resolveDisplayDetail(
        { mode: 'auto' },
        { zoom: 1, visibleNodeCount: 2, visibleEdgeCount: 1, moving: true }
      )
    }
    renderer.render(base)
    expect(heavy).toHaveBeenCalled()
    expect(renderer.pick({ x: 100, y: 100 }, base).type).toBe('canvas')
    expect(renderer.pick({ x: 150, y: 70 }, base).type).toBe('edge')
    heavy.mockClear()
    renderer.render(moving)
    expect(heavy).not.toHaveBeenCalled()
    expect(renderer.pick({ x: 100, y: 100 }, moving).type).toBe('node')
    expect(renderer.pick({ x: 150, y: 70 }, moving).type).toBe('canvas')
    const important = {
      ...moving,
      interaction: {
        ...base.interaction,
        focusedNodeId: 'a',
        selectedEdgeIds: ['ab']
      }
    }
    renderer.render(important)
    expect(heavy).toHaveBeenCalledTimes(2)
    expect(renderer.pick({ x: 100, y: 100 }, important).type).toBe('canvas')
    expect(renderer.pick({ x: 150, y: 70 }, important).type).toBe('edge')
    renderer.destroy()
  })

  it('clips custom painting, retains Canvas state on throw and rejects synchronous invalidation', () => {
    const renderer = new CanvasGraphRenderer()
    const context = mounted(renderer)
    renderer.setVisuals({
      node: () => ({
        ...donut,
        draw() {
          throw new Error('draw failed')
        }
      })
    })
    expect(() => renderer.render(fixture())).toThrow('draw failed')
    expect(context.rect).toHaveBeenCalledWith(-18, -18, 36, 36)
    expect(context.clip).toHaveBeenCalled()
    expect(context.save.mock.calls.length).toBe(
      context.restore.mock.calls.length
    )
    renderer.setVisuals({
      node: () => ({
        ...donut,
        draw() {
          renderer.invalidateVisuals()
        }
      })
    })
    expect(() => renderer.render(fixture())).toThrow(
      'must not configure or invalidate'
    )
    expect(context.save.mock.calls.length).toBe(
      context.restore.mock.calls.length
    )
    renderer.setVisuals({})
    expect(() => renderer.render(fixture())).not.toThrow()
    expect(renderer.exportImage().dataUrl).toContain('data:image/png')
    renderer.destroy()
  })

  it('validates runtime callback definitions, hit booleans and zero-width custom edge fills', () => {
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({ ...donut, hitTest: () => 'yes' as unknown as boolean })
      }
    })
    expect(() => renderer.pick({ x: 100, y: 100 }, fixture())).toThrow(
      'boolean'
    )
    renderer.setVisuals({
      edge: () => ({
        bounds: () => ({ minX: 140, minY: 110, maxX: 160, maxY: 130 }),
        draw() {},
        hitTest: () => true
      })
    })
    const snapshot = fixture()
    expect(
      renderer.pick(
        { x: 150, y: 120 },
        {
          ...snapshot,
          edges: snapshot.edges.map((edge) => ({
            ...edge,
            style: { ...edge.style, strokeWidth: 0 }
          }))
        }
      ).type
    ).toBe('edge')
    renderer.destroy()
  })

  describe('while the camera moves over many own drawings', () => {
    const many = (visual: CanvasNodeVisual) => {
      vi.useFakeTimers()
      const draw = vi.fn()
      const visuals = { node: () => ({ ...visual, draw }) }
      const renderer = new CanvasGraphRenderer({ visuals })
      const context = mounted(renderer)
      const base = fixture()
      const snapshot = freezeRenderSnapshot({
        ...base,
        nodes: Array.from({ length: 1_000 }, (_, index) => ({
          ...base.nodes[0],
          id: `n${index}`,
          key: `n${index}`,
          position: { x: (index % 40) - 20, y: 0 }
        })),
        edges: []
      })
      const pan = (x: number) => {
        const viewport = { ...snapshot.viewport, center: { x, y: 0 } }
        renderer.render(freezeRenderSnapshot({ ...snapshot, viewport }))
      }
      renderer.render(snapshot)
      expect(draw).toHaveBeenCalledTimes(1_000)
      draw.mockClear()
      return { renderer, visuals, context, draw, pan }
    }
    afterEach(() => vi.useRealTimers())

    it('moves the last picture and draws again at rest', () => {
      const { renderer, context, draw, pan } = many(donut)
      const repaint = vi.fn(() => pan(20))
      renderer.setInvalidationHandler(repaint)
      pan(10)
      pan(20)
      // One copy, then one picture for each frame.
      expect(context.drawImage).toHaveBeenCalledTimes(3)
      expect(draw).not.toHaveBeenCalled()
      vi.advanceTimersByTime(100)
      expect(repaint).toHaveBeenCalledTimes(1)
      expect(draw).toHaveBeenCalledTimes(1_000)
      renderer.destroy()
    })

    it('shows new drawings at once', () => {
      const { renderer, visuals, context, draw, pan } = many(donut)
      pan(10)
      renderer.setVisuals({ ...visuals })
      pan(20)
      expect(context.drawImage).toHaveBeenCalledTimes(2)
      expect(draw).toHaveBeenCalledTimes(1_000)
      renderer.destroy()
    })

    it('keeps drawing what moves by itself', () => {
      const { renderer, context, draw, pan } = many({
        ...donut,
        animated: true
      })
      pan(10)
      expect(context.drawImage).not.toHaveBeenCalled()
      expect(draw).toHaveBeenCalledTimes(1_000)
      renderer.destroy()
    })
  })
})
