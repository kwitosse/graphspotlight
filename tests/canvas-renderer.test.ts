import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  resolveImageExportOptions,
  selectImageExportSnapshot
} from '../packages/renderer/src/image-export.js'

import {
  CanvasGraphRenderer,
  SlimCanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  freezeRenderSnapshot,
  exportGraphImage,
  resolveEdgeGeometries,
  resolveVisibleLabelIds,
  resolveRenderLabelLayouts,
  resolveDisplayDetail,
  resolveGraphItemAnchor,
  type GraphItemAnchor,
  type GraphItemAnchorResult,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type CanvasCommand =
  | { type: 'arc'; x: number; y: number; radius: number }
  | { type: 'beginPath' }
  | { type: 'clearRect'; width: number; height: number }
  | { type: 'closePath' }
  | { type: 'fill' }
  | { type: 'fillRect'; width: number; height: number }
  | { type: 'fillText'; text: string; x: number; y: number }
  | { type: 'lineTo'; x: number; y: number }
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'quadraticCurveTo'; x: number; y: number }
  | { type: 'restore' }
  | { type: 'save' }
  | { type: 'setTransform'; a: number; d: number }
  | { type: 'stroke' }
  | { type: 'setLineDash'; values: readonly number[] }
  | { type: 'transform'; values: number[] }

class FakeCanvasContext {
  rect(): void {}
  clip(): void {}
  readonly commands: CanvasCommand[] = []
  fillStyle = ''
  font = ''
  globalAlpha = 1
  lineCap = 'butt'
  lineJoin = 'miter'
  lineWidth = 1
  strokeStyle = ''
  textAlign = 'start'
  textBaseline = 'alphabetic'
  lineDashOffset = 0

  setLineDash(values: number[]): void {
    this.commands.push({ type: 'setLineDash', values: [...values] })
  }

  save(): void {
    this.commands.push({ type: 'save' })
  }

  restore(): void {
    this.commands.push({ type: 'restore' })
  }

  setTransform(a: number, _b: number, _c: number, d: number): void {
    this.commands.push({ type: 'setTransform', a, d })
  }

  transform(...values: number[]): void {
    this.commands.push({ type: 'transform', values })
  }

  clearRect(_x: number, _y: number, width: number, height: number): void {
    this.commands.push({ type: 'clearRect', width, height })
  }

  fillRect(_x: number, _y: number, width: number, height: number): void {
    this.commands.push({ type: 'fillRect', width, height })
  }

  beginPath(): void {
    this.commands.push({ type: 'beginPath' })
  }

  moveTo(x: number, y: number): void {
    this.commands.push({ type: 'moveTo', x, y })
  }

  lineTo(x: number, y: number): void {
    this.commands.push({ type: 'lineTo', x, y })
  }

  quadraticCurveTo(_cpX: number, _cpY: number, x: number, y: number): void {
    this.commands.push({ type: 'quadraticCurveTo', x, y })
  }

  stroke(): void {
    this.commands.push({ type: 'stroke' })
  }

  arc(
    x: number,
    y: number,
    radius: number,
    _startAngle?: number,
    _endAngle?: number,
    _counterclockwise?: boolean
  ): void {
    void _startAngle
    void _endAngle
    void _counterclockwise
    this.commands.push({ type: 'arc', x, y, radius })
  }

  fill(): void {
    this.commands.push({ type: 'fill' })
  }

  closePath(): void {
    this.commands.push({ type: 'closePath' })
  }

  fillText(text: string, x: number, y: number): void {
    this.commands.push({ type: 'fillText', text, x, y })
  }

  strokeText(_text: string, _x: number, _y: number): void {
    void _text
    void _x
    void _y
  }

  measureText(text: string): TextMetrics {
    return { width: Array.from(text).length * 10 } as TextMetrics
  }
}

class FakeCanvas {
  readonly style: Record<string, string> = {}
  parentNode: FakeContainer | null = null
  width = 0
  height = 0
  readonly attributes = new Map<string, string>()
  readonly dataUrlRequests: Array<{
    readonly type: string
    readonly quality?: number
  }> = []

  constructor(private readonly context: FakeCanvasContext | null) {}

  getContext(type: string): FakeCanvasContext | null {
    return type === '2d' ? this.context : null
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value)
  }

  toDataURL(type = 'image/png', quality?: number): string {
    this.dataUrlRequests.push({ type, quality })

    return `data:${type};base64,ZmFrZQ==`
  }
}

class FakeDocument {
  private created = false
  constructor(private readonly canvas: FakeCanvas) {}

  createElement(tagName: string): FakeCanvas {
    if (tagName !== 'canvas') {
      throw new Error(`Unexpected element: ${tagName}`)
    }

    if (this.created) return new FakeCanvas(new FakeCanvasContext())
    this.created = true
    return this.canvas
  }
}

class FakeContainer {
  readonly children: FakeCanvas[] = []
  readonly ownerDocument: FakeDocument

  constructor(canvas: FakeCanvas) {
    this.ownerDocument = new FakeDocument(canvas)
  }

  appendChild(canvas: FakeCanvas): FakeCanvas {
    canvas.parentNode = this
    this.children.push(canvas)

    return canvas
  }

  removeChild(canvas: FakeCanvas): FakeCanvas {
    this.children.splice(this.children.indexOf(canvas), 1)
    canvas.parentNode = null

    return canvas
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SlimCanvasGraphRenderer', () => {
  it('draws and picks like the full renderer and reports missing export', () => {
    const [full, slim] = [CanvasGraphRenderer, SlimCanvasGraphRenderer].map(
      (Renderer) => {
        const context = new FakeCanvasContext()
        const renderer = new Renderer({ pixelRatio: () => 1 })
        renderer.mount(
          new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
        )
        renderer.resize({ width: 200, height: 100 })
        renderer.render(createSnapshot())
        return {
          renderer,
          commands: context.commands,
          pick: renderer.pick({ x: 100, y: 50 })
        }
      }
    )
    expect(full!.commands.length).toBeGreaterThan(0)
    expect(slim!.commands).toEqual(full!.commands)
    expect(slim!.pick).toEqual(full!.pick)
    expect(slim!.renderer).not.toBeInstanceOf(CanvasGraphRenderer)
    expect(() => exportGraphImage(slim!.renderer)).toThrow()
  })
})

