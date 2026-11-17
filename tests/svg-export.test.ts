import { describe, expect, it, vi } from 'vitest'
import { createGroupBackgroundLayer } from '@graphora/engine'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  createCanvasRingVisual,
  exportGraphSvg,
  type RenderSnapshot
} from '@graphora/renderer'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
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
function mounted(placement = false) {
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
              fontBoundingBoxDescent: 3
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
    labels: placement ? { mode: 'placement' } : undefined
  })
  renderer.mount(container as unknown as HTMLElement)
  renderer.resize({ width: 300, height: 200 })
  return { renderer, commands, canvases }
}
describe('standalone vector export', () => {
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
  })
  it('exports shared shapes, routes, loops, arrows and escaped multiline text without touching live state', () => {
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
  it('supports safe vector hooks, explicit omissions, strict errors and bounded raster fallback', () => {
    const { renderer } = mounted(),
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
    expect(() =>
      renderer.exportSvg({ unsupportedVisuals: 'raster', maxRasterPixels: 10 })
    ).toThrow('raster allocation')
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
