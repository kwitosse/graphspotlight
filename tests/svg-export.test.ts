import { describe, expect, it, vi } from 'vitest'
import { reactive, readonly } from 'vue'
import { createGroupBackgroundLayer } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  createCanvasImageVisual,
  createCanvasRingVisual,
  exportGraphSvg,
  resolveEdgeGeometries,
  resolveRenderLabelLayouts,
  resolveRenderTheme,
  type AutomaticLabelOptions,
  type CanvasGraphLayer,
  type CanvasImageAsset,
  type CanvasImageVisualOptions,
  type GraphSvgExport,
  type GraphSvgExportOptions,
  type RenderSnapshot,
  type ResolvedTheme
} from '@graphspotlight/renderer'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
const loadingAsset: CanvasImageAsset = {
  url: 'icon.svg',
  getState: () => ({ status: 'loading', url: 'icon.svg', exportReady: false }),
  subscribe: () => () => {},
  retry() {},
  cancel() {},
  dispose() {}
}

it('snapshots reactive SVG companions through the vector schema', () => {
  const draft = reactive({
    width: 20,
    height: 20,
    svgPrimitives: [
      {
        type: 'polyline' as const,
        points: [
          [-8, 0],
          [0, 3],
          [8, 0]
        ] as [number, number][],
        stroke: '#987',
        strokeDash: [2, 4],
        get appState(): never {
          throw new Error('Non-SVG properties must never be read')
        }
      }
    ]
  })
  const visuals = [draft, readonly(draft)].map((options) =>
    createCanvasImageVisual(loadingAsset, options)
  )
  draft.svgPrimitives[0]!.points[0]![0] = 12
  draft.svgPrimitives[0]!.strokeDash[0] = 9
  const { renderer } = mounted()
  for (const visual of visuals) {
    renderer.setVisuals({ node: () => visual })
    renderer.render(fixture())
    const { svg } = renderer.exportSvg({ unsupportedVisuals: 'error' })
    expect(svg).toContain('points="-8,0 0,3 8,0"')
    expect(svg).toContain('stroke-dasharray="2 4"')
  }
  renderer.destroy()
  expect(() =>
    createCanvasImageVisual(loadingAsset, {
      width: 32,
      height: 32,
      svgPrimitives: [{ type: 'polygon', points: Array(10001) }]
    })
  ).toThrow(/limit/)
})

it('applies node opacity independently to a managed vector background and artwork', () => {
  const { renderer } = mounted()
  const visual = createCanvasImageVisual(loadingAsset, {
    width: 16,
    height: 16,
    background: '#bcd',
    svgPrimitives: [{ type: 'circle', cx: 0, cy: 0, r: 3, fill: '#f74' }]
  })
  renderer.setVisuals({ node: () => ({ ...visual }) })
  const snapshot = fixture()
  renderer.render({
    ...snapshot,
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      style: { ...node.style, opacity: 0.5, strokeWidth: 0 }
    }))
  })
  const { svg } = renderer.exportSvg({ unsupportedVisuals: 'error' })
  expect(svg).toContain(
    'fill="#bcd" stroke="none" opacity="0.5"></rect><g opacity="0.5"><circle'
  )
  renderer.destroy()
})