describe('CanvasGraphRenderer', () => {
  it('fits fixed CSS label offsets at the target zoom without publishing a frame', async () => {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer({ labels: { haloWidth: 0 } })
    const schedule = vi.fn(() => 1)
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'left', position: { x: -50, y: 0 } },
          { id: 'right', position: { x: 50, y: 0 } }
        ]
      },
      renderer,
      viewport: createViewport({ width: 300, height: 220 }),
      theme: { node: { radius: 1, strokeWidth: 0 } },
      resizeObserverFactory: null,
      renderScheduler: { schedule, cancel: vi.fn() }
    })
    engine.setAdditionalLabels([
      {
        id: 'left-label',
        ownerType: 'node',
        ownerId: 'left',
        text: 'L',
        screenOffset: { x: -23.5, y: 0 }
      },
      {
        id: 'right-label',
        ownerType: 'node',
        ownerId: 'right',
        text: 'R',
        screenOffset: { x: 23.5, y: 0 }
      }
    ])
    const container = Object.assign(
      new FakeContainer(new FakeCanvas(context)),
      {
        clientWidth: 300,
        clientHeight: 220
      }
    ) as unknown as HTMLElement
    engine.mount(container)
    const lifecycle = vi.fn()
    const source = vi.fn()
    engine.onAnyLifecycle(lifecycle)
    engine.onAny(source)
    const targets = [0.5, 1.8].map((zoom) => {
      engine.setViewport({ zoom, center: { x: zoom * 200, y: -30 } })
      engine.render()
      lifecycle.mockClear()
      source.mockClear()
      schedule.mockClear()
      const camera = engine.getViewport()
      const paintCount = context.commands.length
      const target = engine.getFitViewport({ padding: 20 })
      expect(engine.getViewport()).toBe(camera)
      expect(context.commands).toHaveLength(paintCount)
      expect(lifecycle).not.toHaveBeenCalled()
      expect(source).not.toHaveBeenCalled()
      expect(schedule).not.toHaveBeenCalled()
      return target
    })
    expect(targets[0]).toEqual(targets[1])
    const target = targets[0]!
    expect(target.zoom).toBeCloseTo(2, 5)
    await engine.animateViewport(target, { reducedMotion: true }).finished
    engine.render()
    for (const x of [26.5, 273.5]) {
      let hit = null
      for (let y = 20; y < 200 && !hit; y++) hit = renderer.pickLabel({ x, y })
      expect(hit).not.toBeNull()
      const box = hit!.label.bounds
      expect(box.left).toBeGreaterThanOrEqual(20 - 1e-4)
      expect(box.right).toBeLessThanOrEqual(280 + 1e-4)
      expect(box.top).toBeGreaterThanOrEqual(20 - 1e-4)
      expect(box.bottom).toBeLessThanOrEqual(200 + 1e-4)
    }
    engine.destroy()
  })

  it.each([1024, 10000])(
    'finds narrow native fit windows below maxZoom %s',
    (maxZoom) => {
      const minimumFit = 2.3333333283
      const maximumFit = minimumFit + 1e-8
      const distance = 238 / maximumFit - 2
      const inwardOffset = (240 + distance * minimumFit) / 2 - 6.5
      const renderer = new CanvasGraphRenderer({ labels: { haloWidth: 0 } })
      const engine = createGraphEngine({
        renderer,
        viewport: createViewport({
          width: 300,
          height: 220,
          minZoom: 0.1,
          maxZoom
        }),
        theme: { node: { radius: 1, strokeWidth: 0, maxSize: 0 } },
        resizeObserverFactory: null,
        graph: {
          nodes: [
            { id: 'l', position: { x: -distance / 2, y: 0 } },
            { id: 'r', position: { x: distance / 2, y: 0 } }
          ]
        },
        additionalLabels: ['l', 'r'].map((id, index) => ({
          id: 'label-' + id,
          ownerType: 'node' as const,
          ownerId: id,
          text: 'M',
          screenOffset: { x: index ? -inwardOffset : inwardOffset, y: 0 }
        }))
      })
      engine.mount(
        Object.assign(
          new FakeContainer(new FakeCanvas(new FakeCanvasContext())),
          {
            clientWidth: 300,
            clientHeight: 220
          }
        ) as unknown as HTMLElement
      )
      const targets = [0.5, 4.1].map((zoom) => {
        const camera = engine.setViewport({ zoom })
        const fitted = engine.getFitViewport({
          padding: 30,
          belowMinZoom: 'clamp'
        })
        expect(engine.getViewport()).toBe(camera)
        return fitted
      })
      expect(targets[0]).toEqual(targets[1])
      expect(targets[0].zoom).toBeGreaterThan(minimumFit)
      expect(targets[0].zoom).toBeLessThanOrEqual(maximumFit + 1e-12)
      engine.destroy()
    }
  )

  it('fits painted bounds inside asymmetric camera constraints and padding', () => {
    const renderer = new CanvasGraphRenderer({
      labels: { haloWidth: 0, pickable: true }
    })
    const engine = createGraphEngine({
      renderer,
      viewport: createViewport({
        width: 300,
        height: 220,
        minZoom: 0.1,
        maxZoom: 8
      }),
      viewportConstraints: {
        panExtent: { minX: -60, maxX: 100, minY: -100, maxY: 100 }
      },
      theme: { node: { radius: 1, strokeWidth: 0 } },
      resizeObserverFactory: null,
      graph: {
        nodes: [
          { id: 'l', position: { x: -50, y: 0 } },
          { id: 'r', position: { x: 50, y: 0 } }
        ]
      }
    })
    engine.mount(
      Object.assign(
        new FakeContainer(new FakeCanvas(new FakeCanvasContext())),
        {
          clientWidth: 300,
          clientHeight: 220
        }
      ) as unknown as HTMLElement
    )
    const target = engine.getFitViewport({ padding: 30 })
    expect(target.zoom).toBeGreaterThanOrEqual(1.5)
    expect(target.zoom).toBeLessThan(2)
    const left = target.width / 2 + (-51 - target.center.x) * target.zoom - 1
    const right = target.width / 2 + (51 - target.center.x) * target.zoom + 1
    expect(left).toBeGreaterThanOrEqual(30 - 1e-8)
    expect(right).toBeLessThanOrEqual(270 + 1e-8)
    engine.destroy()
  })

  it('animates a fit that extends the zoom floor and preserves ordinary targets', async () => {
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      renderer,
      viewport: createViewport({
        width: 300,
        height: 220,
        minZoom: 0.5,
        maxZoom: 8
      }),
      theme: { node: { radius: 1, strokeWidth: 0 } },
      resizeObserverFactory: null,
      graph: {
        nodes: [
          { id: 'l', position: { x: -1000, y: 0 } },
          { id: 'r', position: { x: 1000, y: 0 } }
        ]
      }
    })
    engine.mount(
      Object.assign(
        new FakeContainer(new FakeCanvas(new FakeCanvasContext())),
        {
          clientWidth: 300,
          clientHeight: 220
        }
      ) as unknown as HTMLElement
    )
    const target = engine.getFitViewport({ padding: 30 })
    expect(target.zoom).toBeLessThan(0.2)
    const settings = { reducedMotion: true }
    await engine.animateViewport(
      { center: target.center, zoom: target.zoom },
      settings
    ).finished
    expect(engine.getViewport().zoom).toBe(0.5)
    expect(await engine.animateViewport(target, settings).finished).toEqual({
      status: 'completed'
    })
    expect(engine.getViewport()).toEqual(target)
    engine.setViewport({ minZoom: 0.5 })
    await engine.animateViewport(
      { ...target },
      { ...settings, useTargetZoomLimits: true }
    ).finished
    expect(engine.getViewport()).toEqual(target)
    engine.destroy()
  })

  it('anchors visible paint in CSS pixels and drops anchors for a stale camera', () => {
    const base = createSnapshot()
    const viewport = createViewport({ width: 300, height: 200, zoom: 2 })
    for (const ratio of [1, 2]) {
      const renderer = new CanvasGraphRenderer({ pixelRatio: () => ratio })
      const canvas = new FakeCanvas(new FakeCanvasContext())
      renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
      renderer.resize(viewport)
      const node = base.nodes[0]
      const target = { type: 'node' as const, id: node.id }
      expect(renderer.getItemAnchor(target)).toBeUndefined()
      renderer.render({
        ...base,
        viewport,
        nodes: [
          {
            ...node,
            position: { x: 0, y: 0 },
            size: { width: 70, height: 40 },
            boundary: 'rectangle',
            style: { ...node.style, strokeWidth: 4 }
          }
        ],
        edges: [],
        labels: []
      })
      expect(canvas.width).toBe(300 * ratio)
      const anchor = renderer.getItemAnchor(target, viewport)
      expect(anchor?.type).toBe('node')
      if (anchor?.type !== 'node') throw new Error('Missing node anchor')
      expect(anchor.bounds).toEqual({
        left: 78,
        right: 222,
        top: 58,
        bottom: 142
      })
      expect(
        renderer.getItemAnchor(target, { ...viewport, zoom: 1 })
      ).toBeUndefined()
      expect(resolveGraphItemAnchor(renderer, target, viewport)).toEqual({
        status: 'visible',
        anchor
      })
      expect(
        resolveGraphItemAnchor(renderer, target, { ...viewport, zoom: 1 })
      ).toEqual({ status: 'unknown' })
      renderer.unmount()
      expect(renderer.getItemAnchor(target)).toBeUndefined()
    }
  })

  it('keeps a legacy subclass override unless the subclass supplies its own evidence', () => {
    const anchor: GraphItemAnchor = {
      type: 'node',
      bounds: { left: 168, top: 98, right: 232, bottom: 132 }
    }
    const viewport = createViewport({ width: 400, height: 240 })
    const base = createSnapshot()
    const node = { ...base.nodes[0], position: { x: -20, y: -5 } }
    const frame = { ...base, viewport, nodes: [node], edges: [], labels: [] }
    const item = { id: node.id, type: 'node' as const }
    class ExtendedCanvas extends CanvasGraphRenderer {
      override getItemAnchor = vi.fn(() => anchor)
    }
    class InheritedCanvas extends ExtendedCanvas {}
    class ExplicitCanvas extends ExtendedCanvas {
      override getItemAnchorResult(): GraphItemAnchorResult {
        return { status: 'hidden' }
      }
    }

    for (const renderer of [new InheritedCanvas(), new ExplicitCanvas()]) {
      renderer.mount(
        new FakeContainer(
          new FakeCanvas(new FakeCanvasContext())
        ) as unknown as HTMLElement
      )
      renderer.resize(viewport)
      renderer.render(frame)
      if (renderer instanceof ExplicitCanvas) {
        expect(resolveGraphItemAnchor(renderer, item, viewport, frame)).toEqual(
          {
            status: 'hidden'
          }
        )
        expect(renderer.getItemAnchor).not.toHaveBeenCalled()
      } else {
        expect(renderer.getItemAnchorResult(item, frame)).toEqual({
          status: 'unknown'
        })
        expect(resolveGraphItemAnchor(renderer, item, viewport, frame)).toEqual(
          {
            status: 'visible',
            anchor
          }
        )
        expect(renderer.getItemAnchor).toHaveBeenCalledTimes(1)
        expect(renderer.getItemAnchor).toHaveBeenCalledWith(item, viewport)
      }
      renderer.unmount()
    }
  })

  it('clips actual native node paint rather than the corners of its bounding box', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    const viewport = createViewport({ width: 400, height: 240 })
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.resize(viewport)
    const anchorFor = (
      x: number,
      y: number,
      shape: 'circle' | 'diamond' | 'rounded-rect',
      strokeWidth = 2,
      fill = '#d00',
      radius = 20
    ) => {
      const node = base.nodes[0]
      renderer.render({
        ...base,
        viewport,
        edges: [],
        labels: [],
        nodes: [
          {
            ...node,
            radius,
            size: { width: radius * 2, height: radius * 2 },
            position: { x: x - 200, y: y - 120 },
            style: { ...node.style, fill, shape, stroke: '#d00', strokeWidth }
          }
        ]
      })
      return renderer.getItemAnchor({ type: 'node', id: node.id }, viewport)
    }
    expect(anchorFor(-16, -16, 'circle')).toBeUndefined()
    expect(anchorFor(-16, -16, 'circle', 4)).toBeUndefined()
    const circle = anchorFor(-14, -14, 'circle', 2, 'transparent')
    expect(circle).toMatchObject({ type: 'node', bounds: { left: 0, top: 0 } })
    if (circle?.type !== 'node') throw new Error('Missing circular stroke')
    expect(circle.bounds.right).toBeCloseTo(Math.sqrt(21 ** 2 - 14 ** 2) - 14)
    expect(circle.bounds.bottom).toBeCloseTo(circle.bounds.right)
    expect(anchorFor(200, 120, 'circle', 2, 'transparent', 300)).toBeUndefined()
    expect(anchorFor(-19.5, -19.5, 'rounded-rect')).toBeUndefined()
    expect(anchorFor(-19, -19, 'rounded-rect')).toBeDefined()
    expect(anchorFor(-16, -16, 'diamond')).toBeUndefined()
    const miter = anchorFor(-23, 60, 'diamond', 6, 'transparent')
    if (miter?.type !== 'node') throw new Error('Missing diamond miter')
    const tip = 20 + 3 * Math.SQRT2 - 23
    expect(miter.bounds.right).toBeCloseTo(tip)
    expect(miter.bounds.top).toBeCloseTo(60 - tip)
    expect(miter.bounds.bottom).toBeCloseTo(60 + tip)
    renderer.unmount()
  })

  it('distinguishes confirmed hidden paint, unknown visibility and a visible ring', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    const viewport = createViewport({ width: 400, height: 240 })
    const ring = {
      ...base.nodes[0],
      radius: 300,
      size: { width: 600, height: 600 },
      style: {
        ...base.nodes[0].style,
        shape: 'circle' as const,
        fill: 'transparent',
        stroke: '#d00',
        strokeWidth: 2
      }
    }
    const frame = { ...base, viewport, edges: [], labels: [], nodes: [ring] }
    const item = { id: ring.id, type: 'node' as const }
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.resize(viewport)
    expect(renderer.getItemAnchorResult(item)).toEqual({ status: 'unknown' })
    renderer.render(frame)
    expect(renderer.getItemAnchorResult(item, frame)).toEqual({
      status: 'hidden'
    })
    expect(renderer.getItemAnchor(item, viewport)).toBeUndefined()
    expect(renderer.getItemAnchorResult(item, { ...frame })).toEqual({
      status: 'unknown'
    })

    const labeled = {
      ...frame,
      labels: base.labels
        .filter((label) => label.ownerType === 'node')
        .map((label) => ({ ...label, layoutCenter: { x: 0, y: 0 } }))
    }
    renderer.render(labeled)
    expect(renderer.getItemAnchorResult(item, labeled)).toEqual({
      status: 'unknown'
    })

    const visible = { ...frame, nodes: [{ ...ring, radius: 229 }] }
    renderer.render(visible)
    expect(renderer.getItemAnchorResult(item, visible)).toMatchObject({
      status: 'visible',
      anchor: { type: 'node' }
    })
    renderer.resize(viewport)
    expect(renderer.getItemAnchorResult(item, visible)).toEqual({
      status: 'unknown'
    })
    renderer.unmount()
  })

  it('keeps a visible loop midpoint on the clipped viewport boundary', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    const viewport = createViewport({
      width: 400,
      height: 240,
      center: { x: 0, y: -8 }
    })
    const node = {
      ...base.nodes[0],
      radius: 20,
      size: { width: 40, height: 40 },
      position: { x: 100, y: -87 }
    }
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.resize(viewport)
    renderer.render({
      ...base,
      viewport,
      nodes: [node],
      labels: [],
      edges: [
        {
          ...base.edges[0],
          targetKey: node.key,
          targetId: node.id,
          sourcePoint: node.position,
          targetPoint: node.position
        }
      ]
    })
    const anchor = renderer.getItemAnchor({ type: 'edge', id: 'ab' }, viewport)
    if (anchor?.type !== 'edge') throw new Error('Missing clipped loop anchor')
    expect(anchor.midpoint.y).toBe(0)
    expect(anchor.midpoint.x).toBeCloseTo(300 + Math.sqrt(23 ** 2 - 7 ** 2))
    renderer.unmount()
  })

  it('anchors a clipped self-loop fallback on the actual arc rather than its label', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const base = createSnapshot()
    const context = new FakeCanvasContext()
    const node = { ...base.nodes[0], position: { x: 0, y: 20 } }
    const snapshot = {
      ...base,
      viewport: createViewport({ width: 400, height: 320 }),
      nodes: [node],
      edges: [
        {
          ...base.edges[0],
          targetId: node.id,
          targetKey: node.key,
          sourcePoint: node.position,
          targetPoint: node.position,
          route: [node.position, { x: 2, y: 20 }, node.position]
        }
      ],
      labels: []
    }
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    renderer.resize(snapshot.viewport)
    renderer.render(snapshot)
    const loop = resolveEdgeGeometries(snapshot).get('ab')
    const anchor = renderer.getItemAnchor({ type: 'edge', id: 'ab' })
    if (loop?.kind !== 'loop' || anchor?.type !== 'edge')
      throw new Error('Expected a painted loop fallback')
    expect(context.commands).toContainEqual({
      type: 'arc',
      x: loop.center.x,
      y: loop.center.y,
      radius: loop.radius
    })
    expect(anchor.source.x).toBeCloseTo(
      loop.center.x + loop.radius * Math.cos(loop.startAngle),
      8
    )
    expect(anchor.source.y).toBeCloseTo(
      loop.center.y + loop.radius * Math.sin(loop.startAngle),
      8
    )
    expect(anchor.target).toEqual(loop.target)
    expect(anchor.midpoint.x).toBeCloseTo(loop.center.x, 8)
    expect(anchor.midpoint.y).toBeCloseTo(loop.center.y - loop.radius, 8)
    expect(anchor.midpoint.y - loop.label.y).toBeCloseTo(6, 8)
    const nearTop = { ...node, position: { x: 0, y: -125 } }
    const cropped = {
      ...snapshot,
      nodes: [nearTop],
      edges: [
        {
          ...snapshot.edges[0],
          sourcePoint: nearTop.position,
          targetPoint: nearTop.position,
          route: [nearTop.position, { x: 2, y: -125 }, nearTop.position]
        }
      ]
    }
    renderer.render(cropped)
    const croppedLoop = resolveEdgeGeometries(cropped).get('ab')
    const croppedAnchor = renderer.getItemAnchor({ type: 'edge', id: 'ab' })
    if (croppedLoop?.kind !== 'loop' || croppedAnchor?.type !== 'edge')
      throw new Error('Expected the partially visible loop')
    expect(croppedLoop.center.y - croppedLoop.radius).toBeLessThan(0)
    expect(croppedAnchor.midpoint.y).toBeCloseTo(0, 8)
    expect(
      Math.hypot(
        croppedAnchor.midpoint.x - croppedLoop.center.x,
        croppedAnchor.midpoint.y - croppedLoop.center.y
      )
    ).toBeCloseTo(croppedLoop.radius, 8)
    expect(croppedAnchor.source.y).toBeGreaterThan(0)
    expect(croppedAnchor.target.y).toBeGreaterThan(0)
    renderer.unmount()
  })

  it('keeps all differently identified labels of a selected edge by owner key', () => {
    const base = createSnapshot(),
      label = base.labels.find((label) => label.ownerType === 'edge')!
    const snapshot = {
      ...base,
      edges: [
        ...base.edges,
        { ...base.edges[0], id: 'foreign', key: 'foreign' }
      ],
      labels: [
        { ...label, id: 'additional-first' },
        { ...label, id: 'different-extra-id' },
        {
          ...label,
          id: 'unselected-extra',
          ownerId: 'foreign',
          ownerKey: 'foreign'
        }
      ]
    }
    const selected = selectImageExportSnapshot(
      snapshot,
      resolveImageExportOptions(
        { scope: 'selection', nodeIds: [], edgeIds: ['ab'] },
        1
      )
    )
    expect(selected.labels.map((label) => label.id)).toEqual([
      'additional-first',
      'different-extra-id'
    ])
  })

  it('draws bounded dashes and keeps the logical edge selectable through gaps', () => {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer()
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = createSnapshot()
    const snapshot = {
      ...base,
      nodes: [],
      labels: [],
      viewport: { ...base.viewport, zoom: 1 },
      edges: [
        {
          ...base.edges[0],
          sourcePoint: { x: -100, y: 0 },
          targetPoint: { x: 100, y: 0 },
          style: {
            ...base.edges[0].style,
            strokeDash: [12, 40],
            strokeDashOffset: 61,
            endMarker: { shape: 'none' as const, size: 8 }
          }
        }
      ]
    }
    renderer.render(snapshot)
    expect(
      context.commands.filter((command) => command.type === 'setLineDash')
    ).toEqual([
      { type: 'setLineDash', values: [12, 40] },
      { type: 'setLineDash', values: [] }
    ])
    expect(context.lineDashOffset).toBe(9)
    expect(renderer.pick({ x: 90, y: 100 }, snapshot)).toMatchObject({
      type: 'edge',
      edgeId: 'ab'
    })
    renderer.destroy()
  })

  it('draws/picks explicit width-zero markers while legacy arrows remain absent', () => {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer()
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = createSnapshot()
    const snapshot = {
      ...base,
      nodes: [],
      labels: [],
      viewport: { ...base.viewport, zoom: 1 },
      edges: [
        {
          ...base.edges[0],
          sourcePoint: { x: -50, y: 0 },
          targetPoint: { x: 50, y: 0 },
          style: { ...base.edges[0].style, strokeWidth: 0 }
        }
      ]
    }
    renderer.render(snapshot)
    expect(
      context.commands.some(
        (command) => command.type === 'stroke' || command.type === 'fill'
      )
    ).toBe(false)
    const explicit = {
      ...snapshot,
      edges: [
        {
          ...snapshot.edges[0],
          style: {
            ...snapshot.edges[0].style,
            startMarker: { shape: 'circle' as const, size: 20 }
          }
        }
      ]
    }
    renderer.render(explicit)
    expect(context.commands).toContainEqual({
      type: 'arc',
      x: 110,
      y: 100,
      radius: 10
    })
    expect(renderer.pick({ x: 110, y: 108 }, explicit)).toMatchObject({
      type: 'edge',
      edgeId: 'ab'
    })
    const hidden = {
      ...explicit,
      displayDetail: {
        mode: 'off' as const,
        nodeLabels: 'all' as const,
        edgeLabels: 'all' as const,
        arrows: false
      }
    }
    expect(renderer.pick({ x: 110, y: 108 }, hidden).type).toBe('canvas')
    renderer.destroy()
  })
  it('induces visible edges for node selection and only endpoints for explicit edge selection', () => {
    const base = createSnapshot(),
      a = base.nodes[0],
      edge = base.edges[0]
    const snapshot = {
      ...base,
      nodes: [a, { ...a, id: 'b', key: 'b' }, { ...a, id: 'c', key: 'c' }],
      edges: [
        edge,
        { ...edge, id: 'parallel', key: 'parallel' },
        {
          ...edge,
          id: 'hidden',
          key: 'hidden',
          style: { ...edge.style, visible: false }
        }
      ]
    }
    const select = (nodeIds: string[], edgeIds: string[]) =>
      selectImageExportSnapshot(
        snapshot,
        resolveImageExportOptions({ scope: 'selection', nodeIds, edgeIds }, 1)
      )
    const nodeSelection = select(['a', 'b'], [])
    expect(nodeSelection.edges.map((edge) => edge.id)).toEqual([
      'ab',
      'parallel'
    ])
    const edgeSelection = select([], ['ab'])
    expect(edgeSelection.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(edgeSelection.edges.map((edge) => edge.id)).toEqual(['ab'])
    expect(snapshot.nodes).toHaveLength(3)
    expect(snapshot.edges).toHaveLength(3)
  })
  it('reports only painted asset fallbacks and rejects strict exports before encoding', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const canvas = new FakeCanvas(new FakeCanvasContext())
    renderer.setVisuals({
      node: () => ({
        bounds: () => ({ minX: -5, minY: -5, maxX: 5, maxY: 5 }),
        draw: () => {},
        hitTest: () => true,
        exportStatus: () => ({
          status: 'fallback',
          reason: 'loading',
          assetUrl: 'safe.png'
        })
      })
    })
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    const snapshot = createSnapshot()
    renderer.render(snapshot)
    expect(
      renderer.exportImage({ scope: 'selection', nodeIds: ['a'], edgeIds: [] })
        .assetFallbacks
    ).toEqual([
      {
        ownerType: 'node',
        ownerId: 'a',
        reason: 'loading',
        assetUrl: 'safe.png'
      }
    ])
    expect(() =>
      renderer.exportImage({ scope: 'graph', assets: 'error' })
    ).toThrow('unavailable managed visual assets')
    renderer.render({
      ...snapshot,
      nodes: snapshot.nodes.map((node) => ({
        ...node,
        position: { x: 500, y: 500 }
      }))
    })
    expect(renderer.exportImage().assetFallbacks).toBeUndefined()
    expect(
      renderer.exportImage({ scope: 'graph' }).assetFallbacks
    ).toHaveLength(1)
    expect(() =>
      renderer.exportImage({ scope: 'graph', assets: 'error' })
    ).toThrow('unavailable managed visual assets')
  })

  it('rejects hidden explicit selection and exports an empty graph as a bounded blank image', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    const snapshot = createSnapshot()
    renderer.render({
      ...snapshot,
      nodes: snapshot.nodes.map((node) => ({
        ...node,
        style: { ...node.style, visible: false }
      }))
    })
    expect(() =>
      renderer.exportImage({ scope: 'selection', nodeIds: ['a'] })
    ).toThrow('visible snapshot')
    renderer.render({ ...snapshot, nodes: [], edges: [], labels: [] })
    expect(renderer.exportImage({ scope: 'graph', padding: 4 })).toMatchObject({
      width: 9,
      height: 9,
      empty: true
    })
  })
  it('repaints bounded graph and selection exports without touching live geometry or bitmap', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const snapshot = createSnapshot()
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    renderer.resize({ width: 300, height: 200 })
    renderer.render(snapshot)
    const commands = [...context.commands]
    const pick = renderer.pick({ x: 150, y: 100 })
    const image = renderer.exportImage({
      scope: 'graph',
      pixelRatio: 3,
      padding: 12,
      layers: 'none'
    })
    expect(image.width).toBe(image.displayWidth * 3)
    expect(image.height).toBe(image.displayHeight * 3)
    expect(image.displayWidth).toBeLessThan(300)
    expect(context.commands).toEqual(commands)
    expect(canvas.dataUrlRequests).toEqual([])
    expect(renderer.pick({ x: 150, y: 100 })).toEqual(pick)
    expect(snapshot.viewport.center).toEqual({ x: 0, y: 0 })
    expect(
      renderer.exportImage({
        scope: 'selection',
        nodeIds: ['a'],
        edgeIds: [],
        padding: 0
      }).scope
    ).toBe('selection')
    expect(() =>
      renderer.exportImage({ scope: 'selection', nodeIds: ['missing'] })
    ).toThrow('visible snapshot')
    expect(() => renderer.exportImage({ scope: 'selection' })).toThrow(
      'empty visible selection'
    )
    expect(() =>
      renderer.exportImage({ scope: 'graph', pixelRatio: 8, maxDimension: 1 })
    ).toThrow('allocation limits')
    expect(() => renderer.exportImage({ maxDimension: 100000 })).toThrow(
      'hard Canvas'
    )
    expect(() => renderer.exportImage({ maxPixels: 1000000000 })).toThrow(
      'hard Canvas'
    )
    expect(() => renderer.exportImage({ pixelRatio: Infinity })).toThrow(
      'pixel ratio'
    )
  })

  it('shrinks a graph to the size limits with scale fit', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    const snapshot = createSnapshot()
    renderer.render({
      ...snapshot,
      nodes: [0, 9000].map((x) => ({
        ...snapshot.nodes[0]!,
        id: `at-${x}`,
        key: `at-${x}`,
        position: { x, y: 0 }
      }))
    })
    const options = { scope: 'graph', pixelRatio: 2 } as const
    expect(() => renderer.exportImage({ ...options, scale: 1 })).toThrow(
      'allocation limits'
    )
    const image = renderer.exportImage({ ...options, scale: 'fit' })
    expect(image.width).toBeLessThanOrEqual(4096)
    expect(image.width).toBeGreaterThan(3500)

    renderer.render(snapshot)
    expect(renderer.exportImage({ ...options, scale: 'fit' }).width).toBe(
      renderer.exportImage({ ...options, scale: 1 }).width
    )
    expect(() => renderer.exportImage({ scale: 'fit' })).toThrow(
      'requires graph or selection scope'
    )
  })

  it('fills the entire bitmap before applying a fractional export scale', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })
    const container = new FakeContainer(new FakeCanvas(new FakeCanvasContext()))
    renderer.mount(container as unknown as HTMLElement)
    renderer.render({
      ...createSnapshot(),
      viewport: createViewport({ width: 101, height: 99 })
    })
    const detached = new FakeCanvasContext()
    const scratch = new FakeCanvas(detached)
    vi.spyOn(container.ownerDocument, 'createElement').mockReturnValue(scratch)

    const result = renderer.exportImage({ pixelRatio: 1.25 })

    expect(result).toMatchObject({
      displayWidth: 101,
      displayHeight: 99,
      width: 127,
      height: 124
    })
    expect(scratch).toMatchObject({ width: 0, height: 0 })
    expect(detached.commands.slice(0, 2)).toEqual([
      { type: 'fillRect', width: 127, height: 124 },
      { type: 'setTransform', a: 1.25, d: 1.25 }
    ])
    expect(detached.commands.filter(({ type }) => type === 'fillRect')).toEqual(
      [{ type: 'fillRect', width: 127, height: 124 }]
    )
    vi.spyOn(scratch, 'toDataURL').mockImplementation(() => {
      throw new Error('encoding failed')
    })
    expect(() => renderer.exportImage({ pixelRatio: 1.25 })).toThrow(
      'could not encode'
    )
    expect(scratch).toMatchObject({ width: 0, height: 0 })
    expect(renderer.exportImage().width).toBeGreaterThan(0)
  })

  it('uses the label backplate color for the halo on a dark bitmap export', () => {
    const renderer = new CanvasGraphRenderer({ labels: { mode: 'all' } })
    const container = new FakeContainer(new FakeCanvas(new FakeCanvasContext()))
    renderer.mount(container as unknown as HTMLElement)
    const snapshot = createSnapshot()
    renderer.render({
      ...snapshot,
      labels: [
        {
          ...snapshot.labels[0],
          style: { ...snapshot.labels[0].style, backgroundFill: '#f8fafc' }
        }
      ]
    })
    const detached = new FakeCanvasContext()
    const halos: string[] = []
    vi.spyOn(detached, 'strokeText').mockImplementation(() => {
      halos.push(detached.strokeStyle)
    })
    vi.spyOn(container.ownerDocument, 'createElement').mockReturnValue(
      new FakeCanvas(detached)
    )

    renderer.exportImage({ scope: 'graph', backgroundColor: '#1e293b' })

    expect(halos).toEqual(['#f8fafc'])
  })

  it('keeps live label placement and picking caches across detached PNG and SVG exports', () => {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer({
      labels: { mode: 'placement', pickable: true, maxPlacementMs: 10_000 }
    })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    renderer.render(createSnapshot())
    const report = renderer.getLabelPlacements()!
    const placed = report.placements.find((label) => label.status === 'placed')!
    expect(placed).toBeDefined()
    const point = placed.screenCenter!
    const before = renderer.pickLabel(point)
    expect(before?.label.id).toBe(placed.id)
    const measure = vi.spyOn(context, 'measureText')
    renderer.exportImage({ scope: 'graph', pixelRatio: 2, padding: 4 })
    renderer.exportSvg({
      scope: 'selection',
      nodeIds: ['a'],
      edgeIds: [],
      padding: 4
    })
    const calls = measure.mock.calls.length
    expect(renderer.getLabelPlacements()).toBe(report)
    expect(renderer.pickLabel(point)).toEqual(before)
    expect(measure).toHaveBeenCalledTimes(calls)
  })

  it.each([
    { x: 5, y: 5 },
    { x: 100, y: 50 }
  ])(
    'exports measured bodies with bounded decorations at $x by $y',
    ({ x, y }) => {
      const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
      renderer.setVisuals({
        node: () => ({
          bounds: () => ({
            minX: -x,
            minY: -y,
            maxX: x,
            maxY: y
          }),
          draw() {},
          hitTest: () => false
        })
      })
      renderer.mount(
        new FakeContainer(
          new FakeCanvas(new FakeCanvasContext())
        ) as unknown as HTMLElement
      )
      const base = createSnapshot()
      renderer.render(
        freezeRenderSnapshot({
          ...base,
          nodes: [
            {
              ...base.nodes[0],
              boundary: 'rectangle',
              size: { width: 200, height: 100 }
            }
          ],
          edges: [],
          labels: []
        })
      )
      const image = renderer.exportImage({ scope: 'graph', padding: 0 })
      expect(image.displayWidth).toBeGreaterThanOrEqual(400)
      expect(image.displayHeight).toBeGreaterThanOrEqual(200)
      const svg = renderer.exportSvg({
        scope: 'graph',
        padding: 0,
        unsupportedVisuals: 'omit'
      })
      expect(svg.width).toBe(image.displayWidth)
      expect(svg.height).toBe(image.displayHeight)
      expect(svg.omittedVisuals).toEqual([{ ownerType: 'node', ownerId: 'a' }])
    }
  )

  it('reuses mounted Canvas layers without lifecycle changes and reports crop limits', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const mount = vi.fn(),
      draw = vi.fn()
    renderer.addLayer({ id: 'paint', type: 'canvas', mount, draw })
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.render(createSnapshot())
    expect(mount).toHaveBeenCalledTimes(1)
    const image = renderer.exportImage({ scope: 'graph' })
    expect(image.includedLayerIds).toEqual(['paint'])
    expect(image.unboundedLayerIds).toEqual(['paint'])
    expect(mount).toHaveBeenCalledTimes(1)
    expect(draw).toHaveBeenCalledTimes(2)
    renderer.exportImage({ scope: 'graph', layers: 'none' })
    expect(draw).toHaveBeenCalledTimes(2)
    expect(() => renderer.exportImage({ layers: ['unknown'] })).toThrow('layer')
  })

  it('keeps label picking opt-in and rejects stale source/view/font rectangles', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ labels: { pickable: true } })
    const base = createSnapshot()
    const snapshot = {
      ...base,
      labels: [
        { ...base.labels[0], id: 'detail', screenOffset: { x: 100, y: 0 } }
      ]
    }
    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)
    const layout = resolveRenderLabelLayouts(snapshot, (text) => ({
      width: Array.from(text).length * 10
    })).labels[0]
    expect(renderer.pick(layout.screenPoint)).toMatchObject({
      type: 'node',
      nodeId: base.nodes[0].id,
      label: { id: 'detail' }
    })
    expect(renderer.pickLabel(layout.screenPoint)?.label.text).toBe(
      base.labels[0].text
    )
    expect(
      renderer.pick(layout.screenPoint, { ...snapshot, labels: [] }).type
    ).toBe('canvas')
    const measure = vi.spyOn(context, 'measureText')
    renderer.invalidateLabels()
    expect(renderer.pickLabel(layout.screenPoint)?.label.id).toBe('detail')
    expect(measure).toHaveBeenCalled()
    renderer.unmount()
    expect(renderer.pickLabel(layout.screenPoint)).toBeNull()
    const ordinary = new CanvasGraphRenderer()
    ordinary.mount(container as unknown as HTMLElement)
    ordinary.render(snapshot)
    expect(ordinary.pick(layout.screenPoint).type).toBe('canvas')
    expect(ordinary.pickLabel(layout.screenPoint)?.label.id).toBe('detail')
    ordinary.destroy()
  })
  it('keeps the bitmap of a huge host within what browsers can draw', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    for (const [width, height] of [
      [9000, 9000],
      [20000, 500],
      [300, 40000]
    ]) {
      renderer.resize({ width, height })
      expect(canvas.width * canvas.height).toBeLessThanOrEqual(2 ** 28)
      expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(32767)
      expect(canvas.width / canvas.height).toBeCloseTo(width / height, 1)
      expect(canvas.style.width).toBe(`${width}px`)
    }
    renderer.resize({ width: 8000, height: 8000 })
    expect(canvas.width).toBe(16000)
    renderer.destroy()
  })
  it('mounts one owned canvas, resizes its backing store, and tears down safely', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })

    renderer.mount(container as unknown as HTMLElement)
    renderer.mount(container as unknown as HTMLElement)
    renderer.resize({ width: 320, height: 240 })

    expect(container.children).toEqual([canvas])
    expect(canvas.width).toBe(640)
    expect(canvas.height).toBe(480)
    expect(canvas.style).toMatchObject({
      display: 'block',
      width: '320px',
      height: '240px'
    })
    expect(canvas.attributes.get('data-graphora-renderer')).toBe('canvas-2d')

    renderer.unmount()
    renderer.unmount()
    expect(container.children).toEqual([])

    renderer.mount(container as unknown as HTMLElement)
    renderer.destroy()
    renderer.destroy()

    expect(container.children).toEqual([])
    expect(() => renderer.resize({ width: 1, height: 1 })).toThrow(
      'CanvasGraphRenderer has been destroyed.'
    )
  })

  it('keeps the painted frame after a resize until the next frame replaces it', () => {
    const canvas = new FakeCanvas(new FakeCanvasContext())
    // Assigning a dimension clears a real bitmap, even with the same value.
    let clears = 0
    for (const name of ['width', 'height'] as const) {
      let value = 0
      Object.defineProperty(canvas, name, {
        get: () => value,
        set: (next: number) => {
          value = next
          clears++
        }
      })
    }
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })
    const snapshot = createSnapshot()
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    renderer.resize({ width: 300, height: 200 })
    renderer.render(snapshot)
    clears = 0

    renderer.resize({ width: 320, height: 240 })
    expect(clears).toBe(0)
    expect(canvas.style).toMatchObject({ width: '320px', height: '240px' })
    // The bitmap still has the old size, so an export draws its own.
    expect(renderer.exportImage()).toMatchObject({ width: 600, height: 400 })
    expect(canvas.dataUrlRequests).toEqual([])

    renderer.render({
      ...snapshot,
      viewport: { ...snapshot.viewport, width: 320, height: 240 }
    })
    expect([canvas.width, canvas.height]).toEqual([640, 480])
    renderer.destroy()
  })

  it('clears and draws background, edges, arrows, nodes, and labels from a render snapshot', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const snapshot = createSnapshot()

    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)

    expect(context.commands).toEqual(
      expect.arrayContaining([
        { type: 'clearRect', width: 300, height: 200 },
        { type: 'fillRect', width: 300, height: 200 },
        { type: 'moveTo', x: 150, y: 100 },
        { type: 'lineTo', x: 170, y: 100 },
        { type: 'arc', x: 150, y: 100, radius: 20 },
        { type: 'fillText', text: 'Alpha', x: 150, y: 129.75 },
        { type: 'fillText', text: 'connects', x: 160, y: 100 }
      ])
    )
    expect(
      context.commands.some((command) => command.type === 'closePath')
    ).toBe(true)
    expect(
      context.commands.filter((command) => command.type === 'fill')
    ).not.toHaveLength(0)
  })

  it('exports the rendered viewport image with explicit dimensions and background metadata', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })
    const snapshot = createSnapshot()

    renderer.mount(container as unknown as HTMLElement)
    renderer.resize({ width: 300, height: 200 })
    renderer.render(snapshot)

    const image = renderer.exportImage({ type: 'image/jpeg', quality: 0.8 })

    expect(canvas.dataUrlRequests).toEqual([
      { type: 'image/jpeg', quality: 0.8 }
    ])
    expect(image).toMatchObject({
      dataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      type: 'image/jpeg',
      width: 600,
      height: 400,
      displayWidth: 300,
      displayHeight: 200,
      pixelRatio: 2,
      backgroundColor: snapshot.theme.backgroundColor
    })
  })

  it('exports the viewport of a very large screen, unless the limits are set', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 2 })
    const snapshot = createSnapshot()
    const viewport = { ...snapshot.viewport, width: 2560, height: 1300 }
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.resize(viewport)
    renderer.render({ ...snapshot, viewport })
    expect(renderer.exportImage()).toMatchObject({ width: 5120, height: 2600 })
    expect(() => renderer.exportImage({ maxDimension: 4096 })).toThrow(
      'allocation limits'
    )
    renderer.destroy()
  })

  it('reports image export setup and option failures clearly', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })

    expect(() => renderer.exportImage()).toThrow(
      'CanvasGraphRenderer must be mounted before exporting an image.'
    )

    renderer.mount(container as unknown as HTMLElement)

    expect(() => renderer.exportImage()).toThrow(
      'CanvasGraphRenderer must render a snapshot before exporting an image.'
    )

    renderer.render(createSnapshot())

    expect(() =>
      renderer.exportImage({ type: 'application/pdf' as never })
    ).toThrow(
      'CanvasGraphRenderer export type must be image/png, image/jpeg, or image/webp.'
    )
    expect(() => renderer.exportImage({ quality: 1.5 })).toThrow(
      'CanvasGraphRenderer export quality must be a finite number from 0 to 1.'
    )
  })

  it('fails through the generic export helper when a renderer cannot export images', () => {
    const renderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn()
    } satisfies GraphRenderer

    expect(() => exportGraphImage(renderer)).toThrow(
      'Graph image export is not supported by this renderer.'
    )
  })

  it('draws curved edges and offsets arrowheads from target nodes', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const baseSnapshot = createSnapshot()
    const snapshot = {
      ...baseSnapshot,
      nodes: [
        baseSnapshot.nodes[0],
        {
          ...baseSnapshot.nodes[0],
          id: 'b',
          key: 'b',
          position: { x: 20, y: 0 },
          label: undefined
        }
      ],
      edges: [
        {
          ...baseSnapshot.edges[0],
          targetId: 'b',
          targetKey: 'b',
          sourcePoint: { x: -20, y: 0 },
          targetPoint: { x: 20, y: 0 },
          style: {
            ...baseSnapshot.edges[0].style,
            curved: true
          }
        }
      ],
      labels: []
    }

    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)

    const curve = context.commands.find(
      (
        command
      ): command is Extract<CanvasCommand, { type: 'quadraticCurveTo' }> =>
        command.type === 'quadraticCurveTo'
    )
    const arrowTip = context.commands.find(
      (command): command is Extract<CanvasCommand, { type: 'moveTo' }> =>
        command.type === 'moveTo' && command.x === curve?.x
    )

    expect(context.commands).toEqual(
      expect.arrayContaining([
        {
          type: 'moveTo',
          x: 110 + (40 / Math.hypot(40, 20)) * 20,
          y: 100 + (20 / Math.hypot(40, 20)) * 20
        }
      ])
    )
    expect(curve?.x).toBeLessThan(190)
    expect(curve?.x).toBeGreaterThan(160)
    expect(arrowTip?.x).toBe(curve?.x)
    expect(arrowTip?.y).toBe(curve?.y)
  })

  it('skips arrowheads when edges are undirected or arrow ends are disabled', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const baseSnapshot = createSnapshot()
    const snapshot = {
      ...baseSnapshot,
      edges: [
        {
          ...baseSnapshot.edges[0],
          directed: false,
          style: {
            ...baseSnapshot.edges[0].style,
            arrow: { ...baseSnapshot.edges[0].style.arrow, end: false }
          }
        }
      ]
    }

    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)

    expect(
      context.commands.some((command) => command.type === 'closePath')
    ).toBe(false)
  })

  it('skips hidden and empty labels', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const baseSnapshot = createSnapshot()
    const snapshot = {
      ...baseSnapshot,
      labels: [
        {
          ...baseSnapshot.labels[0],
          style: {
            ...baseSnapshot.labels[0].style,
            visible: false
          }
        },
        {
          ...baseSnapshot.labels[1],
          text: ''
        }
      ]
    }

    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)

    expect(
      context.commands.some((command) => command.type === 'fillText')
    ).toBe(false)
  })

  it('picks visible nodes through viewport coordinate conversion', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const snapshot = createSnapshot()

    renderer.mount(container as unknown as HTMLElement)
    renderer.render(snapshot)

    expect(renderer.pick({ x: 150, y: 100 })).toMatchObject({
      type: 'node',
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 },
      distance: 0,
      nodeId: 'a',
      node: { id: 'a' }
    })
    expect(renderer.pick({ x: 170, y: 100 }, snapshot)).toMatchObject({
      type: 'node',
      worldPoint: { x: 10, y: 0 },
      distance: 10,
      nodeId: 'a'
    })
  })

  it('returns a canvas pick when no visible node is hit', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const snapshot = createSnapshot()

    expect(renderer.pick({ x: 20, y: 20 }, snapshot)).toMatchObject({
      type: 'canvas',
      screenPoint: { x: 20, y: 20 },
      worldPoint: { x: -65, y: -40 }
    })
    expect(renderer.pick({ x: 1, y: 2 })).toMatchObject({
      type: 'canvas',
      screenPoint: { x: 1, y: 2 },
      worldPoint: { x: 1, y: 2 }
    })
  })

  it('ignores hidden nodes and picks the topmost overlapping node', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const snapshot = {
      ...createSnapshot(),
      nodes: [
        {
          ...createSnapshot().nodes[0],
          id: 'near',
          key: 'near',
          position: { x: 2, y: 0 }
        },
        {
          ...createSnapshot().nodes[0],
          id: 'far',
          key: 'far',
          position: { x: -4, y: 0 }
        },
        {
          ...createSnapshot().nodes[0],
          id: 'hidden',
          key: 'hidden',
          style: {
            ...DEFAULT_RENDER_THEME.node,
            visible: false
          }
        }
      ]
    }

    expect(renderer.pick({ x: 154, y: 100 }, snapshot)).toMatchObject({
      type: 'node',
      nodeId: 'far',
      distance: 6
    })
    expect(
      renderer.pick(
        { x: 150, y: 100 },
        {
          ...snapshot,
          nodes: [snapshot.nodes[2]],
          edges: []
        }
      )
    ).toMatchObject({
      type: 'canvas'
    })
  })

  it('picks straight edges in screen pixels across zoom and pan, with nodes first', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    for (const zoom of [0.5, 1, 3]) {
      const snapshot = {
        ...base,
        nodes: [],
        viewport: createViewport({
          width: 400,
          height: 300,
          center: { x: 10, y: 20 },
          zoom
        }),
        edges: [
          {
            ...base.edges[0],
            sourcePoint: { x: -80, y: 20 },
            targetPoint: { x: 100, y: 20 },
            directed: false
          }
        ]
      }
      expect(renderer.pick({ x: 200, y: 155 }, snapshot)).toMatchObject({
        type: 'edge',
        edgeId: 'ab',
        distance: 5 / zoom
      })
      expect(renderer.pick({ x: 200, y: 158 }, snapshot)).toMatchObject({
        type: 'canvas'
      })
    }
    expect(renderer.pick({ x: 150, y: 100 }, base)).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
  })

  it('picks the actual curved path instead of its chord and respects visibility and draw order', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    const edge = {
      ...base.edges[0],
      directed: false,
      sourcePoint: { x: -60, y: 0 },
      targetPoint: { x: 60, y: 0 },
      style: { ...base.edges[0].style, curved: true }
    }
    const snapshot = { ...base, nodes: [], edges: [edge] }
    // The control point is 40 CSS px below the chord; the curve midpoint is 20px below it.
    expect(renderer.pick({ x: 150, y: 120 }, snapshot)).toMatchObject({
      type: 'edge',
      edgeId: 'ab'
    })
    expect(renderer.pick({ x: 150, y: 100 }, snapshot)).toMatchObject({
      type: 'canvas'
    })
    expect(
      renderer.pick(
        { x: 150, y: 110 },
        {
          ...snapshot,
          edges: [edge, { ...edge, id: 'top', key: 'top' }]
        }
      )
    ).toMatchObject({ edgeId: 'top' })
    for (const style of [
      { visible: false },
      { opacity: 0 },
      { strokeWidth: 0 }
    ]) {
      expect(
        renderer.pick(
          { x: 150, y: 120 },
          {
            ...snapshot,
            edges: [{ ...edge, style: { ...edge.style, ...style } }]
          }
        )
      ).toMatchObject({ type: 'canvas' })
    }
  })

  it('uses arrow-clipped geometry and wide-stroke tolerance', () => {
    const renderer = new CanvasGraphRenderer()
    const base = createSnapshot()
    const snapshot = {
      ...base,
      nodes: [
        {
          ...base.nodes[0],
          id: 'b',
          key: 'b',
          position: { x: 50, y: 0 },
          style: { ...base.nodes[0].style, visible: false }
        }
      ],
      edges: [
        {
          ...base.edges[0],
          sourcePoint: { x: -50, y: 0 },
          targetPoint: { x: 50, y: 0 }
        }
      ]
    }
    expect(renderer.pick({ x: 225, y: 100 }, snapshot)).toMatchObject({
      type: 'edge'
    })
    expect(renderer.pick({ x: 245, y: 100 }, snapshot)).toMatchObject({
      type: 'canvas'
    })
    const wide = {
      ...snapshot,
      edges: [
        {
          ...snapshot.edges[0],
          style: { ...snapshot.edges[0].style, strokeWidth: 20 }
        }
      ]
    }
    expect(renderer.pick({ x: 150, y: 109 }, wide)).toMatchObject({
      type: 'edge'
    })
  })

  it('reports missing canvas context as an explicit setup failure', () => {
    const canvas = new FakeCanvas(null)
    const container = new FakeContainer(canvas)
    const renderer = new CanvasGraphRenderer()

    expect(() => renderer.mount(container as unknown as HTMLElement)).toThrow(
      'CanvasGraphRenderer requires a 2D canvas context.'
    )
  })

  it('routes parallel, reciprocal, and self-loop edges without changing edge data', () => {
    const base = createSnapshot()
    const makeEdge = (
      id: string,
      sourceKey: string,
      targetKey: string,
      sourcePoint: { x: number; y: number },
      targetPoint: { x: number; y: number }
    ) => ({
      ...base.edges[0],
      id,
      key: id,
      sourceId: sourceKey,
      targetId: targetKey,
      sourceKey,
      targetKey,
      sourcePoint,
      targetPoint
    })
    const edges = [
      makeEdge('out-1', 'a', 'b', { x: -40, y: 0 }, { x: 40, y: 0 }),
      makeEdge('out-2', 'a', 'b', { x: -40, y: 0 }, { x: 40, y: 0 }),
      makeEdge('return', 'b', 'a', { x: 40, y: 0 }, { x: -40, y: 0 }),
      makeEdge('loop', 'a', 'a', { x: -40, y: 0 }, { x: -40, y: 0 })
    ]
    const snapshot = {
      ...base,
      nodes: [
        { ...base.nodes[0], position: { x: -40, y: 0 } },
        { ...base.nodes[0], id: 'b', key: 'b', position: { x: 40, y: 0 } }
      ],
      edges
    }
    const before = JSON.stringify(edges)
    const routes = resolveEdgeGeometries(snapshot)

    expect(
      new Set(
        ['out-1', 'out-2', 'return'].map((id) => {
          const route = routes.get(id)
          return route?.kind === 'quadratic' ? route.control.y : undefined
        })
      ).size
    ).toBe(3)
    const loop = routes.get('loop')
    expect(loop).toMatchObject({ kind: 'loop' })
    if (loop?.kind !== 'loop') throw new Error('Expected loop geometry')
    const nodeCenter = { x: 70, y: 100 }
    expect(
      Math.hypot(loop.target.x - nodeCenter.x, loop.target.y - nodeCenter.y)
    ).toBeCloseTo(20)
    expect(JSON.stringify(edges)).toBe(before)
    expect(new CanvasGraphRenderer().pick(loop.label, snapshot)).toMatchObject({
      type: 'edge',
      edgeId: 'loop'
    })
  })

  it('keeps edge pairs distinct when their IDs contain separators', () => {
    const base = createSnapshot()
    const edges = [
      { key: 'first', sourceKey: 'a', targetKey: 'b:c' },
      { key: 'second', sourceKey: 'a:b', targetKey: 'c' },
      { key: 'reciprocal', sourceKey: 'b:c', targetKey: 'a' }
    ].map(({ key, sourceKey, targetKey }) => ({
      ...base.edges[0],
      id: key,
      key,
      sourceId: sourceKey,
      targetId: targetKey,
      sourceKey,
      targetKey
    }))
    const geometries = resolveEdgeGeometries({ ...base, edges })
    expect([...geometries.keys()]).toEqual(['first', 'reciprocal', 'second'])
    expect(geometries.get('first')?.kind).toBe('quadratic')
    expect(geometries.get('reciprocal')?.kind).toBe('quadratic')
    expect(geometries.get('second')?.kind).toBe('line')
  })

  it('keeps multiple self-loop arcs connected at far zoom', () => {
    const base = createSnapshot()
    const loops = Array.from({ length: 10 }, (_, index) => ({
      ...base.edges[0],
      id: `loop-${String(index)}`,
      key: `loop-${String(index)}`,
      sourceId: 'a',
      targetId: 'a',
      sourceKey: 'a',
      targetKey: 'a',
      sourcePoint: { x: 0, y: 0 },
      targetPoint: { x: 0, y: 0 }
    }))
    const snapshot = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.05 },
      edges: loops
    }
    const routes = resolveEdgeGeometries(snapshot)

    for (const loop of loops) {
      const route = routes.get(loop.key)
      expect(route?.kind).toBe('loop')
      if (route?.kind !== 'loop') continue
      expect(
        Math.PI * 2 - Math.abs(route.endAngle - route.startAngle)
      ).toBeGreaterThan(3)
      expect(
        Math.hypot(route.target.x - 150, route.target.y - 100)
      ).toBeCloseTo(0.5)
    }
  })

  it('suppresses low-zoom and colliding labels while retaining interaction priority', () => {
    const base = createSnapshot()
    const overlapping = {
      ...base.labels[0],
      id: 'node:b:label',
      ownerId: 'b',
      ownerKey: 'b',
      text: 'Beta'
    }
    const snapshot = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.5 },
      labels: [base.labels[0], overlapping, base.labels[1]],
      interaction: {
        ...base.interaction,
        selectedNodeIds: ['b']
      }
    }

    expect(resolveVisibleLabelIds(snapshot, { mode: 'automatic' })).toEqual([
      'node:b:label'
    ])
    expect(
      resolveVisibleLabelIds(
        {
          ...snapshot,
          labels: [
            {
              ...overlapping,
              style: { ...overlapping.style, visible: false }
            }
          ]
        },
        { mode: 'automatic' }
      )
    ).toEqual([])
    expect(
      resolveVisibleLabelIds(snapshot, {
        mode: 'all',
        minZoom: 10,
        edgeMinZoom: 10
      })
    ).toEqual(['node:a:label', 'node:b:label', 'edge:ab:label'])
    expect(
      resolveVisibleLabelIds(snapshot, {
        mode: 'all',
        minZoom: 10,
        edgeMinZoom: 10,
        showEdgeLabels: false
      })
    ).toEqual(['node:a:label', 'node:b:label'])
  })

  it('keeps authored positions eligible only with implicit automatic label mode', () => {
    const base = createSnapshot()
    const [node, edge] = base.labels
    const snapshot = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.5 },
      labels: [
        { ...node, layoutCenter: { x: 0, y: 0 } },
        { ...edge, screenOffset: { x: 0, y: 0 } }
      ]
    }
    expect(resolveVisibleLabelIds(snapshot)).toEqual([node.id, edge.id])
    expect(
      resolveVisibleLabelIds(snapshot, { mode: 'automatic', minZoom: 0.65 })
    ).toEqual([])
    expect(
      resolveVisibleLabelIds(snapshot, {
        mode: 'automatic',
        minZoom: 0,
        edgeMinZoom: 0
      })
    ).toHaveLength(1)
  })

  it('uses conservative wide-character bounds in the pure collision policy', () => {
    const base = createSnapshot()
    const snapshot = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          ...base.nodes[0],
          id: 'wide-2',
          key: 'wide-2',
          position: { x: 22, y: 0 }
        }
      ],
      labels: [
        { ...base.labels[0], text: '漢漢漢漢' },
        {
          ...base.labels[0],
          id: 'wide-2',
          ownerId: 'wide-2',
          ownerKey: 'wide-2',
          text: '漢漢漢漢',
          position: { x: 22, y: 0 }
        }
      ]
    }
    expect(
      resolveVisibleLabelIds(snapshot, {
        mode: 'automatic',
        minZoom: 0,
        collisionPadding: 0
      })
    ).toEqual(['node:a:label'])
  })

  it('uses world-sized label bounds for collision decisions', () => {
    const base = createSnapshot()
    const first = {
      ...base.labels[0],
      text: '0123456789',
      style: { ...base.labels[0].style, fontSize: 12 }
    }
    const secondPosition = { x: 76, y: 0 }
    const snapshot = {
      ...base,
      viewport: { ...base.viewport, zoom: 0.5 },
      nodes: [
        ...base.nodes,
        {
          ...base.nodes[0],
          id: 'other',
          key: 'other',
          position: secondPosition
        }
      ],
      labels: [
        first,
        {
          ...first,
          id: 'other:label',
          ownerId: 'other',
          ownerKey: 'other',
          position: secondPosition
        }
      ]
    }
    const measure = (text: string, label: typeof first) => ({
      width: (text.length * label.style.fontSize) / 2
    })
    const options = {
      mode: 'automatic' as const,
      minZoom: 0,
      collisionPadding: 0
    }
    expect(
      resolveRenderLabelLayouts(snapshot, measure, options).labels
    ).toHaveLength(1)
    const { labels } = resolveRenderLabelLayouts(snapshot, measure, {
      ...options,
      worldSize: {}
    })
    expect(labels).toHaveLength(2)
    expect(labels.map(({ textLayout }) => textLayout.width)).toEqual([33, 33])
  })

  it('uses Canvas text metrics when suppressing colliding rendered labels', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const renderer = new CanvasGraphRenderer({
      pixelRatio: () => 1,
      labels: { mode: 'automatic', minZoom: 0, collisionPadding: 0 }
    })
    const base = createSnapshot()
    const snapshot = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          ...base.nodes[0],
          id: 'second',
          key: 'second',
          position: { x: 18, y: 0 }
        }
      ],
      labels: [
        { ...base.labels[0], text: 'AAAA' },
        {
          ...base.labels[0],
          id: 'second',
          ownerId: 'second',
          ownerKey: 'second',
          text: 'BBBB',
          position: { x: 18, y: 0 }
        }
      ]
    }
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    renderer.render(snapshot)
    expect(
      context.commands.filter((command) => command.type === 'fillText')
    ).toEqual([{ type: 'fillText', text: 'AAAA', x: 150, y: 129.75 }])
  })
})

