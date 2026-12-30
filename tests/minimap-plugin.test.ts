import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  installGraphExtension,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createMinimapPlugin,
  type MinimapAppearance
} from '@graphspotlight/layer-minimap'
import {
  createCanvasImageCache,
  createCanvasImageVisual,
  createViewport,
  type LoadedCanvasImage
} from '@graphspotlight/renderer'
import { CanvasLayerRuntime } from '../packages/renderer/src/layers.js'

class Element extends EventTarget {
  style: Record<string, string> = { position: '' }
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  children: Element[] = []
  parent: Element | null = null
  textContent = ''
  id = ''
  width = 200
  height = 140
  clientWidth = 600
  clientHeight = 400
  private captures = new Set<number>()
  readonly paints: { op: string; color: string; lineWidth?: number }[] = []
  readonly context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    save: vi.fn(),
    restore: vi.fn(),
    transform: vi.fn(),
    rect: vi.fn<(...args: unknown[]) => void>(),
    ellipse: vi.fn<(...args: unknown[]) => void>(),
    roundRect: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    drawImage: vi.fn<(...args: unknown[]) => void>(),

    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(() =>
      this.paints.push({ op: 'fillRect', color: this.context.fillStyle })
    ),
    strokeRect: vi.fn<(...args: unknown[]) => void>(() =>
      this.paints.push({
        op: 'strokeRect',
        color: this.context.strokeStyle,
        lineWidth: this.context.lineWidth
      })
    ),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(() =>
      this.paints.push({
        op: 'stroke',
        color: this.context.strokeStyle,
        lineWidth: this.context.lineWidth
      })
    ),
    arc: vi.fn<(...args: unknown[]) => void>(),
    fill: vi.fn(() =>
      this.paints.push({ op: 'fill', color: this.context.fillStyle })
    )
  }
  constructor(
    readonly tagName: string,
    readonly ownerDocument: DocumentMock
  ) {
    super()
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  append(...children: Element[]) {
    for (const child of children) {
      this.children.push(child)
      child.parent = this
    }
  }
  appendChild(child: Element) {
    this.append(child)
  }
  contains(other: Element): boolean {
    return all(this).includes(other)
  }
  remove() {
    if (this.parent !== null)
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = null
  }
  getContext() {
    return this.context
  }
  focusOptions: FocusOptions | undefined
  focus(options?: FocusOptions) {
    this.focusOptions = options
    this.ownerDocument.activeElement = this
  }
  setPointerCapture(id: number) {
    this.captures.add(id)
  }
  releasePointerCapture(id: number) {
    this.captures.delete(id)
  }
  hasPointerCapture(id: number) {
    return this.captures.has(id)
  }
  getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      width: Number.parseFloat(this.style.width) || 200,
      height: Number.parseFloat(this.style.height) || 140
    }
  }
}
class DocumentMock {
  activeElement: Element | null = null
  defaultView = {
    devicePixelRatio: 1,
    getComputedStyle: () => ({ position: 'relative' })
  }
  createElement(name: string) {
    return new Element(name, this)
  }
}
function all(root: Element): Element[] {
  return [root, ...root.children.flatMap(all)]
}
function dispatch(
  target: Element,
  type: string,
  properties: Record<string, unknown> = {}
) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, properties)
  target.dispatchEvent(event)
  return event
}
function setup(
  external: boolean | Element = false,
  appearance?: MinimapAppearance
) {
  const document =
      external instanceof Element ? external.ownerDocument : new DocumentMock(),
    host = document.createElement('div')
  const invalidated = vi.fn()
  const runtime = new CanvasLayerRuntime(invalidated)
  const externalContainer =
    external === true ? document.createElement('aside') : external || undefined
  const preserved = document.createElement('span')
  if (external === true) externalContainer?.append(preserved)
  const renderer: GraphEngineRenderer = {
    mount(container) {
      runtime.mount(container)
    },
    unmount() {
      runtime.unmount()
    },
    destroy() {
      runtime.destroy()
    },
    resize: vi.fn(),
    render(snapshot) {
      runtime.drawHtml(snapshot)
    },
    pick: () => null
  }
  let frame: (() => void) | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    },
    renderer,
    viewport: createViewport({
      width: 600,
      height: 400,
      zoom: 10,
      maxZoom: 20
    }),
    resizeObserverFactory: null,
    renderScheduler: {
      schedule: (next) => {
        frame = next
        return 1
      },
      cancel: () => {
        frame = undefined
      }
    }
  })
  const plugin = createMinimapPlugin({
    renderer: { addLayer: (layer) => runtime.add(layer) },
    label: 'Dependency overview',
    appearance,
    container: externalContainer as unknown as HTMLElement | undefined
  })
  const handle = installGraphExtension(engine, plugin)
  engine.mount(host as unknown as HTMLElement)
  engine.render()
  const canvas = () =>
    all(externalContainer ?? host).find(
      (element) => element.tagName === 'canvas'
    )!
  return {
    engine,
    handle,
    host,
    canvas,
    runtime,
    externalContainer,
    preserved,
    plugin,
    invalidated,
    flushFrame: () => {
      const next = frame
      frame = undefined
      next?.()
    }
  }
}
describe('scoped minimap plugin', () => {
  it('takes at most about a third of the width of a phone', () => {
    const { engine, canvas } = setup()
    expect([canvas().style.width, canvas().style.height]).toEqual([
      '200px',
      '140px'
    ])
    engine.setViewport({ width: 350, height: 460 })
    engine.render()
    expect([canvas().style.width, canvas().style.height]).toEqual([
      '122px',
      '85px'
    ])
  })

  it('keeps its size next to the graph', () => {
    const { engine, canvas } = setup(true)
    engine.setViewport({ width: 350, height: 460 })
    engine.render()
    expect(canvas().style.width).toBe('200px')
  })

  it('disposes the old handle and attaches a new engine in the same app container', () => {
    const old = setup(true)
    const container = old.externalContainer!
    const retiredCanvas = old.canvas()
    let current: ReturnType<typeof setup> | undefined
    try {
      retiredCanvas.focus()
      expect(container.ownerDocument.activeElement).toBe(retiredCanvas)
      old.handle.dispose()
      expect(container.children).toEqual([old.preserved])
      // The app owns focus transfer while selecting another graph.
      old.preserved.focus()
      current = setup(container)
      const nextCanvas = current.canvas()
      expect(nextCanvas).not.toBe(retiredCanvas)
      expect(container.ownerDocument.activeElement).toBe(old.preserved)
      expect(
        all(container).filter((entry) => entry.tagName === 'canvas')
      ).toEqual([nextCanvas])

      const oldCenter = old.engine.getViewport().center
      const newCenter = current.engine.getViewport().center
      expect(
        dispatch(retiredCanvas, 'keydown', { key: 'ArrowRight' })
          .defaultPrevented
      ).toBe(false)
      expect(current.engine.getViewport().center).toEqual(newCenter)
      expect(
        dispatch(nextCanvas, 'keydown', { key: 'ArrowRight' }).defaultPrevented
      ).toBe(true)
      expect(current.engine.getViewport().center.x).toBeGreaterThan(newCenter.x)
      expect(old.engine.getViewport().center).toEqual(oldCenter)
      current.handle.dispose()
      expect(container.children).toEqual([old.preserved])
    } finally {
      current?.engine.destroy()
      old.engine.destroy()
    }
  })

  it('retains the default point size, colors and edge/viewport widths', () => {
    const { engine, canvas } = setup()
    const surface = canvas()
    expect(surface.context.arc.mock.calls).toEqual(
      Array.from({ length: 4 }, () => [
        expect.any(Number),
        70,
        2.5,
        0,
        Math.PI * 2
      ])
    )
    expect(surface.paints.slice(-6)).toEqual([
      { op: 'fillRect', color: '#f8fafc' },
      { op: 'stroke', color: '#94a3b8', lineWidth: 1 },
      { op: 'fill', color: '#0f766e' },
      { op: 'fill', color: '#0f766e' },
      { op: 'fillRect', color: 'rgba(37,99,235,0.12)' },
      { op: 'strokeRect', color: '#1d4ed8', lineWidth: 2 }
    ])
    expect(surface.parent?.style.cssText).toContain(
      'background:#fff;color:#172033'
    )
    engine.destroy()
  })

  it('switches and resets panel, button and canvas colors on the same layer', () => {
    const { engine, plugin, invalidated, canvas } = setup()
    const surface = canvas()
    const palette = {
      panelBackground: '#111111',
      panelBorder: '#222222',
      panelText: '#ededed',
      buttonBackground: '#333333',
      buttonBorder: '#444444',
      buttonText: '#ffffff',
      background: '#101820',
      nodeFill: '#00ffaa',
      edgeStroke: '#ffaa00',
      viewportFill: '#22334444',
      viewportStroke: '#4080ff'
    }
    invalidated.mockClear()
    plugin.setAppearance({ palette })
    expect(invalidated).toHaveBeenCalledTimes(1)
    engine.render()
    expect(canvas()).toBe(surface)
    expect(surface.parent?.style).toMatchObject({
      backgroundColor: palette.panelBackground,
      color: palette.panelText,
      borderColor: palette.panelBorder
    })
    expect(
      all(surface.parent!).find(({ tagName }) => tagName === 'button')?.style
    ).toMatchObject({
      backgroundColor: palette.buttonBackground,
      color: palette.buttonText,
      borderColor: palette.buttonBorder
    })
    expect(surface.paints.slice(-6).map(({ color }) => color)).toEqual([
      palette.background,
      palette.edgeStroke,
      palette.nodeFill,
      palette.nodeFill,
      palette.viewportFill,
      palette.viewportStroke
    ])
    plugin.setAppearance({})
    engine.render()
    expect(canvas()).toBe(surface)
    expect(surface.parent?.style.backgroundColor).toBe('#fff')
    expect(surface.paints.slice(-6)[0].color).toBe('#f8fafc')
    engine.destroy()
  })

  it('paints minimum-sized graph shapes and reuses content on camera-only movement', () => {
    const nodeStyle = vi.fn((node: { id: unknown }) =>
      node.id === 'a' ? { fill: '#aa2288', shape: 'rectangle' as const } : null
    )
    const { engine, canvas, flushFrame } = setup(false, {
      nodeMode: 'graph',
      minNodeSize: 26,
      nodeStyle
    })
    const surface = canvas()
    const bitmap = surface.context.drawImage.mock.calls.at(-1)?.[0] as Element
    expect(bitmap.context.rect).toHaveBeenCalledWith(
      expect.any(Number),
      57,
      26,
      26
    )
    expect(bitmap.context.ellipse).toHaveBeenCalledWith(
      expect.any(Number),
      70,
      13,
      13,
      0,
      0,
      Math.PI * 2
    )
    expect(bitmap.paints).toContainEqual({ op: 'fill', color: '#aa2288' })
    expect(nodeStyle).toHaveBeenCalledTimes(2)
    const previousViewport = surface.context.strokeRect.mock.calls.at(-1)
    engine.setViewport({ center: { x: 20, y: 0 } })
    flushFrame()
    expect(nodeStyle).toHaveBeenCalledTimes(2)
    expect(surface.context.strokeRect.mock.calls.at(-1)).not.toEqual(
      previousViewport
    )
    const previousBody = bitmap.context.rect.mock.calls.at(-1)
    engine.updateNodePosition('a', { x: -100, y: 40 })
    engine.render()
    expect(nodeStyle).toHaveBeenCalledTimes(4)
    expect(bitmap.context.rect.mock.calls.at(-1)).not.toEqual(previousBody)
    engine.destroy()
  })

  it('uses the measured threshold and redraws on image failure/success only while mounted', async () => {
    type Load = {
      resolve: (asset: LoadedCanvasImage) => void
      reject: (error: Error) => void
    }
    const loads = new Map<string, Load>()
    const cache = createCanvasImageCache({
      load: (url) =>
        new Promise((resolve, reject) => loads.set(url, { resolve, reject }))
    })
    const good = cache.acquire('/good.png'),
      bad = cache.acquire('/bad.png')
    const visual = createCanvasImageVisual(good, { width: 8, height: 8 })
    const nodeVisual = vi.fn(() => visual)
    const { engine, plugin, handle, canvas, invalidated } = setup(false, {
      nodeVisual,
      minCustomNodeSize: 100,
      minNodeSize: 100,
      imageAssets: [good, bad, good]
    })
    const surface = canvas()
    expect(nodeVisual).not.toHaveBeenCalled()
    plugin.setAppearance({
      nodeVisual,
      minCustomNodeSize: 0,
      imageAssets: [good, bad, good]
    })
    engine.render()
    const bitmap = surface.context.drawImage.mock.calls.at(-1)?.[0] as Element
    expect(nodeVisual).toHaveBeenCalledTimes(2)
    expect(bitmap.context.drawImage).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(loads.size).toBe(2))
    invalidated.mockClear()
    loads.get('/bad.png')!.reject(new Error('bad image'))
    await vi.waitFor(() => expect(bad.getState().status).toBe('error'))
    expect(invalidated).toHaveBeenCalledTimes(1)
    engine.render()
    expect(nodeVisual).toHaveBeenCalledTimes(4)
    expect(bitmap.context.drawImage).not.toHaveBeenCalled()
    invalidated.mockClear()
    loads.get('/good.png')!.resolve({
      source: {} as CanvasImageSource,
      width: 8,
      height: 8,
      exportReady: true
    })
    await vi.waitFor(() => expect(good.getState().status).toBe('ready'))
    expect(invalidated).toHaveBeenCalledTimes(1)
    engine.render()
    expect(bitmap.context.drawImage).toHaveBeenCalledTimes(2)
    handle.disable()
    invalidated.mockClear()
    bad.retry()
    plugin.invalidate()
    expect(invalidated).not.toHaveBeenCalled()
    expect(good.getState().status).toBe('ready')
    engine.destroy()
    cache.dispose()
  })
  it('cleans unmount/remount sessions and records the HTML export omission', () => {
    const { engine, handle, canvas, runtime } = setup(),
      first = canvas()
    expect(runtime.omittedLayerIds()).toEqual(['graphora-minimap:surface'])
    engine.unmount()
    expect(runtime.omittedLayerIds()).toEqual([])
    const center = engine.getViewport().center
    dispatch(first, 'keydown', { key: 'ArrowRight' })
    expect(engine.getViewport().center).toEqual(center)
    const host = first.ownerDocument.createElement('div')
    engine.mount(host as unknown as HTMLElement)
    engine.render()
    expect(
      all(host).filter((element) => element.tagName === 'canvas')
    ).toHaveLength(1)
    handle.dispose()
    engine.destroy()
  })
  it('removes only its own panel from an application-owned external container', () => {
    const { engine, handle, canvas, externalContainer, preserved } = setup(true)
    expect(canvas().attributes.get('aria-describedby')).toMatch(
      /graphora-minimap-instructions-/
    )
    expect(externalContainer!.children).toHaveLength(2)
    handle.disable()
    expect(externalContainer!.children).toEqual([preserved])
    handle.enable()
    engine.render()
    expect(externalContainer!.children).toHaveLength(2)
    engine.destroy()
    expect(externalContainer!.children).toEqual([preserved])
  })
  it('keeps the place of a compact panel free until the first frame', () => {
    const { engine, host, runtime } = setup()
    const container = host.ownerDocument.createElement('aside')
    const install = () =>
      installGraphExtension(
        engine,
        createMinimapPlugin({
          id: 'compact',
          renderer: { addLayer: (layer) => runtime.add(layer) },
          container: container as unknown as HTMLElement,
          width: 180,
          height: 120,
          compact: true
        })
      )
    const isPanel = () => container.children[0]!.dataset.graphoraMinimap
    const early = install()
    expect(container.children).toHaveLength(1)
    expect(isPanel()).toBeUndefined()
    expect(container.children[0]!.style.cssText).toContain(
      'visibility:hidden;width:194px;height:134px'
    )
    early.dispose()
    expect(container.children).toHaveLength(0)
    const shown = install()
    engine.render()
    expect(container.children).toHaveLength(1)
    expect(isPanel()).toBe('compact')
    shown.dispose()
    expect(container.children).toHaveLength(0)
    engine.destroy()
  })
  it('draws a large new graph in the frame after the graph itself', () => {
    const { engine, handle, canvas, flushFrame } = setup()
    const frames: (() => void)[] = []
    Object.assign(
      (canvas().ownerDocument as unknown as DocumentMock).defaultView,
      { requestAnimationFrame: (next: () => void) => frames.push(next) }
    )
    const load = (count: number) => {
      engine.loadGraph({
        nodes: Array.from({ length: count }, (_, id) => ({
          id,
          position: { x: id % 50, y: Math.floor(id / 50) }
        }))
      })
      engine.render()
    }
    load(20)
    expect(canvas().dataset.nodeCount).toBe('20')
    load(3_000)
    load(3_001)
    expect(canvas().dataset.nodeCount).toBe('20')
    expect(frames).toHaveLength(1)
    frames.pop()!()
    expect(canvas().dataset.nodeCount).toBe('3001')
    // Only the camera moved.
    engine.setViewport({ center: { x: 5, y: 5 } })
    flushFrame()
    expect(frames).toHaveLength(0)
    load(3_000)
    handle.dispose()
    expect(() => frames.pop()!()).not.toThrow()
    engine.destroy()
  })
  it('draws visible snapshots and responds to keyboard, pointer navigation and resize', () => {
    const { engine, handle, host, canvas } = setup(),
      surface = canvas()
    expect(surface.context.arc).toHaveBeenCalledTimes(4) // initial mount + current update
    expect(surface.dataset.nodeCount).toBe('2')
    expect(surface.attributes.get('aria-label')).toBe(
      'Dependency overview navigation'
    )
    const version = engine.snapshot().version
    dispatch(surface, 'keydown', { key: 'ArrowRight', shiftKey: false })
    expect(engine.getViewport().center.x).toBe(6)
    engine.render()
    dispatch(surface, 'pointerdown', {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 185,
      clientY: 70
    })
    expect(engine.getViewport().center.x).toBeGreaterThan(50)
    // Scrolling the page would move the overview away under the pointer.
    expect(surface.focusOptions).toEqual({ preventScroll: true })
    dispatch(surface, 'pointermove', {
      pointerId: 1,
      clientX: 190,
      clientY: 70
    })
    dispatch(surface, 'pointerup', { pointerId: 1 })
    expect(surface.hasPointerCapture(1)).toBe(false)
    engine.resize({ width: 320, height: 240 })
    engine.render()
    expect(surface.width).toBe(112)
    expect(engine.snapshot().version).toBe(version)
    handle.dispose()
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
    engine.destroy()
  })
  it('cleans listeners/capture across disable-enable and engine destruction', () => {
    const { engine, handle, host, canvas } = setup(),
      first = canvas()
    dispatch(first, 'pointerdown', {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 180,
      clientY: 70
    })
    handle.disable()
    const center = engine.getViewport().center
    expect(first.hasPointerCapture(1)).toBe(false)
    dispatch(first, 'keydown', { key: 'ArrowRight' })
    dispatch(first, 'pointermove', { pointerId: 1, clientX: 190, clientY: 70 })
    expect(engine.getViewport().center).toEqual(center)
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
    handle.enable()
    engine.render()
    expect(canvas()).not.toBe(first)
    engine.destroy()
    expect(handle.disposed).toBe(true)
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
  })
  it('tracks filter/group changes and leaves empty navigation inactive', () => {
    const { engine, handle, canvas } = setup()
    engine.setViewGroups({
      groups: [{ id: 'team', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['team']
    })
    engine.render()
    expect(canvas().dataset.nodeCount).toBe('1')
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: () => false }
    ])
    engine.render()
    expect(canvas().dataset.nodeCount).toBe('0')
    expect(canvas().attributes.get('aria-disabled')).toBe('true')
    const viewport = engine.getViewport()
    dispatch(canvas(), 'keydown', { key: 'ArrowRight' })
    dispatch(canvas(), 'pointerdown', {
      pointerId: 2,
      button: 0,
      isPrimary: true,
      clientX: 100,
      clientY: 70
    })
    expect(engine.getViewport()).toBe(viewport)
    handle.dispose()
    engine.destroy()
  })
})