it('uses a managed image vector companion independently of bitmap loading', () => {
  const { renderer } = mounted()
  const symbol = { type: 'circle' as const, cx: 0, cy: 0, r: 3, fill: '#f73' }
  const options = { width: 16, height: 16, background: 'transparent' }
  const visual = createCanvasImageVisual(loadingAsset, {
    ...options,
    svgPrimitives: [symbol]
  })
  symbol.r = 5
  renderer.setVisuals({
    node: (node) =>
      node.id === 'a' ? visual : createCanvasImageVisual(loadingAsset, options)
  })
  renderer.render(fixture())
  const vector = renderer.exportSvg({
    scope: 'selection',
    nodeIds: ['a'],
    edgeIds: [],
    unsupportedVisuals: 'error'
  })
  expect(vector.svg).toContain(
    '<circle cx="0" cy="0" r="3" fill="#f73" stroke="none"'
  )
  expect(vector.containsRasterImages).toBe(false)
  const raster = renderer.exportSvg({
    scope: 'selection',
    nodeIds: ['b'],
    edgeIds: [],
    unsupportedVisuals: 'raster'
  })
  expect(raster.rasterVisualIds).toEqual([{ ownerType: 'node', ownerId: 'b' }])
  expect(raster.containsRasterImages).toBe(true)
  expect(() =>
    createCanvasImageVisual(loadingAsset, {
      ...options,
      svgPrimitives: [
        { type: 'image', x: 0, y: 0, width: 4, height: 4, href: png }
      ] as unknown as CanvasImageVisualOptions['svgPrimitives']
    })
  ).toThrow('require vector primitives')
  renderer.setVisuals({
    node: () =>
      createCanvasImageVisual(loadingAsset, {
        ...options,
        svgPrimitives: [{ ...symbol, fill: 'url(https://example.invalid/a)' }]
      })
  })
  renderer.render(fixture())
  expect(() => renderer.exportSvg()).toThrow(
    'SVG paints must be plain CSS colors'
  )
  renderer.destroy()
})
function fixture(): RenderSnapshot {
  const node = (
    id: string,
    x: number,
    shape: 'circle' | 'diamond' | 'rounded-rect'
  ) => ({
    id,
    key: id,
    position: { x, y: 0 },
    size: { width: 40, height: 30 },
    radius: 20,
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, shape }
  })
  const edge = (id: string, source: string, target: string) => ({
    id,
    key: id,
    sourceId: source,
    targetId: target,
    sourceKey: source,
    targetKey: target,
    sourcePoint: { x: source === 'a' ? -80 : 80, y: 0 },
    targetPoint: { x: target === 'a' ? -80 : 80, y: 0 },
    attributes: {},
    directed: true,
    style: DEFAULT_RENDER_THEME.edge
  })
  return {
    viewport: createViewport({ width: 300, height: 200 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [node('a', -80, 'diamond'), node('b', 80, 'rounded-rect')],
    edges: [
      edge('ab', 'a', 'b'),
      edge('parallel', 'a', 'b'),
      edge('loop', 'a', 'a'),
      {
        ...edge('routed', 'a', 'b'),
        route: [
          { x: -80, y: 0 },
          { x: -40, y: 50 },
          { x: 40, y: 50 },
          { x: 80, y: 0 }
        ]
      }
    ],
    labels: [
      {
        id: 'label',
        ownerType: 'node',
        ownerId: 'a',
        ownerKey: 'a',
        position: { x: -80, y: 0 },
        text: '<script>&"\nאבג 😀',
        style: {
          ...DEFAULT_RENDER_THEME.label,
          maxLines: 3,
          lineHeight: 18,
          backgroundFill: '#eee'
        }
      }
    ]
  }
}
function mounted(
  labels?: AutomaticLabelOptions | true,
  metrics?: Partial<TextMetrics>
) {
  const commands: string[] = []
  const canvases: Array<{ width: number; height: number }> = []
  const container = {
    style: {},
    appendChild: vi.fn(),
    removeChild: vi.fn(),
    ownerDocument: {
      createElement: () => {
        const context = new Proxy(
          {
            measureText: (text: string) => ({
              width: text.length * 8,
              actualBoundingBoxAscent: 9,
              actualBoundingBoxDescent: 3,
              fontBoundingBoxAscent: 11,
              fontBoundingBoxDescent: 3,
              ...metrics
            })
          } as unknown as CanvasRenderingContext2D,
          {
            get(target, key) {
              if (key in target) return Reflect.get(target, key)
              return () => commands.push(String(key))
            }
          }
        )
        const canvas = {
          width: 0,
          height: 0,
          style: {},
          parentNode: null,
          setAttribute: vi.fn(),
          getContext: () => context,
          toDataURL: () => png
        }
        canvases.push(canvas)
        return canvas
      }
    }
  }
  const renderer = new CanvasGraphRenderer({
    pixelRatio: () => 1,
    labels: labels === true ? { mode: 'placement' } : labels
  })
  renderer.mount(container as unknown as HTMLElement)
  renderer.resize({ width: 300, height: 200 })
  return { renderer, commands, canvases }
}

it('puts a plain label on the baseline that Canvas draws it on', () => {
  const baseline = (ownerType: 'node' | 'edge', metrics?: object) => {
    const base = fixture()
    const label = {
      ...base.labels[0]!,
      ownerType,
      text: 'Plain',
      style: DEFAULT_RENDER_THEME.label
    }
    const { renderer } = mounted(undefined, metrics)
    renderer.render({ ...base, edges: [], labels: [label] })
    const { svg } = renderer.exportSvg({ unsupportedVisuals: 'error' })
    renderer.destroy()
    return Number(/<tspan[^>]* y="([^"]+)"/.exec(svg)![1])
  }
  // Canvas reports a baseline below the drawing point as a negative number.
  const em = { alphabeticBaseline: -9 }
  expect(baseline('node', em) - baseline('node')).toBe(9 - 11)
  expect(baseline('edge', em) - baseline('edge')).toBe(9 - 4)
})

it('says how many names are not in the file, and has room for more', () => {
  const { renderer } = mounted()
  const label = fixture().labels[0]!
  const labels = Array.from({ length: 3 }, (_, index) => ({
    ...label,
    id: `node:${index}`,
    position: { x: index * 5, y: 0 }
  }))
  renderer.render({ ...fixture(), labels })
  const count = (scale: number) =>
    renderer.exportSvg({
      scope: 'graph',
      scale,
      includeOmittedLabelCount: true,
      maxDimension: 1_000_000,
      maxPixels: 1e12
    }).omittedLabelCount
  expect(count(1)).toBeGreaterThan(0)
  expect(count(400)).toBe(0)
  expect(() => renderer.exportSvg({ maxDimension: 1_000_001 })).toThrow(
    RangeError
  )
  expect(() => renderer.exportImage({ maxDimension: 8193 })).toThrow(RangeError)
  renderer.destroy()
})