describe('layout route rendering', () => {
  it('uses clipped polyline segments for drawing, picking, labels and export', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    const base = createSnapshot()
    const snapshot: RenderSnapshot = {
      ...base,
      nodes: [
        base.nodes[0],
        { ...base.nodes[0], id: 'b', key: 'b', position: { x: 100, y: 0 } }
      ],
      edges: [
        {
          ...base.edges[0],
          style: { ...base.edges[0].style, cornerRadius: 0 },
          sourcePoint: { x: 0, y: 0 },
          targetPoint: { x: 100, y: 0 },
          route: [
            { x: 0, y: 0 },
            { x: 0, y: 0 },
            { x: 0, y: 2 },
            { x: 0, y: 50 },
            { x: 100, y: 50 },
            { x: 100, y: 0 }
          ]
        }
      ],
      labels: base.labels.map((label) => ({
        ...label,
        layoutCenter: { x: 70, y: 40 }
      }))
    }
    renderer.resize(snapshot.viewport)
    renderer.render(snapshot)
    expect(context.commands).toEqual(
      expect.arrayContaining([
        { type: 'moveTo', x: 150, y: 120 },
        { type: 'lineTo', x: 150, y: 200 },
        { type: 'lineTo', x: 350, y: 200 },
        { type: 'lineTo', x: 350, y: 120 },
        { type: 'fillText', text: 'Alpha', x: 290, y: 180 }
      ])
    )
    expect(renderer.pick({ x: 250, y: 200 }, snapshot)).toMatchObject({
      type: 'edge',
      edgeId: 'ab'
    })
    expect(renderer.pick({ x: 250, y: 100 }, snapshot)?.type).not.toBe('edge')
    const geometry = resolveEdgeGeometries(snapshot).get('ab')!
    expect(geometry).toMatchObject({
      kind: 'polyline',
      arrowFrom: { x: 350, y: 200 },
      label: { x: 250, y: 200 }
    })
    const anchor = renderer.getItemAnchor({ type: 'edge', id: 'ab' })
    expect(anchor?.type).toBe('edge')
    if (anchor?.type !== 'edge') throw new Error('Missing edge anchor')
    expect(anchor.source).toEqual({ x: 150, y: 120 })
    expect(anchor.target).toEqual({ x: 300, y: 200 })
    expect(anchor.midpoint).toEqual({ x: 185, y: 200 })
    expect(renderer.exportImage().dataUrl).toContain('data:image/png')
    expect(context.textBaseline).toBe('middle')
    // Collision policy still applies at accepted layout centers.
    expect(
      resolveVisibleLabelIds(snapshot, {
        mode: 'automatic',
        minZoom: 0,
        edgeMinZoom: 0
      })
    ).toHaveLength(1)
  })
})

describe('visible route anchors', () => {
  it('measures a 60-by-20 path by distance along the route', () => {
    const base = createSnapshot()
    const viewport = createViewport({ width: 200, height: 120, zoom: 1 })
    const sourcePoint = { x: 0, y: 0 }
    const targetPoint = { x: 60, y: 20 }
    const snapshot = {
      ...base,
      viewport,
      nodes: [],
      labels: [],
      edges: [
        {
          ...base.edges[0],
          directed: false,
          sourcePoint,
          targetPoint,
          style: { ...base.edges[0].style, cornerRadius: 0 },
          route: [sourcePoint, { x: 60, y: 0 }, targetPoint]
        }
      ]
    }
    const renderer = new CanvasGraphRenderer()
    renderer.mount(
      new FakeContainer(
        new FakeCanvas(new FakeCanvasContext())
      ) as unknown as HTMLElement
    )
    renderer.resize(viewport)
    renderer.render(snapshot)
    expect(renderer.getItemAnchor({ type: 'edge', id: 'ab' })).toEqual({
      type: 'edge',
      source: { x: 100, y: 60 },
      target: { x: 160, y: 80 },
      midpoint: { x: 140, y: 60 }
    })
  })
})

describe('immutable spatial scenes', () => {
  it('matches uncached picking across paths, node shapes, overlap ties and viewports', () => {
    const renderer = new CanvasGraphRenderer()
    for (const zoom of [0.2, 1, 3]) {
      const base = createSnapshot()
      const mutable: RenderSnapshot = {
        ...base,
        viewport: createViewport({
          width: 500,
          height: 400,
          zoom,
          center: { x: 30, y: -20 }
        }),
        nodes: Array.from({ length: 12 }, (_, index) => ({
          ...base.nodes[0],
          id: `n${index}`,
          key: `n${index}`,
          position: {
            x: (index % 4) * 50 - 100,
            y: Math.floor(index / 4) * 60 - 60
          },
          style: {
            ...base.nodes[0].style,
            shape: (['circle', 'square', 'diamond', 'rounded-rect'] as const)[
              index % 4
            ],
            visible: index !== 5,
            opacity: index === 7 ? 0 : 1
          }
        })),
        edges: [],
        labels: []
      }
      const edges = mutable.nodes.map((node, index) => {
        const target = mutable.nodes[(index + 3) % mutable.nodes.length]
        return {
          ...base.edges[0],
          id: `e${index}`,
          key: `e${index}`,
          sourceId: node.id,
          sourceKey: node.key,
          targetId: target.id,
          targetKey: target.key,
          sourcePoint: node.position,
          targetPoint: target.position,
          style: {
            ...base.edges[0].style,
            curved: index % 2 === 0,
            strokeWidth: index === 2 ? 20 : 2,
            visible: index !== 6
          },
          ...(index === 3
            ? { route: [node.position, { x: 0, y: -150 }, target.position] }
            : {})
        }
      })
      edges.push({
        ...edges[0],
        id: 'loop',
        key: 'loop',
        targetId: 'n0',
        targetKey: 'n0',
        targetPoint: mutable.nodes[0].position
      })
      const snapshot = { ...mutable, edges }
      const frozen = freezeRenderSnapshot(snapshot)
      const reference = new CanvasGraphRenderer()
      const identity = (pick: ReturnType<typeof renderer.pick>) =>
        pick?.type === 'node'
          ? ['node', pick.nodeId]
          : pick?.type === 'edge'
            ? ['edge', pick.edgeId]
            : [pick?.type]
      for (let x = -200; x <= 700; x += 29)
        for (let y = -200; y <= 600; y += 31) {
          expect(identity(renderer.pick({ x, y }, frozen))).toEqual(
            identity(reference.pick({ x, y }, snapshot))
          )
        }
    }
  })

  it('keeps exact long-route ties and tolerance across scene revisions', () => {
    const renderer = new CanvasGraphRenderer()
    const reference = new CanvasGraphRenderer()
    const base = createSnapshot()
    const edges = Array.from({ length: 48 }, (_, index) => {
      const id = `route-${index}`
      const y = 30 + Math.floor(index / 2) * 12
      const sourcePoint = { x: -3000, y: 0 }
      const targetPoint = { x: 3000, y }
      return {
        ...base.edges[0],
        id,
        key: id,
        directed: false,
        sourcePoint,
        targetPoint,
        route: [sourcePoint, { x: -2000, y }, targetPoint]
      }
    })
    const frame = {
      ...base,
      nodes: [],
      labels: [],
      viewport: createViewport({ width: 1200, height: 800, zoom: 1 }),
      edges
    }
    const before = freezeRenderSnapshot(frame)
    const changed = {
      ...frame,
      edges: edges.slice(1).map((edge) => ({
        ...edge,
        route: edge.route.map(({ x, y }) => ({ x, y: y + 40 })),
        sourcePoint: { ...edge.sourcePoint, y: edge.sourcePoint.y + 40 },
        targetPoint: { ...edge.targetPoint, y: edge.targetPoint.y + 40 },
        style: { ...edge.style, visible: edge.id !== 'route-1' }
      }))
    }
    for (const [input, prepared] of [
      [frame, before],
      [changed, freezeRenderSnapshot(changed)],
      [frame, before]
    ] as const) {
      for (const y of [420, 430, 436, 436.01, 442, 470, 520, 699, 750]) {
        const point = { x: 600, y }
        expect(renderer.pick(point, prepared)).toEqual(
          reference.pick(point, input)
        )
      }
    }
    expect(renderer.pick({ x: 600, y: 430 }, before)).toMatchObject({
      type: 'edge',
      edgeId: 'route-1'
    })
    expect(renderer.pick({ x: 600, y: 420 }, before)?.type).toBe('canvas')
  })

  it('isolates cached geometry and honors later mutable caller changes', () => {
    const renderer = new CanvasGraphRenderer()
    const original = createSnapshot()
    const mutable = {
      ...original,
      nodes: [{ ...original.nodes[0], position: { x: 0, y: 0 } }]
    }
    const frozen = freezeRenderSnapshot(mutable)
    expect(freezeRenderSnapshot(frozen)).toBe(frozen)
    mutable.nodes[0].position.x = 100
    expect(renderer.pick({ x: 150, y: 100 }, frozen)?.type).toBe('node')
    expect(renderer.pick({ x: 150, y: 100 }, mutable)?.type).not.toBe('node')
    mutable.nodes[0].position.x = 0
    expect(renderer.pick({ x: 150, y: 100 }, mutable)?.type).toBe('node')
    expect(Object.isFrozen(frozen.nodes[0].position)).toBe(true)
    expect(Object.isFrozen(mutable.nodes[0].position)).toBe(false)
  })

  it('keeps a diamond whose mitered stroke reaches into the viewport', () => {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = createSnapshot()
    renderer.render(
      freezeRenderSnapshot({
        ...base,
        nodes: [
          {
            ...base.nodes[0],
            position: { x: -91, y: 0 },
            style: { ...base.nodes[0].style, shape: 'diamond', strokeWidth: 20 }
          }
        ],
        edges: [],
        labels: []
      })
    )
    expect(context.commands).toContainEqual({ type: 'stroke' })
    renderer.destroy()
  })

  it('culls offscreen shapes while keeping visible labels of offscreen owners and releases on unmount', () => {
    const context = new FakeCanvasContext()
    const canvas = new FakeCanvas(context)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(new FakeContainer(canvas) as unknown as HTMLElement)
    const base = createSnapshot()
    const snapshot = freezeRenderSnapshot({
      ...base,
      nodes: [{ ...base.nodes[0], position: { x: 10000, y: 10000 } }],
      edges: [],
      labels: [{ ...base.labels[0], layoutCenter: { x: 0, y: 0 } }]
    })
    renderer.render(snapshot)
    expect(context.commands.some((command) => command.type === 'arc')).toBe(
      false
    )
    expect(context.commands).toContainEqual({
      type: 'fillText',
      text: 'Alpha',
      x: 150,
      y: 100
    })
    renderer.unmount()
    expect(renderer.pick({ x: 150, y: 100 })?.type).toBe('canvas')
  })
})