describe('SVG label budget', () => {
  function expectLegacyKeys(result: GraphSvgExport) {
    // The legacy JS host validates the complete unextended Canvas result shape.
    expect(Object.keys(result).sort()).toEqual([
      'containsRasterImages',
      'dataUrl',
      'empty',
      'fontFamilies',
      'height',
      'includedLayerIds',
      'omittedLayerIds',
      'omittedVisuals',
      'rasterVisualIds',
      'scale',
      'scope',
      'svg',
      'type',
      'unboundedLayerIds',
      'viewBox',
      'width'
    ])
    expect(Object.hasOwn(result, 'labelPlacementBudget')).toBe(false)
  }

  it('reports only budget omissions and keeps escaped text and live picks intact', ({
    onTestFinished
  }) => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    onTestFinished(() => {
      clock.mockRestore()
    })
    const { renderer, commands } = mounted({
      mode: 'placement',
      pickable: true
    })
    onTestFinished(() => renderer.destroy())
    const snapshot = fixture()
    const label = snapshot.labels[0]
    renderer.resize({ width: 600, height: 400 })
    renderer.render({
      ...snapshot,
      viewport: createViewport({ width: 600, height: 400 }),
      edges: snapshot.edges.slice(0, 1),
      interaction: { ...snapshot.interaction, selectedNodeIds: ['a'] },
      labels: [
        label,
        {
          ...label,
          id: 'hidden',
          text: 'Hidden',
          style: { ...label.style, visible: false }
        },
        { ...label, id: 'empty', text: '' },
        {
          ...label,
          id: 'missing',
          ownerId: 'missing',
          ownerKey: 'missing',
          text: 'Missing'
        }
      ]
    })
    const live = renderer.getLabelPlacements()
    expect(live?.placements.find(({ id }) => id === label.id)?.status).toBe(
      'placed'
    )
    const point = live!.placements.find(
      ({ id }) => id === label.id
    )!.screenCenter!
    const pick = renderer.pickLabel(point)
    expect(pick?.label).toMatchObject({ id: label.id, ownerId: 'a' })
    const before = [...commands]
    const normal = renderer.exportSvg({ scope: 'graph', padding: 12 })
    expectLegacyKeys(normal)
    const optedIn = renderer.exportSvg({
      scope: 'graph',
      padding: 12,
      includeLabelPlacementBudget: true
    })
    expect(optedIn).toEqual(normal)
    expectLegacyKeys(optedIn)
    expect(normal.svg).toContain('&lt;script&gt;&amp;&quot;')
    expect(normal.svg).not.toContain('<script>')
    expect(normal.svg.match(/<tspan /g)).toHaveLength(2)

    let elapsedMs = 0
    clock.mockImplementation(() => (elapsedMs += 20))
    for (const scope of ['viewport', 'graph'] as const) {
      const options = { scope, padding: 12 }
      const legacy = renderer.exportSvg(options)
      expectLegacyKeys(legacy)
      const optedOut = renderer.exportSvg({
        ...options,
        includeLabelPlacementBudget: false
      })
      expectLegacyKeys(optedOut)
      expect(optedOut).toEqual(legacy)
      const { labelPlacementBudget, ...result } = renderer.exportSvg({
        ...options,
        includeLabelPlacementBudget: true
      })
      expect(result).toEqual(legacy)
      expect(labelPlacementBudget).toEqual({
        reason: 'time',
        omittedCount: 1
      })
      expect(result.empty).toBe(false)
      expect(result.svg).not.toContain('<text')
      expect(decodeURIComponent(result.dataUrl.split(',')[1])).toBe(result.svg)
      expect(renderer.getLabelPlacements()).toBe(live)
      expect(renderer.pickLabel(point)).toEqual(pick)
      expect(commands).toEqual(before)
    }
  })

  it('reports an exhausted check budget as work', ({ onTestFinished }) => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    onTestFinished(() => {
      clock.mockRestore()
    })
    const { renderer } = mounted({ mode: 'placement', maxPlacementChecks: 1 })
    onTestFinished(() => renderer.destroy())
    renderer.render(fixture())
    const legacy = renderer.exportSvg()
    expectLegacyKeys(legacy)
    const optedOut = renderer.exportSvg({ includeLabelPlacementBudget: false })
    expectLegacyKeys(optedOut)
    expect(optedOut).toEqual(legacy)
    const { labelPlacementBudget, ...result } = renderer.exportSvg({
      includeLabelPlacementBudget: true
    })
    expect(result).toEqual(legacy)
    expect(labelPlacementBudget).toEqual({
      reason: 'work',
      omittedCount: 1
    })
    expect(result.svg).not.toContain('<text')
  })

  it('omits the diagnostic when a label cannot fit or is deliberately hidden', ({
    onTestFinished
  }) => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    onTestFinished(() => {
      clock.mockRestore()
    })
    const { renderer } = mounted({ mode: 'placement' })
    onTestFinished(() => renderer.destroy())
    const snapshot = fixture()
    const label = snapshot.labels[0]
    renderer.render({
      ...snapshot,
      labels: [
        {
          ...label,
          text: 'W'.repeat(200),
          style: { ...label.style, maxLines: 1 }
        }
      ]
    })
    expect(renderer.getLabelPlacements()?.placements[0]?.status).toBe(
      'conflict'
    )
    expectLegacyKeys(renderer.exportSvg({ includeLabelPlacementBudget: true }))
    renderer.render({
      ...snapshot,
      labels: [{ ...label, style: { ...label.style, visible: false } }]
    })
    let elapsedMs = 0
    clock.mockImplementation(() => (elapsedMs += 20))
    expectLegacyKeys(renderer.exportSvg({ includeLabelPlacementBudget: true }))
  })
})