it('measures and draws placement-mode labels at reported centers and releases the report', () => {
  const context = new FakeCanvasContext()
  context.measureText = () =>
    ({
      width: 100,
      actualBoundingBoxLeft: 60,
      actualBoundingBoxRight: 60,
      actualBoundingBoxAscent: 10,
      actualBoundingBoxDescent: 9
    }) as TextMetrics
  const renderer = new CanvasGraphRenderer({
    pixelRatio: () => 1,
    labels: { mode: 'placement', maxPlacementMs: 1000 }
  })
  renderer.mount(
    new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
  )
  const base = createSnapshot()
  renderer.render({ ...base, edges: [], labels: [base.labels[0]] })
  const placement = renderer.getLabelPlacements()!.placements[0]
  expect(placement.status).toBe('placed')
  expect(
    placement.bounds!.right - placement.bounds!.left
  ).toBeGreaterThanOrEqual(123)
  expect(context.commands).toContainEqual({
    type: 'fillText',
    text: 'Alpha',
    x: placement.screenCenter!.x,
    y: placement.screenCenter!.y
  })
  renderer.render({
    ...base,
    viewport: { ...base.viewport, zoom: 1 },
    edges: [],
    labels: [base.labels[0]]
  })
  expect(renderer.getLabelPlacements()!.placements[0].worldCenter).not.toEqual(
    placement.worldCenter
  )
  renderer.unmount()
  expect(renderer.getLabelPlacements()).toBeNull()
})

it('places labels once more when a slow frame ran out of time', () => {
  vi.useFakeTimers()
  let now = 0
  let step = 20
  const clock = vi
    .spyOn(performance, 'now')
    .mockImplementation(() => (now += step))
  try {
    const context = new FakeCanvasContext()
    const renderer = new CanvasGraphRenderer({ labels: { mode: 'placement' } })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = createSnapshot()
    const render = vi.fn(() => renderer.render(snapshot))
    const snapshot = { ...base, edges: [], labels: [base.labels[0]!] }
    renderer.setInvalidationHandler(render)

    renderer.render(snapshot)
    expect(renderer.getLabelPlacements()!.exhausted).toBe('time')
    // Too slow for the 12 ms of a frame, fast enough for the second attempt.
    step = 5
    vi.advanceTimersByTime(1000)
    expect(render).toHaveBeenCalledOnce()
    expect(renderer.getLabelPlacements()!.placements[0]!.status).toBe('placed')

    // A graph that never fits the time does not repaint forever.
    step = 1000
    renderer.render(snapshot)
    vi.advanceTimersByTime(5000)
    expect(render).toHaveBeenCalledTimes(2)

    renderer.render(snapshot)
    renderer.destroy()
    vi.advanceTimersByTime(1000)
    expect(render).toHaveBeenCalledTimes(2)
  } finally {
    clock.mockRestore()
    vi.useRealTimers()
  }
})