it('keeps the SVG label backing centered and offsets its text for asymmetric insets', () => {
  const { renderer } = mounted()
  const snapshot = fixture()
  const label = snapshot.labels[0]!
  renderer.render({
    ...snapshot,
    labels: [
      {
        ...label,
        style: { ...label.style, backgroundInsets: { left: 14, right: 2 } }
      }
    ]
  })
  const { svg } = renderer.exportSvg({ scope: 'viewport' })
  expect(svg).toContain('<tspan x="76"')
  renderer.destroy()
})
describe('standalone vector export', () => {
  it('keeps explicit paths and the neighboring curves when a bundle has a route or port', () => {
    const base = fixture()
    const plain = base.edges[0]
    for (const prescribed of [
      base.edges.find((edge) => edge.id === 'routed')!,
      {
        ...plain,
        id: 'anchored',
        key: 'anchored',
        sourceAnchor: { x: -60, y: 0 }
      }
    ]) {
      const snapshot = {
        ...base,
        edges: [prescribed, plain, base.edges[1]],
        theme: resolveRenderTheme({ parallelEdges: 'symmetric' })
      }
      const paths = resolveEdgeGeometries(snapshot)
      expect(paths.get(prescribed.key)?.kind).toBe('polyline')
      expect(paths.get(plain.key)?.kind).toBe('quadratic')
      expect(paths.get(base.edges[1].key)?.kind).toBe('quadratic')
    }
  })

  it.each([3, 5, 7])(
    'draws, labels, picks and exports %i symmetric parallel edges',
    (count) => {
      const { renderer, commands } = mounted()
      const base = fixture()
      const middle = (count - 1) / 2
      const edges = Array.from({ length: count }, (_, index) => {
        const edge = base.edges[0]
        const id = `lane-${index}`
        return index % 2 === 0
          ? { ...edge, id, key: id }
          : {
              ...edge,
              id,
              key: id,
              sourceId: edge.targetId,
              sourceKey: edge.targetKey,
              targetId: edge.sourceId,
              targetKey: edge.sourceKey,
              sourcePoint: edge.targetPoint,
              targetPoint: edge.sourcePoint
            }
      })
      const snapshot: RenderSnapshot = {
        ...base,
        nodes: base.nodes.map((node) => ({
          ...node,
          style: DEFAULT_RENDER_THEME.node
        })),
        edges,
        labels: edges.map((edge) => ({
          id: edge.id,
          ownerType: 'edge',
          ownerId: edge.id,
          ownerKey: edge.key,
          text: edge.id,
          position: { x: 0, y: 0 },
          style: DEFAULT_RENDER_THEME.label
        }))
      }
      expect(resolveEdgeGeometries(snapshot).get(edges[middle].key)?.kind).toBe(
        'quadratic'
      )
      const themed = {
        ...snapshot,
        theme: resolveRenderTheme({ parallelEdges: 'symmetric' })
      }
      const paths = resolveEdgeGeometries(themed)
      const center = paths.get(edges[middle].key)!
      expect(center.kind).toBe('line')
      for (let index = 0; index < middle; index += 1) {
        const first = paths.get(edges[index].key)!
        const opposite = paths.get(edges[count - 1 - index].key)!
        expect(first.kind).toBe('quadratic')
        expect(opposite.kind).toBe('quadratic')
        expect(first.label.y + opposite.label.y).toBeCloseTo(center.label.y * 2)
        expect(first.label.y).toBeLessThan(center.label.y)
      }
      const labels = resolveRenderLabelLayouts(themed, () => ({ width: 25 }), {
        mode: 'all'
      })
      expect(
        labels.labels.find((label) => label.id === edges[middle].id)
          ?.screenPoint
      ).toEqual(center.label)
      renderer.render(themed)
      expect(
        commands.filter((command) => command === 'quadraticCurveTo')
      ).toHaveLength(count - 1)
      for (const edge of edges) {
        const path = paths.get(edge.key)!
        expect(path.target.x > path.arrowFrom.x).toBe(edge.sourceId === 'a')
        expect(renderer.pick(path.label)).toMatchObject({
          type: 'edge',
          edgeId: edge.id
        })
      }
      const svg = renderer.exportSvg().svg
      expect(svg.match(/<path d="[^"]*Q/g)).toHaveLength(count - 1)
      expect(svg).toContain(`>${edges[middle].id}</tspan>`)
      renderer.destroy()
    }
  )

  it('shares opaque crossing halos and keeps detached reports out of live picking', () => {
    const { renderer } = mounted()
    renderer.setEdgeCrossings({ enabled: true, radius: 16 })
    const base = fixture()
    const makeEdge = (
      id: string,
      x1: number,
      y1: number,
      x2: number,
      y2: number
    ) => ({
      ...base.edges[0],
      id,
      key: id,
      sourceId: `${id}s`,
      sourceKey: `${id}s`,
      targetId: `${id}t`,
      targetKey: `${id}t`,
      sourcePoint: { x: x1, y: y1 },
      targetPoint: { x: x2, y: y2 },
      directed: false,
      style: {
        ...base.edges[0].style,
        stroke: '#123456',
        strokeWidth: 2,
        opacity: 0.5,
        strokeDash: [9, 3],
        ...(id === 'upper'
          ? {
              startMarker: { shape: 'circle' as const, size: 12 },
              endMarker: { shape: 'diamond' as const, size: 12 }
            }
          : {})
      }
    })
    const snapshot = {
      ...base,
      nodes: [],
      labels: [],
      sourceVersion: 19,
      edges: [
        makeEdge('lower', -100, 0, 100, 0),
        makeEdge('upper', 0, -80, 0, 80)
      ]
    }
    renderer.render(snapshot)
    const live = renderer.getEdgeCrossings()!
    expect(() => renderer.setEdgeCrossings({ radius: Infinity })).toThrow()
    expect(renderer.getEdgeCrossings()).toBe(live)
    expect(live.bridges).toHaveLength(1)
    const bridge = live.bridges[0]
    const angle = bridge.startAngle + Math.PI / 4
    const hit = {
      x: bridge.center.x + Math.cos(angle) * bridge.radius,
      y: bridge.center.y + Math.sin(angle) * bridge.radius
    }
    expect(renderer.pick(hit)).toMatchObject({ type: 'edge', edgeId: 'upper' })
    renderer.setEdgeCrossings({ enabled: false })
    expect(renderer.getEdgeCrossings()).toBeNull()
    expect(renderer.pick(hit)).toMatchObject({ type: 'canvas' })
    renderer.setEdgeCrossings({ enabled: true, radius: 16 })
    renderer.render(snapshot)
    const refreshed = renderer.getEdgeCrossings()
    const vector = renderer.exportSvg({ scope: 'graph', edgeIds: ['upper'] })
    expect(vector.edgeCrossings?.bridges).toHaveLength(1)
    expect(vector.svg).toContain('<g opacity="1" stroke-linecap="round">')
    expect(vector.svg).toContain('opacity="0.5"')
    expect(vector.svg).toContain('stroke-width="6"')
    expect(vector.svg).toContain('stroke-dasharray="9 3"')
    const decorated = vector.svg.slice(
      vector.svg.indexOf('<g opacity="1" stroke-linecap="round">')
    )
    expect(decorated).toContain('<g opacity="0.5"><path')
    expect(decorated.indexOf('<circle')).toBeLessThan(decorated.indexOf('</g>'))
    expect(decorated.indexOf('<polygon')).toBeLessThan(
      decorated.indexOf('</g>')
    )
    const selected = renderer.exportSvg({
      scope: 'selection',
      edgeIds: ['upper']
    })
    expect(selected.edgeCrossings?.bridges).toHaveLength(0)
    const bitmap = renderer.exportImage({
      scope: 'selection',
      edgeIds: ['upper'],
      pixelRatio: 2
    })
    expect(bitmap.edgeCrossings?.bridges).toHaveLength(0)
    const currentLive = renderer.getEdgeCrossings()
    expect(currentLive).toBe(refreshed)
    expect(currentLive).toEqual(live)
    renderer.exportSvg({ scope: 'selection', edgeIds: ['lower'] })
    expect(renderer.getEdgeCrossings()).toBe(currentLive)
    expect(renderer.pick(hit)).toMatchObject({ type: 'edge', edgeId: 'upper' })
    expect(snapshot.sourceVersion).toBe(19)
    renderer.destroy()
    expect(renderer.getEdgeCrossings()).toBeNull()
  })
  it('serializes the same numeric dash phase and endpoint shapes for every path kind', () => {
    const { renderer } = mounted()
    const base = fixture()
    renderer.render({
      ...base,
      labels: [],
      edges: base.edges.map((edge) => ({
        ...edge,
        style: {
          ...edge.style,
          strokeDash: [9, 3, 2],
          strokeDashOffset: 31,
          startMarker: { shape: 'circle', size: 12 },
          endMarker: { shape: 'diamond', size: 18 }
        }
      }))
    })
    const output = renderer.exportSvg().svg
    expect(output.match(/stroke-dasharray="9 3 2"/g)).toHaveLength(4)
    expect(output.match(/stroke-dashoffset="3"/g)).toHaveLength(4)
    expect(output.match(/<circle /g)).toHaveLength(4)
    expect(output.match(/<polygon /g)).toHaveLength(4)
    expect(output).not.toMatch(/NaN|Infinity|onload=/)
    renderer.destroy()
  })
  it('exports expanded group hulls through the same bounded layer geometry', () => {
    const { renderer } = mounted()
    renderer.addLayer(
      createGroupBackgroundLayer({
        snapshot: () =>
          ({
            groups: [
              { id: 'expanded', collapsed: false, visibleNodeKeys: ['a', 'b'] },
              { id: 'empty', collapsed: false, visibleNodeKeys: [] }
            ]
          }) as never
      })
    )
    renderer.render(fixture())
    const image = renderer.exportSvg({ scope: 'graph' })
    expect(image.includedLayerIds).toEqual(['graphora-group-backgrounds'])
    expect(image.svg).toContain('fill="rgba(80,120,200,0.08)"')
    expect(image.svg).toContain('stroke="rgba(80,120,200,0.45)"')
    expect(image.svg).toMatch(/<rect [^>]*rx="8"/)
  })
  it.each([
    ['rgba(0,0,255,0.2)', 1, 'rgb(204 204 255)'],
    ['rgb(0 0 255 / 20%)', 1, 'rgb(204 204 255)'],
    ['#0000ff33', 0.5, 'rgb(230 230 255)'],
    ['#f00', 1, 'rgb(255 0 0)'],
    // Other notations keep the color of the background.
    ['hsl(240 100% 50% / 20%)', 1, '#fff']
  ])(
    'draws names and halos in the color of a group box (%s at %s)',
    (fill, opacity, expected) => {
      const { renderer } = mounted()
      renderer.addLayer(
        createGroupBackgroundLayer({
          fill,
          padding: 28,
          labels: true,
          snapshot: () =>
            ({
              groups: [
                {
                  id: 'g',
                  label: '(צוות)',
                  collapsed: false,
                  visibleNodeKeys: ['a', 'b']
                }
              ]
            }) as never
        })
      )
      const base = fixture()
      const theme = { ...base.theme, backgroundColor: '#fff' }
      renderer.render({
        ...base,
        theme,
        labels: base.labels.map((label) => ({
          ...label,
          text: 'A',
          style: theme.label
        })),
        nodes: base.nodes.map((node, index) => ({
          ...node,
          // The box follows its most visible member.
          style: { ...node.style, opacity: index === 0 ? 0.1 : opacity }
        }))
      })
      const { svg } = renderer.exportSvg({ scope: 'graph' })
      const [box, plate] = [...svg.matchAll(/<rect [^>]*rx=[^>]*>/g)].map(
        ([tag]) => tag
      )
      expect(box).toContain(`opacity="${opacity}"`)
      expect(plate).toContain(`fill="${expected}"`)
      // The label inside the box, and the name with its own direction.
      expect(svg).toMatch(
        new RegExp(`<text [^>]*stroke="${expected.replace(/[\\()]/g, '\\$&')}"`)
      )
      expect(svg).toMatch(/<text [^>]*direction="rtl"[^>]*>.*צוות/)
      const alone = renderer.exportSvg({ scope: 'graph', layers: 'none' }).svg
      expect(alone).toMatch(/<text [^>]*stroke="#fff"/)
      renderer.destroy()
    }
  )
  it('gives labels on the area of a layer a halo in its color', () => {
    const { renderer } = mounted()
    const layer: CanvasGraphLayer = {
      id: 'area',
      type: 'canvas',
      order: 'background',
      coordinates: 'world',
      labelBackgrounds: () => [
        { x: -200, y: -90, width: 400, height: 180, fill: '#0f0', opacity: 1 }
      ],
      draw() {}
    }
    renderer.addLayer(layer)
    const base = fixture()
    renderer.render({
      ...base,
      labels: base.labels.map((label) => ({
        ...label,
        style: base.theme.label
      }))
    })
    expect(renderer.exportSvg({ scope: 'graph' }).svg).toMatch(
      /<text [^>]*stroke="rgb\(0 255 0\)"/
    )
    expect(() =>
      renderer.addLayer({ ...layer, id: 'wrong', labelBackgrounds: 1 as never })
    ).toThrow('labelBackgrounds must be a function')
    renderer.destroy()
  })
  it('gives labels the halo color of the theme, as over a map that shows through', () => {
    const { renderer } = mounted()
    const base = fixture()
    const theme: ResolvedTheme = {
      ...base.theme,
      backgroundColor: 'rgba(0,0,0,0)',
      labelHaloColor: '#0f0'
    }
    renderer.render({
      ...base,
      theme,
      labels: base.labels.map((label) => ({ ...label, style: theme.label }))
    })
    expect(renderer.exportSvg({ scope: 'graph' }).svg).toMatch(
      /<text [^>]*stroke="#0f0"/
    )
    renderer.destroy()
  })
  it('exports shared shapes, routes, loops, arrows and escaped multiline text without touching live state', ({
    onTestFinished
  }) => {
    // Both the live and detached placement passes must finish to exercise text export.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    onTestFinished(() => {
      clock.mockRestore()
    })
    const { renderer, commands, canvases } = mounted(true),
      snapshot = fixture()
    renderer.render(snapshot)
    const before = [...commands],
      dimensions = { ...canvases[0] },
      pick = renderer.pick({ x: 70, y: 100 }),
      report = renderer.getLabelPlacements()
    expect(report).not.toBeNull()
    const image = renderer.exportSvg({
      scope: 'graph',
      padding: 12,
      layers: 'none'
    })
    expect(image.type).toBe('image/svg+xml')
    expect(image.svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(image.svg).toContain('<clipPath')
    expect(image.svg).toContain(' Q')
    expect(image.svg).toContain(' A')
    expect(image.svg).toContain('<polygon')
    expect(image.svg).toContain('&lt;script&gt;&amp;&quot;')
    expect(image.svg).not.toContain('<script>')
    expect(image.svg).toMatch(/<text [^>]*xml:space="preserve"/)
    expect(image.svg).toMatch(/<text [^>]*stroke="#eee"/)
    expect(image.svg.match(/<tspan /g)).toHaveLength(2)
    expect(image.fontFamilies).toEqual([snapshot.theme.label.fontFamily])
    expect(
      decodeURIComponent(image.dataUrl.split(',').slice(1).join(','))
    ).toBe(image.svg)
    expect(commands).toEqual(before)
    expect(canvases[0]).toEqual(dimensions)
    expect(renderer.pick({ x: 70, y: 100 })).toEqual(pick)
    expect(renderer.getLabelPlacements()).toBe(report)
    expect(snapshot.viewport.center).toEqual({ x: 0, y: 0 })
  })
  it('uses an explicit detached scale with the same graph at different live zooms', () => {
    const { renderer } = mounted()
    const base = fixture()
    const snapshot = {
      ...base,
      nodes: [base.nodes[0], { ...base.nodes[1], position: { x: 9920, y: 0 } }],
      edges: [],
      labels: [
        {
          ...base.labels[0],
          position: { x: -80, y: 40 },
          layoutCenter: { x: -80, y: 40 },
          text: 'Detached label'
        }
      ]
    }
    const renderAt = (
      zoom: number,
      center: { x: number; y: number },
      reduced: boolean
    ) =>
      renderer.render({
        ...snapshot,
        viewport: createViewport({
          width: 300,
          height: 200,
          zoom,
          center,
          minZoom: 0.5
        }),
        displayDetail: {
          mode: 'auto',
          nodeLabels: reduced ? 'important' : 'all',
          edgeLabels: reduced ? 'important' : 'all',
          arrows: false
        }
      })
    renderAt(0.5, { x: 0, y: 0 }, true)
    const legacy = exportGraphSvg(renderer, {
      scope: 'graph',
      maxDimension: 6000
    })
    expect(legacy.scale).toBe(0.5)
    const options = { scope: 'graph', scale: 0.3 } as const
    const first = exportGraphSvg(renderer, options)
    expect(first.scale).toBe(0.3)
    expect(first.width).toBeLessThan(4096)
    expect(first.svg).toContain('Detached label')

    renderAt(1, { x: 400, y: 50 }, false)
    expect(() =>
      exportGraphSvg(renderer, { scope: 'graph', maxDimension: 6000 })
    ).toThrow('dimension/pixel allocation limits')
    const viewport = renderer.exportSvg({ padding: 5 })
    expect(viewport).toMatchObject({ scale: 1, width: 310, height: 210 })
    const before = {
      pick: renderer.pick({ x: 1, y: 1 }),
      labelPlacements: renderer.getLabelPlacements()
    }
    expect(exportGraphSvg(renderer, options)).toEqual(first)
    expect(renderer.pick({ x: 1, y: 1 })).toEqual(before.pick)
    expect(renderer.getLabelPlacements()).toBe(before.labelPlacements)
    expect(renderer.exportSvg({ padding: 5 })).toEqual(viewport)

    expect(
      renderer.exportSvg({ scope: 'selection', nodeIds: ['a'], scale: 0.12 })
    ).toMatchObject({ scope: 'selection', scale: 0.12 })
    expect(() => renderer.exportSvg({ scale: 0.3 })).toThrow(
      'graph or selection'
    )
    for (const scale of [0, -1, Infinity, NaN])
      expect(() => renderer.exportSvg({ scope: 'graph', scale })).toThrow(
        'finite and positive'
      )
    expect(() =>
      exportGraphSvg(renderer, { ...options, maxDimension: 2000 })
    ).toThrow('dimension/pixel allocation limits')
    expect(() =>
      exportGraphSvg(renderer, { ...options, maxPixels: 1000 })
    ).toThrow('dimension/pixel allocation limits')
  })
  it('supports safe vector hooks, explicit omissions, strict errors and bounded raster fallback', () => {
    const { renderer, canvases } = mounted(),
      snapshot = fixture()
    const raw = {
      bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
      draw: vi.fn(),
      hitTest: () => true
    }
    renderer.setVisuals({
      node: (node) =>
        node.id === 'a'
          ? createCanvasRingVisual({ radius: 18, innerRadius: 8 })
          : raw
    })
    renderer.render(snapshot)
    const omitted = renderer.exportSvg({ scope: 'graph' })
    expect(omitted.svg).toContain('fill-rule="evenodd"')
    expect(omitted.omittedVisuals).toEqual([
      { ownerType: 'node', ownerId: 'b' }
    ])
    expect(omitted.containsRasterImages).toBe(false)
    expect(() => renderer.exportSvg({ unsupportedVisuals: 'error' })).toThrow(
      'no declarative hook'
    )
    const raster = renderer.exportSvg({
      scope: 'selection',
      nodeIds: ['b'],
      edgeIds: [],
      unsupportedVisuals: 'raster'
    })
    expect(raster.rasterVisualIds).toEqual([
      { ownerType: 'node', ownerId: 'b' }
    ])
    expect(raster.containsRasterImages).toBe(true)
    expect(raster.svg).toContain('<image')
    expect(canvases[0]).toMatchObject({ width: 300, height: 200 })
    expect(canvases.slice(1)).toEqual(
      canvases
        .slice(1)
        .map(() => expect.objectContaining({ width: 0, height: 0 }))
    )
    expect(() =>
      renderer.exportSvg({ unsupportedVisuals: 'raster', maxRasterPixels: 10 })
    ).toThrow('raster allocation')
  })
  it('shows every detail of the whole graph when the live view shows few', () => {
    const { renderer } = mounted()
    const base = fixture()
    const names = Array.from({ length: 40 }, (_, index) => `Service ${index}`)
    renderer.render({
      ...base,
      nodes: names.map((name, index) => ({
        ...base.nodes[0],
        id: name,
        key: name,
        position: { x: (index % 8) * 200, y: Math.floor(index / 8) * 200 }
      })),
      edges: [],
      labels: names.map((name, index) => ({
        ...base.labels[0],
        position: { x: (index % 8) * 200, y: Math.floor(index / 8) * 200 },
        id: `label ${name}`,
        ownerId: name,
        ownerKey: name,
        text: name
      })),
      viewport: createViewport({
        width: 300,
        height: 200,
        zoom: 0.5,
        minZoom: 0.1
      }),
      displayDetail: {
        mode: 'auto',
        nodeLabels: 'important',
        edgeLabels: 'important',
        arrows: true
      }
    })
    const shown = (options: GraphSvgExportOptions) =>
      names.filter((name) =>
        renderer.exportSvg(options).svg.includes(`>${name}<`)
      ).length
    expect(shown({ scope: 'graph' })).toBe(40)
    expect(shown({ scope: 'selection', nodeIds: names.slice(0, 3) })).toBe(3)
    // The visible part looks like the screen.
    expect(shown({ scope: 'viewport' })).toBe(0)
    // Too much for the limits: rather fewer details than no file.
    expect(shown({ scope: 'graph', maxElements: 60 })).toBe(0)
    expect(() =>
      renderer.exportSvg({ scope: 'graph', maxElements: 5 })
    ).toThrow('element')
  })
  it('fits a large graph into the limits, whatever the camera shows', () => {
    const { renderer } = mounted()
    const base = fixture()
    const render = (zoom: number, far: number) =>
      renderer.render({
        ...base,
        nodes: [
          base.nodes[0],
          { ...base.nodes[1], position: { x: far, y: 0 } }
        ],
        edges: [],
        viewport: createViewport({
          width: 300,
          height: 200,
          zoom,
          minZoom: 0.1
        })
      })
    const options = { scope: 'graph', scale: 'fit' } as const
    render(0.2, 1000)
    const small = renderer.exportSvg(options)
    expect(small.scale).toBe(1)
    render(2, 1000)
    expect(renderer.exportSvg(options)).toEqual(small)
    render(1, 20_000)
    const large = renderer.exportSvg(options)
    expect(large.width).toBeLessThanOrEqual(4096)
    expect(large.width).toBeGreaterThan(3900)
    expect(() => renderer.exportSvg({ scale: 'fit' })).toThrow(
      'graph or selection'
    )
  })
  it.each([
    ['sharp in print', undefined, 66],
    ['less sharp when it would not fit', 2000, 44],
    ['at the screen size as a last resort', 500, 22]
  ])('makes a picture of a custom visual %s', (_, maxRasterPixels, size) => {
    const { renderer, canvases } = mounted()
    renderer.setVisuals({
      node: ({ id }) =>
        id === 'a'
          ? {
              bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
              draw: vi.fn(),
              hitTest: () => true
            }
          : null
    })
    renderer.render(fixture())
    const encoded: number[] = []
    const before = canvases.length
    const originalPush = canvases.push.bind(canvases)
    canvases.push = (...added) => {
      for (const canvas of added)
        Object.assign(canvas, {
          toDataURL: () => {
            encoded.push(canvas.width, canvas.height)
            return png
          }
        })
      return originalPush(...added)
    }
    const { svg } = renderer.exportSvg({
      scope: 'selection',
      nodeIds: ['a'],
      unsupportedVisuals: 'raster',
      ...(maxRasterPixels && { maxRasterPixels })
    })
    expect(canvases.length).toBeGreaterThan(before)
    expect(encoded).toEqual([size, size])
    // Its place in the drawing does not depend on its pixels.
    expect(svg).toMatch(
      /<use [^>]*width="22" height="22"|width="22" height="22"/
    )
  })
  it('does not draw a picture again that cannot get smaller', () => {
    const { renderer } = mounted()
    const draw = vi.fn()
    renderer.setVisuals({
      node: ({ id }) =>
        id === 'a'
          ? {
              bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
              draw,
              hitTest: () => true
            }
          : null
    })
    renderer.render(fixture())
    const options = {
      scope: 'selection',
      nodeIds: ['a'],
      unsupportedVisuals: 'raster'
    } as const
    const { svg } = renderer.exportSvg(options)
    draw.mockClear()
    expect(() =>
      renderer.exportSvg({ ...options, maxBytes: svg.length - 20 })
    ).toThrow('byte limits')
    // Three, two and one pixels per unit.
    expect(draw).toHaveBeenCalledTimes(3)
  })
  it('embeds one 256px raster for 1,000 placements and budgets distinct payloads', () => {
    const { renderer } = mounted()
    const base = fixture()
    const pngHeader = Uint8Array.from(atob(png.split(',')[1]), (char) =>
      char.charCodeAt(0)
    )
    // This serializer test does not decode image pixels. Browser consumers use
    // separately encoded PNGs to verify reopening and visible colors.
    pngHeader.set([0, 0, 1, 0, 0, 0, 1, 0], 16)
    const raster = () =>
      'data:image/png;base64,' + btoa(String.fromCharCode(...pngHeader))
    const first = raster()
    pngHeader[pngHeader.length - 1] ^= 1
    const second = raster()
    const nodes = Array.from({ length: 1000 }, (_, index) => ({
      ...base.nodes[0],
      id: String(index),
      key: String(index),
      position: { x: (index % 40) * 20, y: Math.floor(index / 40) * 20 }
    }))
    let mixed = false
    renderer.setVisuals({
      node: ({ id }) => ({
        bounds: () => ({ minX: -8, minY: -8, maxX: 8, maxY: 8 }),
        draw: () => {},
        hitTest: () => false,
        svg: () => [
          {
            type: 'image',
            x: -8,
            y: -8,
            width: 16,
            height: 16,
            href: mixed && id === '999' ? second : first
          }
        ]
      })
    })
    renderer.render({ ...base, nodes, edges: [], labels: [] })
    const image = exportGraphSvg(renderer, { scope: 'graph' })
    expect(image.containsRasterImages).toBe(true)
    expect(image.rasterVisualIds).toHaveLength(1000)
    expect(image.svg.match(/<image /g)).toHaveLength(1)
    expect(
      image.svg.match(/<use [^>]*href="#graphora-raster-0"/g)
    ).toHaveLength(1000)
    expect(exportGraphSvg(renderer, { scope: 'graph' }).svg).toBe(image.svg)

    mixed = true
    expect(() =>
      exportGraphSvg(renderer, { scope: 'graph', maxRasterPixels: 131071 })
    ).toThrow('raster pixel budget')
    const mixedImage = exportGraphSvg(renderer, {
      scope: 'graph',
      maxRasterPixels: 131072
    })
    expect(mixedImage.svg.match(/<image /g)).toHaveLength(2)
    expect(
      mixedImage.svg.match(/<use [^>]*href="#graphora-raster-0"/g)
    ).toHaveLength(999)
    expect(
      mixedImage.svg.match(/<use [^>]*href="#graphora-raster-1"/g)
    ).toHaveLength(1)
    expect(mixedImage.rasterVisualIds).toEqual(image.rasterVisualIds)
  })
  it('keeps layer lifecycle stable and reports unavailable vector layers', () => {
    const { renderer } = mounted(),
      mount = vi.fn(),
      svg = vi.fn(() => [
        { type: 'rect' as const, x: 0, y: 0, width: 5, height: 5, fill: '#f00' }
      ])
    renderer.addLayer({
      id: 'vector',
      type: 'canvas',
      mount,
      svg,
      draw: () => {}
    })
    renderer.addLayer({ id: 'canvas-only', type: 'canvas', draw: () => {} })
    renderer.render(fixture())
    const image = renderer.exportSvg({ scope: 'graph' })
    expect(image.includedLayerIds).toEqual(['vector'])
    expect(image.omittedLayerIds).toEqual(['canvas-only'])
    expect(image.unboundedLayerIds).toEqual(['vector'])
    expect(mount).toHaveBeenCalledTimes(1)
    expect(svg).toHaveBeenCalledTimes(1)
    expect(() => renderer.exportSvg({ layers: ['missing'] })).toThrow(
      'unavailable'
    )
    renderer.exportSvg({ layers: 'none' })
    expect(svg).toHaveBeenCalledTimes(1)
  })
  it('guards hook reentrancy and rejects unbounded outputs and empty selections', () => {
    const { renderer } = mounted()
    renderer.render(fixture())
    expect(() => renderer.exportSvg({ scope: 'selection' })).toThrow(
      'empty visible selection'
    )
    expect(() => renderer.exportSvg({ maxElements: 1 })).toThrow('limits')
    expect(() => renderer.exportSvg({ maxBytes: 100 })).toThrow('limits')
    expect(() => renderer.exportSvg({ maxBytes: 1000000000 })).toThrow(
      'hard limits'
    )
    renderer.setVisuals({
      node: () => ({
        bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
        draw: () => {},
        hitTest: () => true,
        svg() {
          renderer.invalidateVisuals()
          return []
        }
      })
    })
    expect(() => renderer.exportSvg()).toThrow('must not configure')
    expect(() => exportGraphSvg({} as never)).toThrow('not supported')
  })
})