describe('web fonts that arrive late', () => {
  const setup = (options = {}) => {
    const context = new FakeCanvasContext()
    const container = new FakeContainer(new FakeCanvas(context))
    const fonts = new EventTarget()
    Object.assign(container.ownerDocument, { fonts })
    const renderer = new CanvasGraphRenderer(options)
    const redraw = vi.fn()
    renderer.mount(container as unknown as HTMLElement)
    renderer.setInvalidationHandler(redraw)
    const snapshot = createSnapshot()
    const labels = snapshot.labels.map((label) => ({
      ...label,
      style: { ...label.style, fontFamily: '"Late Font", sans-serif' }
    }))
    renderer.render({ ...snapshot, labels })
    redraw.mockClear()
    const load = (...families: string[]) =>
      fonts.dispatchEvent(
        Object.assign(new Event('loadingdone'), {
          fontfaces: families.map((family) => ({ family }))
        })
      )
    return {
      context,
      renderer,
      redraw,
      load,
      snapshot: { ...snapshot, labels }
    }
  }

  it('measures again and asks for one frame', () => {
    const { context, renderer, redraw, load, snapshot } = setup()
    const measure = vi.spyOn(context, 'measureText')
    renderer.render(snapshot)
    expect(measure).not.toHaveBeenCalled()
    load('Other Font')
    load()
    expect(redraw).not.toHaveBeenCalled()
    // Firefox keeps the quotes, and several styles can arrive at once.
    load('"Late Font"', '"Late Font"')
    expect(redraw).toHaveBeenCalledOnce()
    renderer.render(snapshot)
    expect(measure).toHaveBeenCalled()
  })

  it('redraws custom visuals for any font, and nothing after unmount', () => {
    const { renderer, redraw, load } = setup({
      visuals: { node: () => undefined }
    })
    load('Other Font')
    expect(redraw).toHaveBeenCalledOnce()
    renderer.unmount()
    load('Late Font')
    expect(redraw).toHaveBeenCalledOnce()
  })
})

it('clears placement reports and restores Canvas state when text measurement fails', () => {
  const context = new FakeCanvasContext()
  const renderer = new CanvasGraphRenderer({
    labels: { mode: 'placement', maxPlacementMs: 1000 }
  })
  renderer.mount(
    new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
  )
  renderer.render(createSnapshot())
  expect(renderer.getLabelPlacements()).not.toBeNull()
  renderer.setInvalidationHandler(() => {})
  renderer.invalidateLabels()
  context.measureText = () => {
    throw new Error('metrics unavailable')
  }
  expect(() => renderer.render(createSnapshot())).toThrow('metrics unavailable')
  expect(renderer.getLabelPlacements()).toBeNull()
  expect(context.commands.at(-1)).toEqual({ type: 'restore' })
})

it.each(['automatic', 'placement'] as const)(
  'applies LOD before %s measurement and preserves picking',
  (mode) => {
    const context = new FakeCanvasContext()
    const measure = vi.spyOn(context, 'measureText')
    const renderer = new CanvasGraphRenderer({
      pixelRatio: () => 1,
      labels: { mode, minZoom: 0, maxPlacementMs: 1000 }
    })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = createSnapshot()
    const detail = resolveDisplayDetail(
      { mode: 'structure-only', hideArrows: true },
      { zoom: 2, visibleNodeCount: 1, visibleEdgeCount: 1 }
    )
    renderer.render({ ...base, displayDetail: detail })
    expect(measure).not.toHaveBeenCalled()
    expect(
      context.commands.filter((command) => command.type === 'fillText')
    ).toHaveLength(0)
    expect(
      context.commands.filter((command) => command.type === 'closePath')
    ).toHaveLength(0)
    expect(renderer.pick({ x: 150, y: 100 })?.type).toBe('node')
    expect(base.edges[0].directed).toBe(true)
    renderer.render(base)
    expect(measure).toHaveBeenCalled()
    expect(
      context.commands.some((command) => command.type === 'fillText')
    ).toBe(true)
    renderer.destroy()
  }
)

it('minimal retains direct interaction labels but does not exempt neighborhood highlights', () => {
  const base = createSnapshot()
  const displayDetail = resolveDisplayDetail(
    { mode: 'minimal' },
    { zoom: 2, visibleNodeCount: 1, visibleEdgeCount: 1 }
  )
  expect(
    resolveVisibleLabelIds(
      {
        ...base,
        displayDetail,
        interaction: {
          ...base.interaction,
          highlightedNodeIds: ['a'],
          highlightedEdgeIds: ['ab']
        }
      },
      { mode: 'all' }
    )
  ).toEqual([])
  for (const state of [
    { selectedNodeIds: ['a'] },
    { focusedNodeId: 'a' },
    { hoveredNodeId: 'a' },
    { draggingNodeId: 'a' }
  ])
    expect(
      resolveVisibleLabelIds(
        {
          ...base,
          displayDetail,
          interaction: { ...base.interaction, ...state }
        },
        { mode: 'all' }
      )
    ).toEqual(['node:a:label'])
  expect(
    resolveVisibleLabelIds(
      {
        ...base,
        displayDetail,
        interaction: { ...base.interaction, selectedEdgeIds: ['ab'] }
      },
      { mode: 'all' }
    )
  ).toEqual(['edge:ab:label'])
})

it('draws layer stages in registration order with world transforms and mounted cleanup', () => {
  const context = new FakeCanvasContext()
  const container = new FakeContainer(new FakeCanvas(context))
  const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
  const calls: string[] = []
  const signals: AbortSignal[] = []
  const background = renderer.addLayer({
    id: 'background',
    type: 'canvas',
    order: 'background',
    coordinates: 'world',
    mount(scope) {
      signals.push(scope.signal)
      calls.push('mount')
      scope.onCleanup(() => calls.push('cleanup'))
    },
    draw(canvas) {
      canvas.fillText('background', 0, 0)
    },
    dispose() {
      calls.push('dispose')
    }
  })
  renderer.addLayer({
    id: 'underlay',
    type: 'canvas',
    order: 'underlay',
    draw(canvas) {
      canvas.fillText('underlay', 0, 0)
    }
  })
  renderer.addLayer({
    id: 'overlay1',
    type: 'canvas',
    draw(canvas) {
      canvas.fillText('overlay1', 0, 0)
    }
  })
  renderer.addLayer({
    id: 'overlay2',
    type: 'canvas',
    draw(canvas) {
      canvas.fillText('overlay2', 0, 0)
    }
  })
  renderer.mount(container as unknown as HTMLElement)
  renderer.render(createSnapshot())
  const text = context.commands
    .filter((command) => command.type === 'fillText')
    .map((command) => command.text)
  expect(text).toEqual([
    'background',
    'underlay',
    'Alpha',
    'connects',
    'overlay1',
    'overlay2'
  ])
  expect(
    context.commands.find((command) => command.type === 'transform')
  ).toEqual({ type: 'transform', values: [2, 0, 0, 2, 150, 100] })
  const backgroundIndex = context.commands.findIndex(
    (command) => command.type === 'fillText' && command.text === 'background'
  )
  const underlayIndex = context.commands.findIndex(
    (command) => command.type === 'fillText' && command.text === 'underlay'
  )
  expect(
    context.commands
      .slice(backgroundIndex, underlayIndex)
      .some((command) => command.type === 'stroke')
  ).toBe(true)
  expect(renderer.exportImage().omittedLayerIds).toBeUndefined()
  background.disable()
  background.disable()
  expect(signals[0].aborted).toBe(true)
  background.enable()
  renderer.render(createSnapshot())
  renderer.unmount()
  expect(container.children).toHaveLength(0)
  renderer.mount(container as unknown as HTMLElement)
  renderer.render(createSnapshot())
  renderer.destroy()
  renderer.destroy()
  expect(calls).toEqual([
    'mount',
    'cleanup',
    'mount',
    'cleanup',
    'mount',
    'cleanup',
    'dispose'
  ])
  expect(signals.every((signal) => signal.aborted)).toBe(true)
  expect(background.disposed).toBe(true)
  expect(() => background.enable()).toThrow('disposed')
})

it('rolls back failed layer mount, restores draw context on failure and cleans siblings', () => {
  const context = new FakeCanvasContext()
  const container = new FakeContainer(new FakeCanvas(context))
  const renderer = new CanvasGraphRenderer()
  const cleaned = vi.fn()
  const failing = renderer.addLayer({
    id: 'failed',
    type: 'canvas',
    mount(scope) {
      scope.onCleanup(cleaned)
      throw new Error('mount failed')
    },
    draw() {}
  })
  renderer.mount(container as unknown as HTMLElement)
  expect(() => renderer.render(createSnapshot())).toThrow('mount failed')
  expect(failing.enabled).toBe(false)
  expect(cleaned).toHaveBeenCalledOnce()
  const draw = renderer.addLayer({
    id: 'draw',
    type: 'canvas',
    draw() {
      throw new Error('draw failed')
    }
  })
  expect(() => renderer.render(createSnapshot())).toThrow('draw failed')
  expect(context.commands.slice(-3)).toEqual([
    { type: 'restore' },
    { type: 'beginPath' },
    { type: 'restore' }
  ])
  draw.dispose()
  renderer.addLayer({
    id: 'cleanup',
    type: 'canvas',
    mount(scope) {
      scope.onCleanup(() => {
        throw new Error('cleanup failed')
      })
    },
    draw() {}
  })
  renderer.addLayer({
    id: 'sibling',
    type: 'canvas',
    mount(scope) {
      scope.onCleanup(cleaned)
    },
    draw() {},
    dispose: cleaned
  })
  renderer.render(createSnapshot())
  expect(() => renderer.destroy()).toThrow('Renderer destruction failed')
  expect(container.children).toHaveLength(0)
  expect(cleaned).toHaveBeenCalledTimes(3)
})

it('coalesces direct layer invalidation and cancels queued redraws on unmount', async () => {
  const context = new FakeCanvasContext()
  const renderer = new CanvasGraphRenderer()
  renderer.mount(
    new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
  )
  renderer.render(createSnapshot())
  const draw = vi.fn()
  const layer = { id: 'later', type: 'canvas' as const, draw }
  const handle = renderer.addLayer(layer)
  expect(() => renderer.addLayer({ ...layer })).toThrow('already installed')
  expect(() => new CanvasGraphRenderer().addLayer(layer)).toThrow(
    'already installed'
  )
  handle.disable()
  handle.enable()
  await Promise.resolve()
  expect(draw).toHaveBeenCalledOnce()
  handle.disable()
  handle.enable()
  renderer.unmount()
  await Promise.resolve()
  expect(draw).toHaveBeenCalledOnce()
  renderer.destroy()
})

it('keeps a newer layer session when an older reentrant mount fails', () => {
  const context = new FakeCanvasContext()
  const renderer = new CanvasGraphRenderer()
  const cleanups: number[] = []
  let generation = 0
  const handle = renderer.addLayer({
    id: 'reentrant-layer',
    type: 'canvas',
    mount(scope) {
      const current = ++generation
      scope.onCleanup(() => cleanups.push(current))
      if (current === 1) {
        handle.disable()
        handle.enable()
        renderer.render(createSnapshot())
        throw new Error('old mount failed')
      }
    },
    draw() {}
  })
  renderer.mount(
    new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
  )
  expect(() => renderer.render(createSnapshot())).toThrow('old mount failed')
  expect(handle.enabled).toBe(true)
  expect(generation).toBe(2)
  expect(cleanups).toEqual([1])
  renderer.destroy()
  expect(cleanups).toEqual([1, 2])
})

describe('bounded Canvas label metric reuse', () => {
  const snapshot = (): RenderSnapshot => {
    const base = createSnapshot()
    return {
      ...base,
      edges: [],
      labels: [
        {
          ...base.labels[0],
          text: 'العربية\n漢字',
          style: {
            ...base.labels[0].style,
            direction: 'rtl',
            maxWidth: 48,
            lineHeight: 18
          }
        }
      ]
    }
  }
  const metrics = (text: string): TextMetrics =>
    ({
      width: Array.from(text).length * 8,
      actualBoundingBoxLeft: 9,
      actualBoundingBoxRight: Array.from(text).length * 8 + 7,
      actualBoundingBoxAscent: 14,
      actualBoundingBoxDescent: 6,
      fontBoundingBoxAscent: 16,
      fontBoundingBoxDescent: 9
    }) as TextMetrics

  it('reuses exact multiline/RTL metrics through pan, zoom and label-pick fallback', () => {
    const context = new FakeCanvasContext()
    context.measureText = vi.fn(metrics)
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = snapshot()
    renderer.render(base)
    const count = vi.mocked(context.measureText).mock.calls.length
    expect(count).toBeGreaterThan(0)
    for (const zoom of [2, 3]) {
      const next = {
        ...base,
        viewport: { ...base.viewport, center: { x: 4, y: 3 }, zoom }
      }
      renderer.render(next)
      const expected = resolveRenderLabelLayouts(
        next,
        (text) => metrics(text),
        { mode: 'all' }
      ).labels[0]
      const picked = renderer.pickLabel(expected.screenPoint)
      expect(picked?.label.bounds).toEqual({
        left: expected.screenPoint.x - expected.textLayout.width / 2,
        right: expected.screenPoint.x + expected.textLayout.width / 2,
        top: expected.screenPoint.y - expected.textLayout.height / 2,
        bottom: expected.screenPoint.y + expected.textLayout.height / 2
      })
      expect(
        renderer.pickLabel(expected.screenPoint, { ...next })?.label.bounds
      ).toEqual(picked?.label.bounds)
      expect(context.direction).toBe('rtl')
      expect(context.measureText).toHaveBeenCalledTimes(count)
    }
    renderer.destroy()
  })

  it('clears font metrics before a public invalidation scheduler throws', () => {
    const context = new FakeCanvasContext(),
      renderer = new CanvasGraphRenderer()
    context.measureText = vi.fn(metrics)
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = snapshot()
    renderer.render(base)
    const previous = vi.mocked(context.measureText).mock.calls.length
    renderer.setInvalidationHandler(() => {
      throw Error('scheduler failed')
    })
    expect(() => renderer.invalidateLabels()).toThrow('scheduler failed')
    renderer.setInvalidationHandler(null)
    renderer.render(base)
    expect(context.measureText).toHaveBeenCalledTimes(previous * 2)
    renderer.destroy()
  })

  it('isolates detached bitmap/SVG metrics and keeps live picks/reports unchanged on export failure', () => {
    const live = new FakeCanvasContext(),
      renderer = new CanvasGraphRenderer({
        labels: { mode: 'placement', maxPlacementMs: 1000 }
      })
    live.measureText = vi.fn(metrics)
    const container = new FakeContainer(new FakeCanvas(live))
    renderer.mount(container as unknown as HTMLElement)
    const base = snapshot()
    renderer.render(base)
    const calls = vi.mocked(live.measureText).mock.calls.length
    const report = renderer.getLabelPlacements()
    const point = report!.placements.find(
      (item) => item.status === 'placed'
    )!.screenCenter!
    const picked = renderer.pickLabel(point)
    const detached: FakeCanvasContext[] = []
    container.ownerDocument.createElement = () => {
      const context = new FakeCanvasContext()
      context.measureText = vi.fn(metrics)
      detached.push(context)
      return new FakeCanvas(context)
    }
    const svg = renderer.exportSvg({ scope: 'graph' })
    expect(svg.svg).toContain('direction="rtl"')
    renderer.exportImage({ scope: 'graph' })
    expect(() =>
      renderer.exportSvg({ scope: 'graph', maxElements: 1 })
    ).toThrow()
    const again = renderer.exportSvg({ scope: 'graph' })
    expect(again.svg).toBe(svg.svg)
    expect(detached).toHaveLength(4)
    for (const context of detached)
      expect(context.measureText).toHaveBeenCalledTimes(calls)
    expect(renderer.getLabelPlacements()).toBe(report)
    expect(renderer.pickLabel(point)?.label.bounds).toEqual(
      picked?.label.bounds
    )
    renderer.render(base)
    expect(live.measureText).toHaveBeenCalledTimes(calls)
    renderer.destroy()
  })

  it('drops live metrics during failed layer unmount and measures the new mount again', () => {
    const context = new FakeCanvasContext(),
      renderer = new CanvasGraphRenderer()
    context.measureText = vi.fn(metrics)
    let fail = true
    renderer.addLayer({
      id: 'failed-cleanup',
      type: 'canvas',
      mount(scope) {
        scope.onCleanup(() => {
          if (fail) {
            fail = false
            throw Error('cleanup failed')
          }
        })
      },
      draw() {}
    })
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    const base = snapshot()
    renderer.render(base)
    const calls = vi.mocked(context.measureText).mock.calls.length
    expect(() => renderer.unmount()).toThrow('Renderer unmount failed')
    renderer.mount(
      new FakeContainer(new FakeCanvas(context)) as unknown as HTMLElement
    )
    renderer.render(base)
    expect(context.measureText).toHaveBeenCalledTimes(calls * 2)
    renderer.destroy()
  })
})

function createSnapshot(): RenderSnapshot {
  const viewport = createViewport({
    width: 300,
    height: 200,
    center: { x: 0, y: 0 },
    zoom: 2
  })

  return {
    viewport,
    nodes: [
      {
        id: 'a',
        key: 'a',
        position: { x: 0, y: 0 },
        radius: 10,
        size: { width: 20, height: 20 },
        label: 'Alpha',
        attributes: {},
        needsLayout: false,
        style: {
          ...DEFAULT_RENDER_THEME.node,
          radius: 10
        }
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
        sourcePoint: { x: -10, y: 0 },
        targetPoint: { x: 10, y: 0 },
        label: 'connects',
        attributes: {},
        directed: true,
        style: DEFAULT_RENDER_THEME.edge
      }
    ],
    labels: [
      {
        id: 'node:a:label',
        ownerType: 'node',
        ownerId: 'a',
        ownerKey: 'a',
        text: 'Alpha',
        position: { x: 0, y: 0 },
        style: DEFAULT_RENDER_THEME.label
      },
      {
        id: 'edge:ab:label',
        ownerType: 'edge',
        ownerId: 'ab',
        ownerKey: 'ab',
        text: 'connects',
        position: { x: 0, y: 0 },
        style: DEFAULT_RENDER_THEME.label
      }
    ],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    version: 1
  }
}