it.each([
  'oklch(0.7 0.2 150)',
  'hsl(120deg 100% 40%)',
  'lab(60% 40 20 / 50%)',
  'color(display-p3 0 1 0)',
  'color-mix(in srgb, #f00 40%, blue)'
])('exports the color %s that Canvas draws', (fill) => {
  const { renderer } = mounted()
  const snapshot = fixture()
  renderer.render({
    ...snapshot,
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      style: { ...node.style, fill }
    }))
  })
  expect(renderer.exportSvg().svg).toContain(`fill="${fill}"`)
  renderer.destroy()
})

it('exports labels with characters that XML cannot carry', () => {
  const { renderer } = mounted()
  const snapshot = fixture()
  renderer.render({
    ...snapshot,
    labels: [{ ...snapshot.labels[0]!, text: 'a\u0008b \ud83d c \u{1F600}' }]
  })
  expect(renderer.exportSvg().svg).toContain('a\uFFFDb \uFFFD c \u{1F600}')
  renderer.destroy()
})

it('exports nodes with an opacity above one like Canvas draws them', () => {
  const { renderer } = mounted()
  const snapshot = fixture()
  renderer.render({
    ...snapshot,
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      style: { ...node.style, opacity: 1.5 }
    }))
  })
  expect(renderer.exportSvg().svg).toContain('opacity="1"')
  renderer.destroy()
})

it('keeps the clips of differently sized exports apart on one page', () => {
  const { renderer } = mounted()
  renderer.render(fixture())
  const ids = [
    renderer.exportSvg(),
    renderer.exportSvg({ scope: 'selection', nodeIds: ['a'] })
  ].map(({ svg }) => {
    const id = /<clipPath id="([^"]+)"/.exec(svg)![1]!
    expect(svg).toContain(`clip-path="url(#${id})"`)
    return id
  })
  expect(ids[0]).not.toBe(ids[1])
  renderer.destroy()
})

it.each([undefined, 'ltr'] as const)(
  'orders mixed-direction labels like Canvas with direction %s',
  (direction) => {
    const { renderer } = mounted()
    const snapshot = fixture()
    const label = snapshot.labels[0]!
    renderer.render({
      ...snapshot,
      labels: [
        {
          ...label,
          text: 'שלום (abc) 12!',
          style: { ...label.style, ...(direction ? { direction } : {}) }
        }
      ]
    })
    const { svg } = renderer.exportSvg()
    // Viewers disagree about `plaintext`, so the file names the direction.
    expect(svg).toContain(` direction="${direction ?? 'rtl'}"`)
    expect(svg).not.toContain('unicode-bidi')
    renderer.destroy()
  }
)
