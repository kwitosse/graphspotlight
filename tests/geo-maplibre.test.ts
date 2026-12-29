import { describe, it, expect, vi } from 'vitest'
import {
  createGraphEngine,
  captureSavedView,
  restoreSavedView,
  createSavedViewHistory,
  SavedViewRestoreError,
  type GraphEngineRenderScheduler
} from '@graphspotlight/engine'
import type {
  GraphRenderer,
  RenderSnapshot,
  ScreenPoint,
  GraphLayer,
  GraphLayerHandle
} from '@graphspotlight/renderer'
import { createViewport } from '@graphspotlight/renderer'
import {
  compositeOptions,
  resolveAttribution
} from '../packages/adapter-maplibre/src/maplibre-export.js'
import {
  createMapLibreAdapter,
  GeoAdapterError,
  type GeoCompositeSourceReadiness,
  type GeoInputOptions,
  type MapLibreHost,
  type GeoMapEvent
} from '@graphspotlight/adapter-maplibre/maplibre'
type Data = { longitude?: number; latitude?: number }
class Observer {
  static active = new Set<Observer>()
  callback: () => void
  constructor(callback: () => void) {
    this.callback = callback
  }
  observe() {
    Observer.active.add(this)
  }
  disconnect() {
    Observer.active.delete(this)
  }
}
class HostWindow extends EventTarget {
  ResizeObserver = Observer
  getComputedStyle(element: Element) {
    return {
      transform: 'none',
      zoom: 'normal',
      pointerEvents: element.style.pointerEvents ?? 'auto'
    }
  }
}
class Element extends EventTarget {
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  children: Element[] = []
  parent: Element | null = null
  width = 800
  height = 600
  left = 123
  top = 67
  isConnected = true
  nodeType = 1
  ownerDocument: { defaultView: HostWindow; createElement: () => Element }
  constructor(document?: Element['ownerDocument']) {
    super()
    this.ownerDocument = document ?? {
      defaultView: new HostWindow(),
      createElement: () => new Element(this.ownerDocument)
    }
  }
  get parentElement() {
    return this.parent
  }
  contains(child: Element): boolean {
    return child === this || this.children.some((node) => node.contains(child))
  }
  get clientWidth(): number {
    return this.parent?.clientWidth ?? this.width
  }
  get clientHeight(): number {
    return this.parent?.clientHeight ?? this.height
  }
  getBoundingClientRect(): {
    left: number
    top: number
    width: number
    height: number
  } {
    return (
      this.parent?.getBoundingClientRect() ?? {
        left: this.left,
        top: this.top,
        width: this.width,
        height: this.height
      }
    )
  }
  appendChild(child: Element) {
    this.children.push(child)
    child.parent = this
    return child
  }
  remove() {
    if (this.parent)
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = null
    this.isConnected = false
  }
}
class HostMap implements MapLibreHost {
  version = '6.19.0'
  container: Element
  canvas: Element
  loaded = true
  ratio = 1
  center = { lng: 0, lat: 0 }
  zoom = 3
  padding = { top: 0, right: 0, bottom: 0, left: 0 }
  savedCalls = { stop: 0, jump: 0 }
  stopHook: (() => void) | null = null
  jumpHook: (() => void) | null = null
  pitch = 0
  bearing = 0
  roll = 0
  terrain: unknown = null
  projection = 'mercator'
  copies = false
  listeners = new Map<string, Set<() => void>>()
  calls = { fit: 0, focus: 0, remove: 0, project: 0, repaint: 0 }
  projectHook: (() => void) | null = null
  constructor(container: Element) {
    this.container = container
    this.canvas = new Element(container.ownerDocument)
    this.canvas.width = container.width
    this.canvas.height = container.height
    this.canvas.left = container.left
    this.canvas.top = container.top
    this.canvas.parent = container
  }
  on(type: GeoMapEvent, listener: () => void) {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
    return { unsubscribe: () => this.off(type, listener) }
  }
  off(type: GeoMapEvent, listener: () => void) {
    this.listeners.get(type)?.delete(listener)
    return undefined
  }
  emit(type: GeoMapEvent, event?: unknown) {
    for (const listener of [...(this.listeners.get(type) ?? [])])
      Reflect.apply(listener, undefined, [event])
  }
  listenerCount() {
    return [...this.listeners.values()].reduce((n, set) => n + set.size, 0)
  }
  getContainer() {
    return this.container as unknown as HTMLElement
  }
  getCanvasContainer() {
    return this.getContainer()
  }
  getCanvas() {
    return this.canvas as unknown as HTMLCanvasElement
  }
  getCenter() {
    return this.center
  }
  getZoom() {
    return this.zoom
  }
  getMinZoom() {
    return 0
  }
  getMaxZoom() {
    return 24
  }
  getPitch() {
    return this.pitch
  }
  getBearing() {
    return this.bearing
  }
  getRoll() {
    return this.roll
  }
  getProjection() {
    return { type: this.projection }
  }
  getTerrain() {
    return this.terrain
  }
  getRenderWorldCopies() {
    return this.copies
  }
  getPixelRatio() {
    return this.ratio
  }
  getPadding() {
    return this.padding
  }
  stop() {
    this.savedCalls.stop++
    this.stopHook?.()
  }
  jumpTo(
    options: {
      center: [number, number]
      zoom: number
      padding: { top: number; right: number; bottom: number; left: number }
    },
    eventData?: { graphoraGeoModeIntent: object }
  ) {
    this.savedCalls.jump++
    this.center = { lng: options.center[0], lat: options.center[1] }
    this.zoom = options.zoom
    this.padding = { ...options.padding }
    this.jumpHook?.()
    this.emit('movestart', eventData)
    this.emit('move', eventData)
    this.emit('moveend', eventData)
    this.emit('render')
  }
  triggerRepaint() {
    this.calls.repaint++
    this.emit('render')
  }
  isStyleLoaded() {
    return this.loaded
  }
  project(p: { lng: number; lat: number }) {
    this.calls.project++
    this.projectHook?.()
    return {
      x: this.container.width / 2 + (p.lng - this.center.lng) * 10,
      y: this.container.height / 2 - (p.lat - this.center.lat) * 10
    }
  }
  unproject(p: [number, number]) {
    return {
      lng: (p[0] - this.container.width / 2) / 10 + this.center.lng,
      lat: -(p[1] - this.container.height / 2) / 10 + this.center.lat
    }
  }
  fitBounds() {
    this.calls.fit++
    this.emit('move')
    this.emit('render')
  }
  easeTo(options: { center: [number, number]; zoom?: number }) {
    this.calls.focus++
    this.center = { lng: options.center[0], lat: options.center[1] }
    if (options.zoom !== undefined) this.zoom = options.zoom
    this.emit('move')
    this.emit('render')
  }
}
class ReceiverRenderer implements GraphRenderer<Data> {
  #brand = true
  snapshots: RenderSnapshot<Data>[] = []
  frames: unknown[] = []
  unmounts = 0
  destroys = 0
  mounts = 0
  invalidator: (() => void) | null = null
  renderHook: (() => void) | null = null
  assert() {
    if (!this.#brand) throw Error('wrong receiver')
  }
  mount() {
    this.assert()
    this.mounts++
  }
  unmount() {
    this.assert()
    this.unmounts++
  }
  destroy() {
    this.assert()
    this.destroys++
  }
  resize() {
    this.assert()
  }
  render(snapshot: RenderSnapshot<Data>, frame?: unknown) {
    this.assert()
    this.snapshots.push(snapshot)
    this.frames.push(frame)
    this.renderHook?.()
  }
  setInvalidationHandler(callback: (() => void) | null) {
    this.assert()
    this.invalidator = callback
  }
  pick(
    point: ScreenPoint,
    snapshot?: RenderSnapshot<Data>
  ): ReturnType<GraphRenderer<Data>['pick']> {
    this.assert()
    const node = snapshot?.nodes.find(
      (n) =>
        Math.hypot(point.x - n.position.x, point.y - n.position.y) <= n.radius
    )
    return node
      ? {
          type: 'node' as const,
          nodeId: node.id,
          node,
          screenPoint: point,
          worldPoint: point
        }
      : null
  }
  customCapability() {
    this.assert()
    return this.snapshots.length
  }
  addLayer(
    layer: GraphLayer<Data>,
    options?: { enabled?: boolean }
  ): GraphLayerHandle {
    this.assert()
    let enabled = options?.enabled !== false,
      disposed = false
    const brand = {}
    return {
      id: layer.id,
      get enabled() {
        return enabled
      },
      get disposed() {
        return disposed
      },
      enable() {
        if (this.id !== layer.id || !brand) throw Error('receiver')
        enabled = true
      },
      disable() {
        enabled = false
      },
      dispose() {
        disposed = true
        enabled = false
      }
    }
  }
}
function clock() {
  let next = 0
  const pending = new Map<number, () => void>()
  return {
    scheduler: {
      schedule(callback: () => void) {
        const id = next++
        pending.set(id, callback)
        return id
      },
      cancel(id: unknown) {
        pending.delete(id as number)
      }
    } as GraphEngineRenderScheduler,
    flushOne() {
      const callbacks = [...pending.values()]
      pending.clear()
      for (const callback of callbacks) callback()
    },
    flush() {
      for (let i = 0; pending.size && i < 10; i++) {
        const callbacks = [...pending.values()]
        pending.clear()
        for (const callback of callbacks) callback()
      }
      if (pending.size) throw Error('unbounded frame loop')
    },
    pending
  }
}
const graph = () => ({
  nodes: [
    {
      id: 'a',
      position: { x: 1234, y: -800 },
      data: { longitude: 0, latitude: 0 }
    },
    {
      id: 'b',
      position: { x: 2345, y: 900 },
      data: { longitude: 10, latitude: 10 }
    },
    { id: 'missing', position: { x: 0, y: 0 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'am', source: 'a', target: 'missing' }
  ]
})
const savedModeOptions = () => ({
  sourceScopeId: 'services',
  providerId: 'company-map',
  styleId: 'day',
  bindingId: 'locations',
  initialCamera: {
    center: { longitude: 2, latitude: 3 },
    zoom: 4,
    padding: { top: 10, right: 20, bottom: 30, left: 40 }
  }
})
function fixture(
  options: {
    mount?: boolean
    worldPolicy?: 'single' | 'nearest'
    attach?: boolean
    loaded?: boolean
    renderer?: ReceiverRenderer
    getCompositeSourceReadiness?: (
      host: MapLibreHost
    ) => GeoCompositeSourceReadiness
    presentationLimits?: Parameters<
      typeof createMapLibreAdapter<Data>
    >[0]['presentationLimits']
    read?: (
      node: Parameters<
        Parameters<typeof createMapLibreAdapter<Data>>[0]['binding']['read']
      >[0]
    ) => unknown
  } = {}
) {
  const host = new Element(),
    map = new HostMap(host),
    target = options.renderer ?? new ReceiverRenderer(),
    read = vi.fn(options.read ?? ((node) => node.data)),
    geo = createMapLibreAdapter<Data, unknown, ReceiverRenderer>({
      binding: { id: 'locations', read },
      worldPolicy: options.worldPolicy,
      presentationLimits: options.presentationLimits,
      getCompositeSourceReadiness: options.getCompositeSourceReadiness,
      createRenderer: () => target
    }),
    timer = clock(),
    engine = createGraphEngine<Data>({
      graph: graph(),
      renderer: geo.renderer,
      resizeObserverFactory: null,
      renderScheduler: timer.scheduler,
      viewport: createViewport({ center: { x: 12, y: 34 }, zoom: 2 })
    })
  map.copies = options.worldPolicy === 'nearest'
  map.loaded = options.loaded ?? true
  const handle = options.attach === false ? null : geo.attach(engine, map)
  if (options.mount !== false) {
    engine.mount(host as unknown as HTMLElement)
    timer.flush()
  }
  return {
    host,
    map,
    target,
    read,
    geo,
    engine,
    timer,
    handle,
    close: () => {
      engine.destroy()
      geo.dispose()
    }
  }
}
describe('saved geographic mode over the existing view pipeline', () => {
  it.each(['duplicate', 'foreign'] as const)(
    'rejects reentrant %s movement even at the exact target camera',
    (change) => {
      const f = fixture(),
        bridge = f.geo.attachSavedMode(savedModeOptions())
      let entered = false
      const listener = (event?: unknown) => {
        if (
          entered ||
          !event ||
          typeof event !== 'object' ||
          !Object.hasOwn(event, 'graphoraGeoModeIntent')
        )
          return
        entered = true
        if (change === 'duplicate') f.map.emit('move', event)
        else f.map.easeTo({ center: [2, 3], zoom: 4 })
      }
      f.map.on('move', listener)
      expect(() => bridge.resetGeo()).toThrow(/superseded/)
      expect(f.map.center).toEqual({ lng: 2, lat: 3 })
      f.map.off('move', listener)
      f.close()
    }
  )

  it('rejects a tagged native move whose final parent acknowledgement is missing', () => {
    const f = fixture()
    const parentMoves = [...(f.map.listeners.get('move') ?? [])]
    const bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.jumpHook = () => {
      for (const listener of parentMoves)
        f.map.listeners.get('move')!.delete(listener)
    }
    expect(() => bridge.resetGeo()).toThrow(/native-superseded/)
    f.close()
  })

  it('rejects an additional native capability revision before its own move', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.jumpHook = () => f.map.emit('projectiontransition')
    expect(() => bridge.resetGeo()).toThrow(/superseded/)
    f.close()
  })

  it('rejects a host that applies camera values without delivering the owned move', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.jumpTo = function (options) {
      this.center = { lng: options.center[0], lat: options.center[1] }
      this.zoom = options.zoom
      this.padding = { ...options.padding }
    }
    expect(() => bridge.resetGeo()).toThrow(/move-ack-missing/)
    f.close()
  })
  it('acknowledges the parent revision when the bridge is installed before mount', () => {
    const f = fixture({ mount: false }),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    bridge.resetGeo()
    expect(f.map.center).toEqual({ lng: 2, lat: 3 })
    expect(f.map.savedCalls).toEqual({ stop: 1, jump: 1 })
    f.close()
  })
  it('validates the existing adapter surface when native canvas-container has zero layout height', () => {
    const f = fixture()
    const nativeContainer = new Element(f.host.ownerDocument)
    nativeContainer.height = 0
    f.map.getCanvasContainer = () => nativeContainer as unknown as HTMLElement
    const bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    expect(state.presentation?.codecId).toBe(bridge.codec.id)
    bridge.resetGeo()
    expect(f.map.savedCalls).toEqual({ stop: 1, jump: 1 })
    f.close()
  })
  it('restores and captures a saved map view while tiles are still loading', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    f.map.center = { lng: 1, lat: 0 }
    f.map.emit('move')
    f.map.emit('render')
    // MapLibre reports an unloaded style while any tile is pending.
    f.map.loaded = false
    restoreSavedView(f.engine, state, { presentationCodec: bridge.codec })
    expect(f.map.center).toEqual({ lng: 0, lat: 0 })
    bridge.resetGeo()
    expect(f.map.center).toEqual({ lng: 2, lat: 3 })
    // A style that was replaced has to load first.
    f.map.emit('styledataloading')
    expect(() => bridge.resetGeo()).toThrow('style-not-loaded')
    f.close()
  })
  it('leaves a newer pending Engine owner alive when a stale native command is disposed', async () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    let finish!: (value: {
      positions: {
        id: string
        key: string
        position: { x: number; y: number }
      }[]
      bounds: null
    }) => void
    let signal: AbortSignal | undefined
    let job: ReturnType<typeof f.engine.startLayout> | undefined
    f.map.stopHook = () => {
      job = f.engine.startLayout({
        name: 'newer-owner',
        capabilities: { abortSignal: true },
        run(_input, context) {
          signal = context?.signal
          return new Promise((resolve) => {
            finish = resolve
          })
        }
      })
      void job.finished.catch(() => undefined)
      bridge.dispose()
    }
    expect(() => bridge.resetGeo()).toThrow()
    expect(signal?.aborted).toBe(false)
    finish({
      positions: [{ id: 'a', key: 'a', position: { x: 77, y: 88 } }],
      bounds: null
    })
    await expect(job!.finished).resolves.toMatchObject({ appliedNodeCount: 1 })
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 77, y: 88 })
    f.close()
  })
  it('rejects a known lost context before a saved restore can enable or move the map', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    f.map.emit('webglcontextlost')
    expect(() =>
      restoreSavedView(f.engine, state, { presentationCodec: bridge.codec })
    ).toThrow(SavedViewRestoreError)
    expect(f.map.savedCalls).toEqual({ stop: 0, jump: 0 })
    bridge.setMode('topology')
    expect(() => bridge.setMode('geo')).toThrow(/context-lost/)
    expect(f.engine.snapshot().version).toBe(1)
    f.close()
  })

  it('releases motion acquired while a renderer callback disposes the bridge', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode({ ...savedModeOptions(), motion: true })
    f.timer.flush()
    const off = f.engine.onLifecycle('render:scheduled', () => bridge.dispose())
    f.map.emit('movestart')
    expect(bridge.disposed).toBe(true)
    expect(f.engine.getDiagnostics().runtime.motionOwners).toBe(0)
    off()
    f.close()
  })
  it.each(['measurements', 'style'] as const)(
    'keeps a fresh guard alive when an older %s guard is inspected',
    (change) => {
      const f = fixture(),
        bridge = f.geo.attachSavedMode(savedModeOptions())
      const a = bridge.captureWorkGuard()
      if (change === 'measurements')
        f.engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 50 }])
      else f.engine.refreshStyles()
      const b = bridge.captureWorkGuard()
      expect(a.isCurrent()).toBe(false)
      expect(b.signal.aborted).toBe(false)
      expect(b.isCurrent()).toBe(true)
      f.close()
    }
  )

  it('restores topology with an actual GeoInput-owned hover without treating cleanup as foreign', () => {
    const f = inputFixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const topology = captureSavedView(f.engine)
    const event = new Event('mousemove')
    Object.assign(event, { buttons: 0, button: 0 })
    f.map.emit('mousemove', { originalEvent: event, point: { x: 400, y: 300 } })
    expect(f.engine.getInteractionState().hoveredNodeId).toBe('a')
    f.timer.flush()
    const result = restoreSavedView(f.engine, topology, {
      presentationCodec: bridge.codec
    })
    expect(result.presentationReport).toMatchObject({ mode: 'topology' })
    expect(f.engine.getInteractionState().hoveredNodeId).toBeNull()
    expect(f.map.savedCalls).toEqual({ stop: 0, jump: 0 })
    f.close()
  })

  it.each(['dispose', 'switch'] as const)(
    'stops remaining canonical writes when bridge %s occurs inside the source restore phase',
    (action) => {
      const f = fixture(),
        bridge = f.geo.attachSavedMode(savedModeOptions())
      const state = captureSavedView(f.engine)
      f.engine.store.updateNodePosition('a', { x: 99, y: 100 })
      f.engine.setViewport({ center: { x: 55, y: 66 } })
      f.engine.setViewFilters([
        {
          id: 'current',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'b'
        }
      ])
      f.timer.flush()
      const off = f.engine.on('graph:changed', () => {
        if (action === 'dispose') bridge.dispose()
        else bridge.setMode('topology')
      })
      expect(() =>
        restoreSavedView(f.engine, state, { presentationCodec: bridge.codec })
      ).toThrow(SavedViewRestoreError)
      expect(f.engine.getViewport().center).toEqual({ x: 55, y: 66 })
      expect(f.engine.getViewConfiguration().filters[0]?.id).toBe('current')
      expect(f.engine.store.getNode('a')?.position).toEqual({
        x: 1234,
        y: -800
      })
      off()
      f.close()
    }
  )
  it('restores native camera and topology through one existing history', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const source = f.engine.snapshot(),
      topology = f.engine.getViewport()
    const history = createSavedViewHistory(f.engine, {
      presentationCodec: bridge.codec
    })
    history.record()
    f.map.easeTo({ center: [8, 9], zoom: 6 })
    f.timer.flush()
    history.record()
    expect(history.back()?.presentationReport).toMatchObject({ mode: 'geo' })
    f.timer.flush()
    expect(f.map.center).toEqual({ lng: 0, lat: 0 })
    expect(f.map.zoom).toBe(3)
    expect(f.engine.snapshot()).toEqual(source)
    expect(f.engine.getViewport()).toEqual(topology)
    expect(history.forward()?.state.presentation).toBeDefined()
    f.timer.flush()
    expect(f.map.center).toEqual({ lng: 8, lat: 9 })
    f.close()
    expect(bridge.disposed).toBe(true)
  })

  it('keeps current canonical positions/camera on toggle and never replays the map on a legacy restore', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const legacy = captureSavedView(f.engine)
    f.engine.store.updateNodePosition('a', { x: 99, y: 100 })
    f.engine.setViewport({ center: { x: 55, y: 66 }, zoom: 1 })
    f.timer.flush()
    f.map.easeTo({ center: [6, 7], zoom: 5 })
    f.timer.flush()
    bridge.setMode('topology')
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 99, y: 100 })
    expect(f.engine.getViewport().center).toEqual({ x: 55, y: 66 })
    bridge.setMode('geo')
    f.timer.flush()
    const native = {
      center: f.map.center,
      zoom: f.map.zoom,
      calls: { ...f.map.savedCalls }
    }
    restoreSavedView(f.engine, legacy, { presentationCodec: bridge.codec })
    expect(bridge.getMode()).toBe('topology')
    expect(f.map.center).toEqual(native.center)
    expect(f.map.zoom).toBe(native.zoom)
    expect(f.map.savedCalls).toEqual(native.calls)
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 1234, y: -800 })
    f.close()
  })

  it('rejects source scope/provider/binding mismatches before any camera or source publication', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    for (const field of [
      'sourceScopeId',
      'providerId',
      'styleId',
      'bindingId'
    ]) {
      const payload = {
        ...(state.presentation!.config as Record<string, unknown>),
        [field]: 'foreign'
      }
      let failure: unknown
      try {
        restoreSavedView(
          f.engine,
          {
            ...state,
            presentation: { codecId: bridge.codec.id, config: payload }
          },
          { presentationCodec: bridge.codec }
        )
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(SavedViewRestoreError)
      expect((failure as SavedViewRestoreError).phase).toBe(
        'presentation-prepare'
      )
      expect((failure as SavedViewRestoreError).appliedPhases).toEqual([])
      expect((failure as Error).cause).toMatchObject({
        kind: 'unsupported',
        message: 'saved-source-provider-binding-mismatch'
      })
    }
    expect(f.engine.snapshot().version).toBe(1)
    expect(f.map.savedCalls).toEqual({ stop: 0, jump: 0 })
    expect(bridge.getMode()).toBe('geo')
    f.close()
  })

  it('does not call jumpTo after stop synchronously disposes the bridge', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.stopHook = () => bridge.dispose()
    expect(() => bridge.resetGeo()).toThrow(/retired|superseded/)
    expect(f.map.savedCalls).toEqual({ stop: 1, jump: 0 })
    expect(f.map.center).toEqual({ lng: 0, lat: 0 })
    f.close()
  })

  it('applies its own restored positions without treating those source/view revisions as foreign', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    const business = f.engine.store.getNode('a')!.data
    f.engine.store.updateNodePosition('a', { x: 99, y: 100 })
    f.timer.flush()
    const restored = restoreSavedView(f.engine, state, {
      presentationCodec: bridge.codec
    })
    expect(restored.presentationReport).toMatchObject({ mode: 'geo' })
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 1234, y: -800 })
    expect(f.engine.store.getNode('a')?.data).toBe(business)
    expect(f.engine.snapshot().version).toBe(3)
    f.close()
  })

  it('cancels a real pending Engine job and discards an awaited app load across a mode change', async () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const guard = bridge.captureWorkGuard()
    let completeLoad!: () => void
    const loaded = new Promise<void>((resolve) => {
      completeLoad = resolve
    }).then(() => {
      if (!guard.isCurrent()) return false
      f.engine.loadGraph({ nodes: [{ id: 'a', position: { x: 999, y: 999 } }] })
      return true
    })
    let finish!: (value: {
      positions: {
        id: string
        key: string
        position: { x: number; y: number }
      }[]
      bounds: null
    }) => void
    let signal: AbortSignal | undefined
    const job = f.engine.startLayout({
      name: 'pending-geo-check',
      capabilities: { abortSignal: true },
      run(_input, context) {
        signal = context?.signal
        return new Promise((resolve) => {
          finish = resolve
        })
      }
    })
    const rejected = expect(job.finished).rejects.toThrow(/cancelled/)
    bridge.setMode('topology')
    expect(signal?.aborted).toBe(true)
    await rejected
    finish({
      positions: [{ id: 'a', key: 'a', position: { x: 999, y: 999 } }],
      bounds: null
    })
    completeLoad()
    expect(await loaded).toBe(false)
    expect(f.engine.snapshot().version).toBe(1)
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 1234, y: -800 })
    f.close()
  })

  it('does not replay a saved map camera after foreign body measurements in its source phase', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    f.engine.store.updateNodePosition('a', { x: 99, y: 100 })
    f.timer.flush()
    const off = f.engine.on('graph:changed', () =>
      f.engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 50 }])
    )
    expect(() =>
      restoreSavedView(f.engine, state, { presentationCodec: bridge.codec })
    ).toThrow(SavedViewRestoreError)
    expect(f.map.savedCalls).toEqual({ stop: 0, jump: 0 })
    expect(f.engine.getNodeMeasurements()[0].width).toBe(120)
    off()
    f.close()
  })

  it('stops before native jump if style or context is replaced during stop', () => {
    for (const event of ['styledata', 'webglcontextlost'] as const) {
      const f = fixture(),
        bridge = f.geo.attachSavedMode(savedModeOptions())
      f.map.stopHook = () => f.map.emit(event)
      expect(() => bridge.resetGeo()).toThrow(/superseded/)
      expect(f.map.savedCalls).toEqual({ stop: 1, jump: 0 })
      f.close()
    }
  })

  it('rejects a host missing the actual optional restore capability without acquiring listeners', () => {
    const f = fixture(),
      listeners = f.map.listenerCount()
    Object.defineProperty(f.map, 'stop', { value: undefined })
    expect(() => f.geo.attachSavedMode(savedModeOptions())).toThrow(
      /saved-camera-capability/
    )
    expect(f.map.listenerCount()).toBe(listeners)
    f.close()
  })

  it('rejects a foreign equal-valued native activation rather than adopting it as own', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.jumpHook = () => {
      f.map.jumpHook = null
      f.map.easeTo({ center: [2, 3], zoom: 4 })
    }
    expect(() => bridge.resetGeo()).toThrow(/superseded/)
    expect(f.map.center).toEqual({ lng: 2, lat: 3 })
    expect(f.engine.snapshot().version).toBe(1)
    f.close()
  })

  it('reports a foreign source publication during native camera application without rolling it back', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const state = captureSavedView(f.engine, {
      presentationCodec: bridge.codec
    })
    f.map.jumpHook = () =>
      f.engine.store.updateNodePosition('a', { x: 99, y: 100 })
    expect(() =>
      restoreSavedView(f.engine, state, { presentationCodec: bridge.codec })
    ).toThrow(SavedViewRestoreError)
    expect(f.engine.store.getNode('a')?.position).toEqual({ x: 99, y: 100 })
    expect(f.map.savedCalls.jump).toBe(1)
    f.close()
  })

  it('retires scalar work guards across source/view/mode/disposal boundaries', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const first = bridge.captureWorkGuard()
    expect(first.isCurrent()).toBe(true)
    bridge.setMode('topology')
    expect(first.signal.aborted).toBe(true)
    expect(first.isCurrent()).toBe(false)
    const second = bridge.captureWorkGuard()
    f.engine.store.updateNodePosition('a', { x: 9, y: 8 })
    expect(second.signal.aborted).toBe(true)
    const third = bridge.captureWorkGuard()
    f.engine.setViewFilters([
      {
        id: 'filter',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'a'
      }
    ])
    expect(third.isCurrent()).toBe(false)
    bridge.dispose()
    expect(() => bridge.codec.capture()).toThrow(/retired/)
    expect(third.signal.aborted).toBe(true)
    f.close()
  })

  it('preserves stable filtered source selection and emits explicit synthetic omissions', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    f.engine.setInteractionState({ selectedNodeIds: ['a'] })
    f.engine.setViewFilters([
      { id: 'one', kind: 'node-filter', predicate: (node) => node.id !== 'a' }
    ])
    f.timer.flush()
    bridge.setMode('topology')
    bridge.setMode('geo')
    f.timer.flush()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(f.engine.getViewConfiguration().filters[0].id).toBe('one')
    expect(f.engine.snapshot().version).toBe(1)
    f.engine.setViewFilters([])
    f.engine.setViewGroups({
      groups: [{ id: 'services', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['services']
    })
    f.timer.flush()
    expect(
      f.geo.getState().omissions.some((item) => item.reason === 'synthetic')
    ).toBe(true)
    f.close()
  })

  it('uses the explicit initial camera for reset, releases optional motion, and rejects duplicate owners', () => {
    const f = fixture(),
      bridge = f.geo.attachSavedMode({ ...savedModeOptions(), motion: true })
    expect(() => f.geo.attachSavedMode(savedModeOptions())).toThrow(
      /One saved-mode/
    )
    f.map.emit('movestart')
    expect(f.engine.getDiagnostics().runtime.motionOwners).toBe(1)
    f.map.emit('moveend')
    expect(f.engine.getDiagnostics().runtime.motionOwners).toBe(0)
    bridge.resetGeo()
    expect(f.map.center).toEqual({ lng: 2, lat: 3 })
    expect(f.map.padding).toEqual({ top: 10, right: 20, bottom: 30, left: 40 })
    bridge.setMode('topology')
    expect(() => bridge.resetGeo()).toThrow(/active mode/)
    bridge.dispose()
    const replacement = f.geo.attachSavedMode(savedModeOptions())
    expect(replacement.disposed).toBe(false)
    f.close()
    expect(f.map.listenerCount()).toBe(0)
  })
})

describe('scoped MapLibre facade', () => {
  it('keeps the native frame current on an unchanged resize', () => {
    const f = fixture()
    try {
      const current = f.geo.getState().revision
      f.engine.resize({ width: 800, height: 600 })
      expect(f.geo.getState().status).toBe('ready')
      expect(f.geo.getState().revision).toEqual(current)
      expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
    } finally {
      f.close()
    }
  })

  it('waits for new Engine input when native rendering overtakes a pending resize', () => {
    const f = fixture(),
      source = JSON.stringify(f.engine.snapshot()),
      camera = { ...f.map.center },
      paints = f.target.snapshots.length
    try {
      f.engine.resize({ width: 812, height: 612 })
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('waiting')
      expect(f.geo.getState().revision).toBeNull()
      expect(f.target.snapshots).toHaveLength(paints)
      expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
      expect(() => f.geo.projectGeo({ longitude: 0, latitude: 0 })).toThrow(
        'geo-frame-not-current'
      )
      f.timer.flush()
      expect(f.geo.getState().status).toBe('ready')
      expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit).toMatchObject({
        type: 'node',
        nodeId: 'a'
      })
      expect(JSON.stringify(f.engine.snapshot())).toBe(source)
      expect(f.map.center).toEqual(camera)
    } finally {
      f.close()
    }
  })

  it('does not publish old work after a resize reenters during native paint', () => {
    const f = fixture(),
      source = JSON.stringify(f.engine.snapshot()),
      camera = { ...f.map.center }
    let resize = true
    f.target.renderHook = () => {
      if (resize) {
        resize = false
        f.engine.resize({ width: 812, height: 612 })
      }
    }
    try {
      f.map.emit('move')
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('waiting')
      expect(f.geo.getState().revision).toBeNull()
      expect(f.host.children[0].style.visibility).toBe('hidden')
      f.timer.flush()
      expect(f.geo.getState().status).toBe('ready')
      expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
      expect(JSON.stringify(f.engine.snapshot())).toBe(source)
      expect(f.map.center).toEqual(camera)
    } finally {
      f.close()
    }
  })
  it('does not clear a newer ready Canvas when a resize subscriber renders reentrantly', () => {
    const f = fixture(),
      sizes: unknown[] = []
    f.target.resize = (...args: unknown[]) => {
      f.target.assert()
      sizes.push(args[0])
    }
    let reenter = true,
      nestedInput: number | undefined
    const off = f.geo.subscribe((state) => {
      if (state.reason === 'resize' && reenter) {
        reenter = false
        f.engine.render()
        nestedInput = f.geo.getState().revision?.input
      }
    })
    try {
      f.engine.resize({ width: 812, height: 612 })
      expect(nestedInput).toBeDefined()
      expect(sizes).toEqual([{ width: 800, height: 600 }])
      // The outer resize schedules another input after the subscriber returns.
      // A native frame may use the newer acknowledged input, never the old one.
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('ready')
      expect(f.geo.getState().revision!.input).toBe(nestedInput)
      expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
      f.timer.flush()
      expect(f.geo.getState().status).toBe('ready')
    } finally {
      off()
      f.close()
    }
  })
  it('keeps disabled topology resize forwarding and remount waits for fresh Engine input', () => {
    const f = fixture()
    try {
      f.handle!.disable()
      f.timer.flush()
      f.engine.resize({ width: 812, height: 612 })
      f.timer.flush()
      expect(f.geo.getState().status).toBe('disabled')
      expect(f.target.snapshots.at(-1)!.viewport.width).toBe(812)
      f.handle!.enable()
      f.timer.flush()
      expect(f.geo.getState().status).toBe('ready')
      f.engine.unmount()
      f.engine.mount(f.host as unknown as HTMLElement)
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('waiting')
      expect(f.geo.getState().revision).toBeNull()
      f.timer.flush()
      expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
    } finally {
      f.close()
    }
  })
  it.each(['suspended', 'empty'] as const)(
    'does not resurrect stale resize input for %s presentations',
    (mode) => {
      const f = fixture()
      try {
        if (mode === 'suspended') {
          f.map.bearing = 10
          f.map.emit('move')
          f.map.emit('render')
        } else {
          f.engine.loadGraph({ nodes: [] })
          f.timer.flush()
        }
        const source = JSON.stringify(f.engine.snapshot()),
          camera = { ...f.map.center }
        f.engine.resize({ width: 812, height: 612 })
        f.map.emit('render')
        expect(f.geo.getState().status).toBe('waiting')
        expect(f.geo.getState().revision).toBeNull()
        f.timer.flush()
        expect(f.geo.getState().status).toBe(
          mode === 'suspended' ? 'suspended' : 'ready'
        )
        if (mode === 'empty')
          expect(f.target.snapshots.at(-1)!.nodes).toHaveLength(0)
        expect(JSON.stringify(f.engine.snapshot())).toBe(source)
        expect(f.map.center).toEqual(camera)
      } finally {
        f.close()
      }
    }
  )
  it('projects one presentation without changing source positions/camera and retains explicit outcomes', () => {
    const f = fixture(),
      source = JSON.stringify(f.engine.snapshot()),
      viewport = f.engine.getViewport(),
      state = f.geo.getState()
    expect(state.status).toBe('ready')
    expect(state.anchors?.report).toMatchObject({
      validNodes: 2,
      missingNodes: 1,
      eligibleEdges: 1,
      omittedEdges: 1
    })
    const painted = f.target.snapshots.at(-1)!
    expect(painted.nodes.map((n) => n.position)).toEqual([
      { x: 400, y: 300 },
      { x: 500, y: 200 }
    ])
    expect(painted.edges).toHaveLength(1)
    expect(painted.viewport).toMatchObject({
      center: { x: 400, y: 300 },
      zoom: 1,
      width: 800,
      height: 600
    })
    const picked = f.geo.pickGeo({ x: 400, y: 300 })!
    expect(picked.hit).toMatchObject({
      type: 'node',
      nodeId: 'a',
      provenance: { kind: 'source' }
    })
    expect(picked.anchor).toEqual({ longitude: 0, latitude: 0 })
    expect(picked.lngLat).toEqual({ longitude: 0, latitude: 0 })
    expect(JSON.stringify(f.engine.snapshot())).toBe(source)
    expect(f.engine.getViewport()).toEqual(viewport)
    f.close()
    expect(f.host.children).toHaveLength(0)
    expect(f.map.listenerCount()).toBe(0)
    expect(Observer.active.size).toBe(0)
  })
  it('invalidates picking immediately on camera changes and publishes only the actual next map frame', () => {
    const f = fixture(),
      version = f.engine.snapshot().version,
      viewport = f.engine.getViewport(),
      revision = f.geo.getState().revision!
    f.map.center = { lng: 5, lat: 5 }
    f.map.emit('move')
    expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
    expect(f.geo.getState().revision).toBeNull()
    f.map.emit('render')
    const next = f.geo.getState().revision!
    expect(next.sequence).toBeGreaterThan(revision.sequence)
    expect(next.sourceVersion).toBe(version)
    expect(f.geo.pickGeo({ x: 350, y: 350 })?.hit).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(f.engine.getViewport()).toEqual(viewport)
    expect(f.read).toHaveBeenCalledTimes(3)
    const frames = f.geo.getState().paintedFrames
    f.map.emit('render')
    f.map.emit('render')
    expect(f.geo.getState().paintedFrames).toBe(frames)
    f.close()
  })
  it('recovers real render epochs with or without a new style.load and never publishes at contextrestored alone', () => {
    const f = fixture(),
      before = f.geo.getState().revision!
    f.map.emit('webglcontextlost')
    expect(f.geo.getState().revision).toBeNull()
    expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
    f.map.emit('webglcontextrestored')
    expect(f.geo.getState().revision).toBeNull()
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.getState().revision!.context).toBeGreaterThan(before.context)
    f.map.loaded = false
    f.map.emit('styledataloading')
    f.map.emit('render')
    expect(f.geo.getState().status).not.toBe('ready')
    f.map.loaded = true
    f.map.emit('style.load')
    expect(f.geo.getState().revision).toBeNull()
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('handles a map already loaded and an unloaded map without inventing load events', () => {
    const f = fixture({ loaded: false })
    expect(f.geo.getState().reason).toBe('style-not-loaded')
    expect(f.geo.getState().anchors?.sourceVersion).toBe(
      f.engine.snapshot().version
    )
    expect(f.geo.getState().anchors?.report.validNodes).toBeGreaterThan(0)
    f.map.loaded = true
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('follows the map while its tiles are still loading', () => {
    const f = fixture()
    // MapLibre reports an unloaded style while any tile is pending.
    f.map.loaded = false
    f.map.center = { lng: 1, lat: 0 }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState()).toMatchObject({ status: 'ready', reason: 'ready' })
    expect(f.geo.pickGeo({ x: 400, y: 300 })).not.toBeNull()
    f.map.emit('styledataloading')
    f.map.emit('render')
    expect(f.geo.getState().revision).toBeNull()
    // The last frame of a new style can come before its tiles settle.
    f.map.emit('style.load')
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('returns after a map error that causes no host frame', () => {
    const f = fixture()
    f.map.emit('error', { error: new Error('Unknown layer') })
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('covers a map container with a fractional size', () => {
    const f = fixture({ mount: false })
    // The browser rounds clientWidth, and MapLibre sizes its canvas to it.
    const { left, top, width, height } = f.host
    f.map.canvas.getBoundingClientRect = () => ({ left, top, width, height })
    f.host.getBoundingClientRect = () => ({
      left,
      top,
      width: width + 0.4,
      height: height - 0.3
    })
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    f.map.emit('render')
    expect(f.geo.getState()).toMatchObject({ status: 'ready', reason: 'ready' })
    f.close()
  })
  it.each([true, false])(
    'follows a map that repeats the world or not: %s',
    (copies) => {
      const f = fixture({ attach: false })
      f.map.copies = copies
      f.geo.attach(f.engine, f.map)
      f.map.emit('render')
      expect(f.geo.getState()).toMatchObject({ status: 'ready' })
      f.close()
    }
  )
  it('says in the console why the graph stays hidden', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const f = fixture()
    f.map.pitch = 20
    f.map.emit('move')
    f.map.emit('render')
    await vi.waitFor(
      () =>
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('the map is tilted')
        ),
      { timeout: 4000 }
    )
    f.close()
    warn.mockRestore()
  })
  it('draws on a style that declares no projection', () => {
    const f = fixture({ loaded: false })
    f.map.getProjection = () => undefined as never
    f.map.loaded = true
    f.map.emit('render')
    expect(f.geo.getState()).toMatchObject({ status: 'ready', reason: 'ready' })
    f.close()
  })
  it.each([
    'pitch',
    'bearing',
    'roll',
    'terrain',
    'projection',
    'copies',
    'center'
  ] as const)(
    'suspends unsupported %s without repairing host state',
    (field) => {
      const f = fixture()
      const value =
        field === 'terrain'
          ? {}
          : field === 'projection'
            ? 'globe'
            : field === 'copies'
              ? true
              : field === 'center'
                ? { lng: 360, lat: 0 }
                : 10
      Reflect.set(f.map, field, value)
      f.map.emit('move')
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('suspended')
      expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
      expect(Reflect.get(f.map, field)).toBe(value)
      f.close()
    }
  )
  it('keeps actual resize dimensions separate from canonical camera center/zoom', () => {
    const f = fixture(),
      before = f.engine.getViewport()
    f.host.width = 640
    f.host.height = 400
    f.map.canvas.width = 640
    f.map.canvas.height = 400
    f.map.emit('resize')
    f.map.emit('render')
    f.timer.flush()
    expect(f.engine.getViewport()).toMatchObject({
      center: before.center,
      zoom: before.zoom,
      width: 640,
      height: 400
    })
    expect(f.geo.getState().revision).toMatchObject({ width: 640, height: 400 })
    f.close()
  })
  it('bounds source callbacks by source/binding revisions while view filters still change presentation', () => {
    const f = fixture()
    f.engine.setViewFilters([
      { id: 'one', kind: 'node-filter', predicate: (n) => n.key !== 'b' }
    ])
    f.timer.flush()
    expect(f.target.snapshots.at(-1)!.nodes.map((n) => n.key)).toEqual(['a'])
    expect(f.read).toHaveBeenCalledTimes(3)
    f.engine.store.updateNodeData('a', { longitude: 2, latitude: 3 })
    f.timer.flush()
    expect(f.read).toHaveBeenCalledTimes(6)
    expect(f.geo.pickGeo({ x: 420, y: 270 })?.anchor).toEqual({
      longitude: 2,
      latitude: 3
    })
    f.geo.refresh()
    f.timer.flush()
    expect(f.read).toHaveBeenCalledTimes(9)
    f.close()
  })
  it('returns to current topology on disable, restores no old source and removes only its own listeners', () => {
    const f = fixture(),
      foreign = vi.fn()
    f.map.on('move', foreign)
    f.handle!.disable()
    expect(f.map.listenerCount()).toBe(1)
    expect(f.geo.getState().status).toBe('disabled')
    expect(f.target.snapshots.at(-1)!.nodes[0].position).toEqual({
      x: 1234,
      y: -800
    })
    f.engine.store.updateNodePosition('a', { x: 77, y: 88 })
    f.timer.flush()
    f.handle!.enable()
    f.timer.flush()
    f.handle!.disable()
    expect(f.target.snapshots.at(-1)!.nodes[0].position).toEqual({
      x: 77,
      y: 88
    })
    f.map.emit('move')
    expect(foreign).toHaveBeenCalledOnce()
    f.close()
    expect(f.map.listenerCount()).toBe(1)
  })
  it('disposes geographic ownership but leaves the engine-owned renderer usable in topology mode', () => {
    const f = fixture()
    f.handle!.disable()
    f.geo.dispose()
    expect(f.host.children[0].style.visibility).toBe('visible')
    expect(f.target.destroys).toBe(0)
    f.engine.render()
    expect(f.target.snapshots.at(-1)!.nodes[0].position).toEqual({
      x: 1234,
      y: -800
    })
    f.engine.destroy()
    expect(f.target.destroys).toBe(1)
    expect(f.host.children).toHaveLength(0)
  })
  it('preserves missing optional capabilities and dynamically binds original method/frame receivers', () => {
    const f = fixture()
    expect(f.geo.renderer.exportImage).toBeUndefined()
    expect('exportImage' in f.geo.renderer).toBe(false)
    expect(f.geo.renderer.pickLabel).toBeUndefined()
    expect(f.geo.renderer.frame).toBeUndefined()
    expect(f.geo.renderer.customCapability()).toBe(f.target.snapshots.length)
    const replacement = vi.fn(function (this: ReceiverRenderer) {
      this.assert()
      return 17
    })
    f.target.customCapability = replacement
    expect(f.geo.renderer.customCapability()).toBe(17)
    const frame = {
      value: false,
      needsFrame() {
        return this.value
      },
      onError() {
        this.value = false
      }
    }
    Reflect.set(f.target, 'frame', frame)
    expect(f.geo.renderer.frame?.needsFrame()).toBe(false)
    frame.value = true
    expect(f.geo.renderer.frame?.needsFrame()).toBe(true)
    f.map.pitch = 10
    f.map.emit('move')
    expect(f.geo.renderer.frame?.needsFrame()).toBe(false)
    f.geo.renderer.frame?.onError(Error())
    expect(frame.value).toBe(false)
    const render = f.target.render
    f.target.render = function (...args) {
      this.assert()
      return render.apply(this, args)
    }
    f.map.pitch = 0
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('does not advertise a geographic image export and forwards real exports after topology publication', () => {
    const f = fixture()
    const exportImage = vi.fn(function (this: ReceiverRenderer) {
      this.assert()
      return {
        type: 'image/png',
        dataUrl: 'data:image/png,',
        width: 1,
        height: 1
      }
    })
    Reflect.set(f.target, 'exportImage', exportImage)
    expect(() => f.geo.renderer.exportImage!()).toThrow(
      /geo-export-unsupported/
    )
    expect(exportImage).not.toHaveBeenCalled()
    f.handle!.disable()
    expect(f.geo.renderer.exportImage!()).toMatchObject({ type: 'image/png' })
    expect(exportImage).toHaveBeenCalledOnce()
    f.close()
  })
  it('requires explicit layer authorization and preserves app handle state when Geo is disabled', () => {
    const f = fixture(),
      handle = f.geo.renderer.addLayer({
        id: 'topology-world',
        type: 'canvas',
        draw() {}
      })
    f.timer.flush()
    expect(f.geo.getState().reason).toBe('unlisted-layer')
    handle.disable()
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    handle.enable()
    f.timer.flush()
    f.handle!.disable()
    expect(handle.enabled).toBe(true)
    f.close()
  })
  it('keeps replacement layer tracking and its budget when an old handle is disposed twice', () => {
    const f = fixture(),
      layer: GraphLayer<Data> = { id: 'reused', type: 'canvas', draw() {} },
      old = f.geo.renderer.addLayer(layer)
    old.dispose()
    const replacement = f.geo.renderer.addLayer(layer)
    old.dispose()
    f.timer.flush()
    expect(replacement.disposed).toBe(false)
    expect(f.geo.getState().reason).toBe('unlisted-layer')
    for (let i = 0; i < 255; i++)
      f.geo.renderer.addLayer({ ...layer, id: `layer-${i}` })
    expect(() => f.geo.renderer.addLayer({ ...layer, id: 'overflow' })).toThrow(
      /tracked layers/
    )
    f.close()
  })
  it('keeps a layer replacing itself reentrantly during the old native disposal', () => {
    const f = fixture(),
      add = f.target.addLayer,
      layer: GraphLayer<Data> = { id: 'reentrant', type: 'canvas', draw() {} }
    let replacement: GraphLayerHandle | undefined
    f.target.addLayer = function (...args) {
      const handle = add.apply(this, args)
      return {
        ...handle,
        get enabled() {
          return handle.enabled
        },
        get disposed() {
          return handle.disposed
        },
        dispose() {
          handle.dispose()
          if (!replacement) replacement = f.geo.renderer.addLayer(layer)
        }
      }
    }
    const old = f.geo.renderer.addLayer(layer)
    old.dispose()
    f.timer.flush()
    expect(replacement?.disposed).toBe(false)
    expect(f.geo.getState().reason).toBe('unlisted-layer')
    f.close()
  })
  it('cleans on unmount/remount and app map removal without destroying the foreign map', () => {
    const f = fixture()
    f.engine.unmount()
    expect(f.map.listenerCount()).toBe(0)
    expect(Observer.active.size).toBe(0)
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    f.map.emit('remove')
    expect(f.map.listenerCount()).toBe(0)
    expect(f.host.children).toHaveLength(0)
    expect(f.map.calls.remove).toBe(0)
    f.close()
  })
  it('unmounts after map removal even when a disposal observer throws', () => {
    const f = fixture(),
      off = f.geo.subscribe((state) => {
        if (state.status === 'detached') throw Error('observer failure')
      })
    f.map.emit('remove')
    expect(f.host.children).toHaveLength(0)
    expect(f.map.listenerCount()).toBe(0)
    off()
    f.close()
  })
  it('rejects whole over-budget presentations without painting a partial graph or changing source', () => {
    const f = fixture({ presentationLimits: { maxNodes: 1 } })
    expect(f.geo.getState().status).toBe('suspended')
    expect(f.geo.getState().revision).toBeNull()
    expect(f.target.snapshots).toHaveLength(0)
    expect(f.engine.snapshot().nodes).toHaveLength(3)
    expect(f.geo.getState().anchors?.report.validNodes).toBe(2)
    expect(f.map.listenerCount()).toBeGreaterThan(0)
    f.close()
  })
  it('rejects unknown MapLibre versions before taking ownership and allows a correct retry', () => {
    const f = fixture({ attach: false })
    f.map.version = '6.18.0'
    expect(() => f.geo.attach(f.engine, f.map)).toThrow(/map-version/)
    expect(f.map.listenerCount()).toBe(0)
    f.map.version = '6.19.0'
    f.geo.attach(f.engine, f.map)
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('rejects nested attach before a real handle exists and keeps later attach idempotent', () => {
    const f = fixture({ attach: false, mount: false }),
      nested = vi.fn(),
      off = f.geo.subscribe((state) => {
        if (state.status !== 'waiting') return
        nested()
        expect(() => f.geo.attach(f.engine, f.map)).toThrow(
          /attach-in-progress/
        )
      })
    const handle = f.geo.attach(f.engine, f.map)
    expect(nested).toHaveBeenCalledOnce()
    expect(f.geo.attach(f.engine, f.map)).toBe(handle)
    off()
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    handle.dispose()
    expect(f.map.listenerCount()).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    f.close()
  })
  it('continues every inverse after transient host removal and renderer unmount errors', () => {
    const f = fixture(),
      off = f.map.off
    let first = true
    f.map.off = function (...args) {
      if (first) {
        first = false
        throw Error('transient off')
      }
      return off.apply(this, args)
    }
    f.target.unmount = () => {
      throw Error('target unmount')
    }
    expect(() => f.engine.unmount()).toThrow()
    expect(f.host.children).toHaveLength(0)
    expect(f.map.listenerCount()).toBe(0)
    expect(Observer.active.size).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    f.target.unmount = () => undefined
    f.close()
  })
  it('releases a partially mounted renderer and root when its mount throws', () => {
    const f = fixture({ mount: false })
    f.target.mount = () => {
      throw Error('partial mount')
    }
    expect(() => f.engine.mount(f.host as unknown as HTMLElement)).toThrow()
    expect(f.target.unmounts).toBe(1)
    expect(f.host.children).toHaveLength(0)
    expect(f.map.listenerCount()).toBe(0)
    f.close()
  })
  it('disconnects an acquired observer when observe throws after retaining the root', () => {
    const f = fixture({ mount: false }),
      original = Observer.prototype.observe
    Observer.prototype.observe = function () {
      original.call(this)
      throw Error('observe acquisition failed')
    }
    try {
      expect(() => f.engine.mount(f.host as unknown as HTMLElement)).toThrow()
      expect(Observer.active.size).toBe(0)
      expect(f.host.children).toHaveLength(0)
      expect(f.map.listenerCount()).toBe(0)
    } finally {
      Observer.prototype.observe = original
      f.close()
    }
  })
  it('cleans every earlier listener when native registration registers then throws', () => {
    const f = fixture({ attach: false }),
      on = f.map.on
    let calls = 0
    f.map.on = function (...args) {
      const result = on.apply(this, args)
      if (++calls === 5) throw Error('registration failure')
      return result
    }
    expect(() => f.geo.attach(f.engine, f.map)).toThrow()
    expect(f.map.listenerCount()).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    f.map.on = on
    f.geo.attach(f.engine, f.map)
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('preserves visible current topology after partial attach rolls back', () => {
    const f = fixture({ attach: false }),
      off = f.map.on,
      source = JSON.stringify(f.engine.snapshot())
    expect(f.host.children[0].style.visibility).toBe('visible')
    f.map.on = function (...args) {
      off.apply(this, args)
      throw Error('attach failed')
    }
    expect(() => f.geo.attach(f.engine, f.map)).toThrow()
    expect(f.geo.getState().status).toBe('detached')
    expect(f.host.children[0].style.visibility).toBe('visible')
    expect(f.target.snapshots.at(-1)!.nodes[0].position).toEqual(
      f.engine.snapshot().nodes[0].position
    )
    expect(f.map.listenerCount()).toBe(0)
    expect(JSON.stringify(f.engine.snapshot())).toBe(source)
    expect(f.map.calls.remove).toBe(0)
    f.close()
  })
  it('removes a late registered callback when on reentrantly disposes before registering', () => {
    const f = fixture({ attach: false }),
      on = f.map.on
    let once = true
    f.map.on = function (...args) {
      if (once) {
        once = false
        f.geo.dispose()
      }
      return on.apply(this, args)
    }
    expect(() => f.geo.attach(f.engine, f.map)).toThrow()
    expect(f.map.listenerCount()).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    f.engine.destroy()
  })
  it('prevents stale publication after mapper/source/binding reentrancy and stops subsequent callbacks', () => {
    const f = fixture({ attach: false })
    let calls = 0
    f.geo.setBinding({
      id: 'racing',
      read(node) {
        calls++
        if (calls === 1)
          f.engine.store.updateNodeData('a', { longitude: 7, latitude: 8 })
        return node.data
      }
    })
    f.geo.attach(f.engine, f.map)
    f.timer.flush()
    expect(f.geo.getState().anchors?.sourceVersion).toBe(
      f.engine.snapshot().version
    )
    expect(f.geo.pickGeo({ x: 470, y: 220 })?.anchor).toEqual({
      longitude: 7,
      latitude: 8
    })
    f.close()
  })
  it('does not publish a painted candidate superseded during renderer callback', () => {
    const f = fixture()
    let once = true
    f.target.renderHook = () => {
      if (once) {
        once = false
        f.engine.store.updateNodeData('a', { longitude: 4, latitude: 5 })
      }
    }
    f.map.center = { lng: 1, lat: 1 }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().revision).toBeNull()
    f.timer.flush()
    f.map.emit('render')
    expect(f.geo.pickGeo({ x: 430, y: 260 })?.anchor).toEqual({
      longitude: 4,
      latitude: 5
    })
    f.close()
  })
  it('coalesces reentrant publications for still-subscribed observers', () => {
    const f = fixture(),
      removed = vi.fn(),
      remaining = vi.fn()
    f.map.emit('move')
    let reenter = true
    f.geo.subscribe((state) => {
      if (state.status !== 'ready' || !reenter) return
      reenter = false
      remove()
      f.engine.setViewFilters([
        {
          id: 'hide-b',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'b'
        }
      ])
      f.engine.render()
    })
    const remove = f.geo.subscribe(removed)
    f.geo.subscribe(remaining)

    f.map.emit('render')

    expect(removed).not.toHaveBeenCalled()
    expect(remaining).toHaveBeenCalledOnce()
    expect(remaining).toHaveBeenCalledWith(f.geo.getState())
    expect(f.geo.getState().status).toBe('ready')
    expect(f.target.snapshots.at(-1)?.nodes.map((node) => node.id)).toEqual([
      'a'
    ])
    f.close()
  })

  it('delivers reentrant disposal to remaining observers even if the earlier callback throws', () => {
    const f = fixture(),
      remaining = vi.fn()
    f.geo.subscribe((state) => {
      if (state.status !== 'waiting') return
      f.geo.dispose()
      throw Error('observer failure after disposal')
    })
    f.geo.subscribe(remaining)

    f.map.emit('move')

    expect(remaining).toHaveBeenCalledOnce()
    expect(remaining).toHaveBeenCalledWith(f.geo.getState())
    expect(f.geo.getState().status).toBe('disposed')
    expect(f.map.listenerCount()).toBe(0)
    f.close()
  })

  it('releases the geographic scope when observers keep invalidating their own publications', () => {
    const f = fixture(),
      remaining = vi.fn()
    let passes = 0
    const off = f.geo.subscribe((state) => {
      if (state.status !== 'ready' && state.status !== 'waiting') return
      passes++
      f.map.emit(state.status === 'ready' ? 'move' : 'render')
    })
    f.geo.subscribe(remaining)

    f.map.emit('move')

    expect(passes).toBeGreaterThan(1)
    expect(passes).toBeLessThanOrEqual(32)
    expect(f.geo.getState().status).toBe('error')
    expect(remaining).toHaveBeenCalledOnce()
    expect(remaining).toHaveBeenCalledWith(f.geo.getState())
    expect(f.map.listenerCount()).toBe(0)
    f.timer.flush()
    expect(f.timer.pending.size).toBe(0)
    off()
    f.close()
  })

  it('closes resources after observer failure and can recover through explicit refresh', () => {
    const f = fixture(),
      off = f.geo.subscribe(() => {
        throw Error('private observer details')
      })
    f.map.emit('move')
    expect(f.geo.getState().status).toBe('error')
    expect(f.map.listenerCount()).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    expect(JSON.stringify(f.geo.getState())).not.toContain('private observer')
    off()
    f.geo.refresh()
    f.timer.flush()
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it('keeps all own resources bounded in repeated lightweight lifecycle units', () => {
    for (let i = 0; i < 30; i++) {
      const f = fixture()
      f.handle!.disable()
      f.handle!.enable()
      f.timer.flush()
      f.close()
      expect(f.host.children).toHaveLength(0)
      expect(f.map.listenerCount()).toBe(0)
      expect(f.timer.pending.size).toBe(0)
    }
    expect(Observer.active.size).toBe(0)
  })
  it.each(['fit', 'focus'] as const)(
    'does not perform %s after camera-action subscribers dispose, disable or refresh',
    (action) => {
      for (const interrupt of ['dispose', 'disable', 'refresh'] as const) {
        const f = fixture(),
          off = f.geo.subscribe((state) => {
            if (state.reason !== 'camera-action') return
            if (interrupt === 'disable') f.handle!.disable()
            else f.geo[interrupt]()
          })
        expect(() =>
          action === 'fit'
            ? f.geo.fitGeoBounds({ west: -1, south: -1, east: 1, north: 1 })
            : f.geo.focusGeo({ nodeId: 'a' })
        ).toThrow(/camera-action-superseded/)
        expect(f.map.calls.fit).toBe(0)
        expect(f.map.calls.focus).toBe(0)
        off()
        f.close()
      }
    }
  )
  it('keeps a newer reentrant ready publication visible when the older paint becomes stale', () => {
    const f = fixture()
    let reenter = true,
      nestedSequence: number | undefined
    f.target.renderHook = () => {
      if (!reenter) return
      reenter = false
      f.engine.render()
      nestedSequence = f.geo.getState().revision?.sequence
    }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.getState().revision).not.toBeNull()
    expect(nestedSequence).toBeDefined()
    expect(f.geo.getState().revision!.sequence).toBe(nestedSequence)
    expect(f.host.children[0].style.visibility).toBe('visible')
    expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
    f.close()
  })
  it('validates explicit camera actions atomically and uses only the map camera', () => {
    const f = fixture(),
      viewport = f.engine.getViewport(),
      source = JSON.stringify(f.engine.snapshot())
    expect(() =>
      f.geo.fitGeoBounds({ west: 170, east: -170, south: 0, north: 1 })
    ).toThrow()
    expect(() => f.geo.focusGeo({ nodeId: 'missing' })).toThrow()
    expect(() => f.geo.focusGeo({ longitude: Infinity, latitude: 0 })).toThrow()
    expect(f.map.calls.fit + f.map.calls.focus).toBe(0)
    f.geo.fitGeoBounds(
      { west: 0, east: 10, south: 0, north: 10 },
      { padding: { top: 10, right: 20, bottom: 10, left: 20 }, duration: 0 }
    )
    expect(f.map.calls.fit).toBe(1)
    f.geo.focusGeo({ nodeId: 'a' }, { zoom: 4, duration: 0 })
    expect(f.map.calls.focus).toBe(1)
    expect(f.engine.getViewport()).toEqual(viewport)
    expect(JSON.stringify(f.engine.snapshot())).toBe(source)
    f.close()
  })
  it('requests one real initial barrier per mounted activation and no requests for graph or idle work', () => {
    const f = fixture({ mount: false })
    expect(f.map.calls.repaint).toBe(0)
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    expect(f.map.calls.repaint).toBe(1)
    f.map.emit('render')
    f.map.emit('render')
    f.engine.store.updateNodeData('a', { longitude: 1, latitude: 2 })
    f.timer.flush()
    expect(f.map.calls.repaint).toBe(1)
    f.handle!.disable()
    expect(f.map.calls.repaint).toBe(1)
    f.handle!.enable()
    f.timer.flush()
    expect(f.map.calls.repaint).toBe(2)
    f.engine.unmount()
    expect(f.map.calls.repaint).toBe(2)
    f.engine.mount(f.host as unknown as HTMLElement)
    f.timer.flush()
    expect(f.map.calls.repaint).toBe(3)
    expect(f.geo.getState().initialRepaints).toBe(3)
    f.close()
  })
  it('uses a committed host frame when the new source render arrives later, without demanding another Map frame', () => {
    const f = fixture()
    f.engine.store.updateNodeData('a', { longitude: 2, latitude: 3 })
    f.map.center = { lng: 1, lat: 1 }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().status).not.toBe('ready')
    f.timer.flush()
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.pickGeo({ x: 410, y: 280 })?.anchor).toEqual({
      longitude: 2,
      latitude: 3
    })
    expect(f.map.calls.repaint).toBe(1)
    f.close()
  })
  it('handles a no-op map camera action without leaving the valid overlay waiting forever', () => {
    const f = fixture()
    f.map.easeTo = function () {
      this.calls.focus++
    }
    f.geo.focusGeo({ longitude: 0, latitude: 0 })
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit.type).toBe('node')
    f.close()
  })
  it('normalizes numeric source aliases and permits empty IDs for geographic focus and picks', () => {
    const f = fixture()
    f.engine.loadGraph({
      nodes: [
        {
          id: 0,
          data: { longitude: 0, latitude: 0 },
          position: { x: 999, y: 888 }
        },
        {
          id: '',
          data: { longitude: 10, latitude: 10 },
          position: { x: 998, y: 887 }
        }
      ]
    })
    f.timer.flush()
    f.geo.focusGeo({ nodeId: '0' })
    expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit).toMatchObject({
      type: 'node',
      nodeId: 0
    })
    f.geo.focusGeo({ nodeId: '' })
    expect(f.geo.pickGeo({ x: 400, y: 300 })?.hit).toMatchObject({
      type: 'node',
      nodeId: ''
    })
    f.close()
  })
  it('forwards frame arguments unchanged and keeps the currently painted frame visible while a future frame is scheduled', () => {
    const f = fixture(),
      cap = {
        needsFrame() {
          return false
        },
        onError() {}
      }
    Reflect.set(f.target, 'frame', cap)
    f.engine.invalidateRender()
    f.timer.flushOne()
    expect(f.target.frames.at(-1)).toMatchObject({ timeMs: expect.any(Number) })
    const before = f.geo.getState().revision
    cap.needsFrame = () => true
    f.engine.invalidateRender()
    f.timer.flushOne()
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.getState().revision!.sequence).toBeGreaterThan(
      before!.sequence
    )
    expect(f.host.children[0].style.visibility).toBe('visible')
    cap.needsFrame = () => false
    f.timer.flush()
    f.close()
  })
  it('does not issue a second barrier or allocate resources after reentrant disposal inside triggerRepaint', () => {
    const f = fixture({ attach: false })
    f.map.triggerRepaint = function () {
      this.calls.repaint++
      f.geo.dispose()
      this.emit('render')
    }
    expect(() => f.geo.attach(f.engine, f.map)).toThrow()
    expect(f.map.calls.repaint).toBe(1)
    expect(f.map.listenerCount()).toBe(0)
    expect(f.geo.getState().resources.engineListeners).toBe(0)
    f.engine.destroy()
  })
  it('rejects non-data binding configuration without executing accessors and copies accepted bindings', () => {
    const f = fixture(),
      getter = vi.fn(() => () => undefined),
      bad = { id: 'bad' }
    Object.defineProperty(bad, 'read', { get: getter })
    expect(() => f.geo.setBinding(bad as never)).toThrow(GeoAdapterError)
    expect(getter).not.toHaveBeenCalled()
    const binding = {
      id: 'copied',
      read: () => ({ longitude: 1, latitude: 1 })
    }
    f.geo.setBinding(binding)
    binding.read = () => ({ longitude: 9, latitude: 9 })
    binding.id = 'changed'
    f.timer.flush()
    expect(f.geo.getState().anchors?.bindingId).toBe('copied')
    expect(f.geo.pickGeo({ x: 410, y: 290 })?.anchor).toEqual({
      longitude: 1,
      latitude: 1
    })
    f.close()
  })
  it('segments dateline and retains self/coincident relationships without source writes', () => {
    const f = fixture()
    f.engine.loadGraph({
      nodes: [
        { id: 'east', data: { longitude: 179, latitude: 0 } },
        { id: 'west', data: { longitude: -179, latitude: 0 } },
        { id: 'same', data: { longitude: 179, latitude: 0 } }
      ],
      edges: [
        { id: 'date', source: 'east', target: 'west' },
        { id: 'self', source: 'east', target: 'east' },
        { id: 'same', source: 'east', target: 'same' }
      ]
    })
    f.timer.flush()
    expect(
      f.geo
        .getState()
        .omissions.filter((o) => o.ownerType === 'edge')
        .map((o) => o.reason)
    ).toEqual([])
    expect(f.target.snapshots.at(-1)!.nodes).toHaveLength(3)
    expect(f.target.snapshots.at(-1)!.edges).toHaveLength(4)
    const segments = f.target.snapshots
      .at(-1)!
      .edges.filter((e) => e.id === 'date')
    expect(segments).toHaveLength(2)
    expect(
      segments.every((e) => Math.abs(e.sourcePoint.x - e.targetPoint.x) < 20)
    ).toBe(true)
    expect(new Set(segments.map((e) => e.key)).size).toBe(2)
    expect(f.engine.snapshot().edges).toHaveLength(3)
    f.close()
  })
  it('opts into nearest world explicitly and keeps pan181, projection and saved capture canonical', () => {
    const f = fixture({ worldPolicy: 'nearest' })
    const bridge = f.geo.attachSavedMode(savedModeOptions())
    f.map.center = { lng: 181, lat: 0 }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    expect(f.geo.projectGeo({ longitude: -179, latitude: 0 })).toEqual({
      x: 400,
      y: 300
    })
    expect(f.geo.unprojectGeo({ x: 400, y: 300 })).toEqual({
      longitude: -179,
      latitude: 0
    })
    expect(
      (bridge.codec.capture() as { camera: { center: { longitude: number } } })
        .camera.center.longitude
    ).toBe(-179)
    f.geo.fitGeoBounds({ west: 179, east: -179, south: -1, north: 1 })
    expect(f.map.calls.fit).toBe(1)
    f.map.copies = false
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().reason).toBe('world-copies')
    f.close()
  })
  it.each(['single', 'nearest'] as const)(
    'roundtrips canonical Geo/topology state and rejects foreign whole-world movement under %s policy',
    (worldPolicy) => {
      const f = fixture({ worldPolicy }),
        bridge = f.geo.attachSavedMode(savedModeOptions())
      f.map.center = { lng: worldPolicy === 'nearest' ? 541 : 179, lat: 0 }
      f.map.emit('move')
      f.map.emit('render')
      const source = JSON.stringify(f.engine.snapshot()),
        viewport = f.engine.getViewport()
      const saved = captureSavedView(f.engine, {
        presentationCodec: bridge.codec
      })
      const guard = bridge.captureWorkGuard()
      bridge.setMode('topology')
      f.timer.flush()
      expect(guard.isCurrent()).toBe(false)
      expect(bridge.getMode()).toBe('topology')
      restoreSavedView(f.engine, saved, { presentationCodec: bridge.codec })
      f.timer.flush()
      expect(bridge.getMode()).toBe('geo')
      expect(f.map.center.lng).toBe(worldPolicy === 'nearest' ? -179 : 179)
      expect(f.engine.getViewport()).toEqual(viewport)
      expect(JSON.stringify(f.engine.snapshot())).toBe(source)
      f.map.jumpHook = () => {
        f.map.jumpHook = null
        f.map.center = { ...f.map.center, lng: f.map.center.lng + 360 }
        f.map.emit('move')
      }
      expect(() =>
        restoreSavedView(f.engine, saved, { presentationCodec: bridge.codec })
      ).toThrow(SavedViewRestoreError)
      expect(JSON.stringify(f.engine.snapshot())).toBe(source)
      f.close()
    }
  )
  it('does not reject a local high-zoom view because the unused world seam is far offscreen', () => {
    const f = fixture()
    const project = f.map.project.bind(f.map)
    f.map.project = (p) =>
      Math.abs(p.lng) === 180 ? { x: p.lng * 10000000, y: 300 } : project(p)
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().status).toBe('ready')
    f.close()
  })
  it.each([-180, 180])(
    'preserves native signed seam camera%s while storing canonical DTO',
    (longitude) => {
      const f = fixture({ worldPolicy: 'nearest' }),
        options = savedModeOptions()
      options.initialCamera.center.longitude = longitude
      const bridge = f.geo.attachSavedMode(options)
      expect(() => bridge.resetGeo()).not.toThrow()
      f.timer.flush()
      expect(f.map.center.lng).toBe(longitude)
      expect(
        (
          bridge.codec.capture() as {
            camera: { center: { longitude: number } }
          }
        ).camera.center.longitude
      ).toBe(-180)
      f.map.jumpHook = () => {
        f.map.jumpHook = null
        f.map.center = { ...f.map.center, lng: f.map.center.lng + 360 }
      }
      expect(() => bridge.resetGeo()).toThrow()
      f.close()
    }
  )
  it('applies the existing edge and retained-identity budgets to generated segments', () => {
    const f = fixture({ presentationLimits: { maxEdges: 1 } })
    f.engine.loadGraph({
      nodes: [
        { id: 'east', data: { longitude: 179, latitude: 0 } },
        { id: 'west', data: { longitude: -179, latitude: 0 } }
      ],
      edges: [{ id: 'date', source: 'east', target: 'west' }]
    })
    f.timer.flush()
    expect(f.geo.getState().reason).toBe('presentation-budget')
    expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
    f.close()
    const g = fixture({ presentationLimits: { maxIdentityUnits: 30 } })
    g.engine.loadGraph({
      nodes: [
        { id: 'east', data: { longitude: 179, latitude: 0 } },
        { id: 'west', data: { longitude: -179, latitude: 0 } }
      ],
      edges: [{ id: 'date', source: 'east', target: 'west' }]
    })
    g.timer.flush()
    expect(g.geo.getState().reason).toBe('presentation-identity-budget')
    g.close()
  })
  it.each([4096, 14])(
    'preserves ordinary single-world admission for edge key length%s',
    (length) => {
      const f = fixture({
          presentationLimits:
            length === 14 ? { maxIdentityUnits: 30 } : undefined
        }),
        id = 'e'.repeat(length)
      f.engine.loadGraph({
        nodes: [
          { id: 'berlin', data: { longitude: 13.405, latitude: 52.52 } },
          { id: 'paris', data: { longitude: 2.3522, latitude: 48.8566 } }
        ],
        edges: [{ id, source: 'berlin', target: 'paris' }]
      })
      f.timer.flush()
      expect(f.geo.getState().status).toBe('ready')
      expect(f.target.snapshots.at(-1)!.edges[0].key).toBe(id)
      f.close()
    }
  )
  it('preserves first segment keys and avoids all original keys when allocating extra aliases', () => {
    const f = fixture(),
      reserved = [
        JSON.stringify(['geo-segment', 0]),
        JSON.stringify(['geo-segment', 1])
      ]
    f.engine.loadGraph({
      nodes: [
        { id: 'east', data: { longitude: 179, latitude: 0 } },
        { id: 'west', data: { longitude: -179, latitude: 0 } },
        { id: 'berlin', data: { longitude: 13.405, latitude: 52.52 } },
        { id: 'paris', data: { longitude: 2.3522, latitude: 48.8566 } }
      ],
      edges: [
        { id: 'date', source: 'east', target: 'west', label: 'Relationship' },
        ...reserved.map((id) => ({ id, source: 'berlin', target: 'paris' }))
      ]
    })
    f.timer.flush()
    const snapshot = f.target.snapshots.at(-1)!,
      keys = snapshot.edges.map((e) => e.key)
    expect(keys).toHaveLength(4)
    expect(new Set(keys).size).toBe(4)
    expect(snapshot.edges.filter((e) => e.id === 'date')[0].key).toBe('date')
    expect(snapshot.edges.filter((e) => e.id === 'date')[1].key).not.toBe(
      'date'
    )
    for (const id of reserved)
      expect(snapshot.edges.find((e) => e.id === id)!.key).toBe(id)
    expect(snapshot.labels.find((l) => l.ownerId === 'date')!.ownerKey).toBe(
      'date'
    )
    f.close()
  })
  it('maps cut hits back to the original edge and rejects reentrant invalidation', () => {
    const f = fixture()
    f.engine.loadGraph({
      nodes: [
        { id: 'east', data: { longitude: 179, latitude: 0 } },
        { id: 'west', data: { longitude: -179, latitude: 0 } }
      ],
      edges: [{ id: 'date', source: 'east', target: 'west' }]
    })
    f.timer.flush()
    f.target.pick = ((point: ScreenPoint, snapshot: RenderSnapshot<Data>) => ({
      type: 'edge',
      edgeId: 'date',
      edge: snapshot.edges[0],
      screenPoint: point,
      worldPoint: point
    })) as typeof f.target.pick
    const picked = f.geo.pickGeo({ x: 400, y: 300 })
    expect(picked?.hit.type).toBe('edge')
    if (picked?.hit.type === 'edge') {
      expect(picked.hit.edge.key).toBe('date')
      expect(picked.hit.edge.sourceKey).toBe('east')
      expect(picked.hit.edge.targetKey).toBe('west')
    }
    expect(picked?.endpoints).toEqual([
      { longitude: 179, latitude: 0 },
      { longitude: -179, latitude: 0 }
    ])
    const pick = f.target.pick.bind(f.target)
    f.target.pick = ((point: ScreenPoint, snapshot: RenderSnapshot<Data>) => {
      const hit = pick(point, snapshot)
      f.map.emit('move')
      return hit
    }) as typeof f.target.pick
    expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
    f.close()
  })
  it('invalidates nearest saved-work on a whole-world pan and rejects precision overflow', () => {
    const f = fixture({ worldPolicy: 'nearest' }),
      bridge = f.geo.attachSavedMode(savedModeOptions())
    const guard = bridge.captureWorkGuard()
    f.map.center = { lng: 360, lat: 0 }
    f.map.emit('move')
    f.map.emit('render')
    expect(guard.isCurrent()).toBe(false)
    expect(f.geo.getState().status).toBe('ready')
    f.map.center = { lng: 1000001, lat: 0 }
    f.map.emit('move')
    f.map.emit('render')
    expect(f.geo.getState().reason).toBe('wrapped-camera')
    f.close()
  })
  it('retains offscreen endpoints for relationship segments crossing the viewport', () => {
    const f = fixture()
    f.engine.loadGraph({
      nodes: [
        { id: 'l', data: { longitude: -50, latitude: 0 } },
        { id: 'r', data: { longitude: 50, latitude: 0 } }
      ],
      edges: [{ id: 'cross', source: 'l', target: 'r' }]
    })
    f.timer.flush()
    const edge = f.target.snapshots.at(-1)!.edges[0]
    expect(edge.sourcePoint.x).toBeLessThan(0)
    expect(edge.targetPoint.x).toBeGreaterThan(800)
    f.close()
  })
  it('shares DPR1/2 in the renderer factory and rejects clamped or misaligned map surfaces', () => {
    const f = fixture()
    f.map.ratio = 2
    f.map.canvas.width = 1600
    f.map.canvas.height = 1200
    f.map.emit('resize')
    f.map.emit('render')
    f.timer.flush()
    expect(f.geo.getState().revision?.pixelRatio).toBe(2)
    f.map.canvas.width = 1200
    f.map.emit('resize')
    f.map.emit('render')
    expect(f.geo.getState().reason).toBe('pixel-ratio-clamped')
    expect(f.geo.pickGeo({ x: 400, y: 300 })).toBeNull()
    f.close()
  })
  it('accepts native-like Point instances while refusing coordinate accessors without evaluation', () => {
    const f = fixture()
    class Point {
      constructor(
        readonly x: number,
        readonly y: number
      ) {}
    }
    expect(f.geo.pickGeo(new Point(400, 300))?.hit).toMatchObject({
      type: 'node',
      nodeId: 'a'
    })
    expect(f.geo.unprojectGeo(new Point(400, 300))).toEqual({
      longitude: 0,
      latitude: 0
    })
    const getter = vi.fn(() => 400),
      bad = { y: 300 }
    Object.defineProperty(bad, 'x', { get: getter })
    expect(() => f.geo.pickGeo(bad as ScreenPoint)).toThrow(GeoAdapterError)
    expect(getter).not.toHaveBeenCalled()
    f.close()
  })
})

function inputFixture(options: Omit<GeoInputOptions<Data>, 'surface'> = {}) {
  const f = fixture(),
    surface = new Element(f.host.ownerDocument)
  surface.style.pointerEvents = 'none'
  f.host.appendChild(surface)
  const input = f.geo.attachInput({
    ...options,
    surface: surface as unknown as HTMLElement
  })
  const click = (
    point = { x: 400, y: 300 },
    settings: Partial<MouseEvent> = {}
  ) => {
    const event = new Event('click', { cancelable: true })
    Object.assign(
      event,
      { button: 0, buttons: 0, ctrlKey: false, metaKey: false },
      settings
    )
    f.map.emit('click', { originalEvent: event, point })
  }
  return {
    ...f,
    surface,
    input,
    click,
    close: () => {
      input.dispose()
      surface.remove()
      f.close()
    }
  }
}
describe('native MapLibre input composition', () => {
  it('keeps a completed visibility barrier valid when the renderer requests its next animation sample', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) })
    Reflect.set(f.target, 'frame', { needsFrame: () => true, onError() {} })
    f.map.emit('mousemove', {
      point: { x: 400, y: 300 },
      originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
    })
    f.click()
    expect(clicked).toHaveBeenCalledOnce()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    f.close()
  })
  it('paints one unchanged own hover publication before an immediate native click and never repaints unchanged hover', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
      render = vi.spyOn(f.engine, 'render'),
      event = {
        point: { x: 400, y: 300 },
        originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
      }
    f.map.emit('mousemove', event)
    expect(f.geo.getState().revision).toBeNull()
    f.click()
    expect(render).toHaveBeenCalledOnce()
    expect(clicked).toHaveBeenCalledOnce()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    f.timer.flush()
    render.mockClear()
    f.map.emit('mousemove', event)
    expect(render).not.toHaveBeenCalled()
    f.close()
  })
  it.each([
    'styles',
    'measurements',
    'source',
    'view',
    'map',
    'style',
    'context',
    'intent'
  ] as const)(
    'retires visibility permission after foreign %s changes even when interaction is unchanged',
    (change) => {
      const clicked = vi.fn(),
        f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
        render = vi.spyOn(f.engine, 'render')
      f.map.emit('mousemove', {
        point: { x: 400, y: 300 },
        originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
      })
      if (change === 'styles') f.engine.refreshStyles()
      if (change === 'measurements')
        f.engine.updateNodeMeasurements([{ id: 'a', width: 41, height: 31 }])
      if (change === 'source') f.engine.store.addNode({ id: 'later' })
      if (change === 'view')
        f.engine.setViewFilters([
          { id: 'all', kind: 'node-filter', predicate: () => true }
        ])
      if (change === 'map') f.map.emit('move')
      if (change === 'style') f.map.emit('styledata')
      if (change === 'context') f.map.emit('webglcontextlost')
      if (change === 'intent') f.input.activate({ type: 'node', nodeId: 'b' })
      f.click()
      expect(render).not.toHaveBeenCalled()
      expect(clicked).not.toHaveBeenCalled()
      expect(f.engine.getInteractionState().selectedNodeIds).toEqual(
        change === 'intent' ? ['b'] : []
      )
      f.close()
    }
  )
  it('does not pick or clear when a foreign style update reenters the visibility paint', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) })
    f.map.emit('mousemove', {
      point: { x: 400, y: 300 },
      originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
    })
    let once = true
    f.target.renderHook = () => {
      if (once) {
        once = false
        f.engine.refreshStyles()
      }
    }
    f.click()
    expect(clicked).not.toHaveBeenCalled()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual([])
    f.close()
  })
  it('does not recursively force a frame while the engine is already rendering', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
      render = vi.spyOn(f.engine, 'render')
    f.map.emit('mousemove', {
      point: { x: 400, y: 300 },
      originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
    })
    f.target.renderHook = () => f.click()
    f.engine.render()
    expect(render).toHaveBeenCalledOnce()
    expect(clicked).not.toHaveBeenCalled()
    f.close()
  })
  it('distinguishes normal implicit capture release after pointerup from unexpected active capture loss', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
      pointer = (type: string) =>
        Object.assign(new Event(type), { pointerId: 7 })
    f.map.canvas.dispatchEvent(pointer('pointerdown'))
    f.map.canvas.dispatchEvent(pointer('pointerup'))
    f.map.canvas.dispatchEvent(pointer('lostpointercapture'))
    f.click()
    expect(clicked).toHaveBeenCalledOnce()
    f.timer.flush()
    f.map.canvas.dispatchEvent(pointer('pointerdown'))
    f.map.canvas.dispatchEvent(pointer('lostpointercapture'))
    f.click()
    expect(clicked).toHaveBeenCalledOnce()
    f.close()
  })
  it('orders native click then own selection notification despite the self-induced Geo revision change', () => {
    const calls: string[] = [],
      selection = vi.fn(() => calls.push('selection')),
      f = inputFixture({
        callbacks: () => ({
          onNodeClick: () => calls.push('click'),
          onSelectionChange: selection,
          onActivate: () => calls.push('activate')
        })
      }),
      source = JSON.stringify(f.engine.snapshot()),
      camera = f.engine.getViewport()
    f.click()
    expect(calls).toEqual(['click', 'selection', 'activate'])
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(f.geo.getState().revision).toBeNull()
    f.timer.flush()
    f.click()
    expect(selection).toHaveBeenCalledOnce()
    expect(JSON.stringify(f.engine.snapshot())).toBe(source)
    expect(f.engine.getViewport()).toBe(camera)
    f.close()
  })
  it('does not treat an invalidated Geo frame as a background selection-clearing click', () => {
    const f = inputFixture()
    f.input.activate({ type: 'node', nodeId: 'a' })
    f.timer.flush()
    f.map.emit('move')
    f.click({ x: 799, y: 599 })
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    f.close()
  })
  it('keeps controlled selection as a proposal and canonicalizes companion identities', () => {
    const proposal = vi.fn(),
      current = { selectedNodeIds: [], selectedEdgeIds: [] },
      f = inputFixture({
        selection: () => current,
        callbacks: () => ({ onSelectionChange: proposal })
      })
    f.click()
    expect(proposal).toHaveBeenCalledWith({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual([])
    f.engine.loadGraph({
      nodes: [{ id: 0 }, { id: '' }],
      edges: [{ id: 0, source: 0, target: '' }]
    })
    f.input.activate({ type: 'node', nodeId: '0' })
    expect(proposal).toHaveBeenLastCalledWith({
      selectedNodeIds: [0],
      selectedEdgeIds: []
    })
    f.input.activate({ type: 'edge', edgeId: '0' })
    expect(proposal).toHaveBeenLastCalledWith({
      selectedNodeIds: [],
      selectedEdgeIds: [0]
    })
    f.input.activate({ type: 'node', nodeId: '' })
    expect(proposal).toHaveBeenLastCalledWith({
      selectedNodeIds: [''],
      selectedEdgeIds: []
    })
    f.close()
  })
  it('lets newer source changes from click callbacks win before any old selection publication', () => {
    const changed = vi.fn()
    const f = inputFixture({
      callbacks: () => ({
        onNodeClick() {
          f.engine.store.removeNode('a')
        },
        onSelectionChange: changed
      })
    })
    f.click()
    expect(changed).not.toHaveBeenCalled()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual([])
    f.close()
  })
  it('publishes hover once, keeps focus separate and clears only its own hover on map navigation', () => {
    const changed = vi.fn(),
      focused = vi.fn(),
      f = inputFixture({
        callbacks: () => ({ onHoverChange: changed, onFocusChange: focused })
      }),
      event = {
        point: { x: 400, y: 300 },
        originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
      }
    f.map.emit('mousemove', event)
    expect(changed).toHaveBeenCalledWith({ type: 'node', nodeId: 'a' })
    expect(f.engine.getInteractionState().hoveredNodeId).toBe('a')
    expect(f.engine.getInteractionState().focusedNodeId).toBeNull()
    f.timer.flush()
    f.map.emit('mousemove', event)
    expect(changed).toHaveBeenCalledOnce()
    f.input.focus({ type: 'node', nodeId: 'b' })
    expect(focused).toHaveBeenCalledWith({ type: 'node', nodeId: 'b' })
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual([])
    f.engine.setInteractionState({
      ...f.engine.getInteractionState(),
      hoveredNodeId: 'b'
    })
    f.map.emit('move')
    expect(f.engine.getInteractionState().hoveredNodeId).toBe('b')
    f.close()
  })
  it('uses existing cancel intent guards without capturing pointers or changing map settings', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
      before = { ...f.map.calls }
    f.map.canvas.dispatchEvent(new Event('pointercancel'))
    f.click()
    expect(clicked).not.toHaveBeenCalled()
    f.map.canvas.dispatchEvent(new Event('pointerdown'))
    f.click()
    expect(clicked).toHaveBeenCalledOnce()
    expect(f.map.calls).toEqual(before)
    f.close()
  })
  it('does not own form paths, handlers, touch-action or overlay styles', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) }),
      event = Object.assign(new Event('click'), { button: 0 })
    Object.defineProperty(event, 'composedPath', {
      value: () => [{ nodeType: 1, matches: () => true }]
    })
    f.map.emit('click', { originalEvent: event, point: { x: 400, y: 300 } })
    expect(clicked).not.toHaveBeenCalled()
    f.input.disable()
    expect(f.surface.style.pointerEvents).toBe('none')
    expect(f.surface.style.touchAction).toBeUndefined()
    f.input.enable()
    f.close()
    expect(f.surface.style.pointerEvents).toBe('none')
  })
  it('rejects a second input owner and restores the sole slot after disposal', () => {
    const f = inputFixture(),
      options = { surface: f.surface as unknown as HTMLElement }
    expect(() => f.geo.attachInput(options)).toThrow(/One input owner/)
    f.input.dispose()
    const replacement = f.geo.attachInput(options)
    replacement.dispose()
    f.close()
  })
  it('leaves callbacks and source selection untouched after Geo disposal', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onNodeClick: clicked }) })
    f.geo.dispose()
    f.click()
    expect(clicked).not.toHaveBeenCalled()
    expect(f.input.disposed).toBe(true)
    expect(f.map.listenerCount()).toBe(0)
    f.close()
  })
  it('retires old click work when a callback starts a newer companion intent', () => {
    const changed = vi.fn()
    const f = inputFixture({
      callbacks: () => ({
        onNodeClick() {
          f.input.activate({ type: 'node', nodeId: 'b' })
        },
        onSelectionChange: changed
      })
    })
    f.click()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['b'])
    expect(changed).toHaveBeenCalledOnce()
    f.close()
  })
  it('reports a callback failure after a committed selection without rolling it back or retaining input listeners', () => {
    const failed = vi.fn(),
      f = inputFixture({
        callbacks: () => ({
          onSelectionChange() {
            throw Error('private details')
          },
          onError: failed
        })
      }),
      baseline = f.map.listenerCount() - 5
    f.click()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(failed).toHaveBeenCalledOnce()
    expect(String(failed.mock.calls[0][0])).not.toContain('private details')
    expect(f.input.enabled).toBe(false)
    expect(f.map.listenerCount()).toBe(baseline)
    f.close()
  })
  it('hands over the original callback error, or reports it without onError', () => {
    const thrown = Error('app bug'),
      failed = vi.fn(),
      reported = vi.fn(),
      onCanvasClick = () => {
        throw thrown
      }
    vi.stubGlobal('reportError', reported)
    try {
      const handled = inputFixture({
        callbacks: () => ({ onCanvasClick, onError: failed })
      })
      handled.click({ x: 20, y: 20 })
      expect(failed.mock.calls[0][0].cause).toBe(thrown)
      expect(reported).not.toHaveBeenCalled()
      handled.close()

      const unhandled = inputFixture({ callbacks: () => ({ onCanvasClick }) })
      unhandled.click({ x: 20, y: 20 })
      expect(reported.mock.calls).toEqual([[thrown]])
      unhandled.close()
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('clears owned hover when its source owner is filtered and releases it on input disposal', () => {
    const changed = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onHoverChange: changed }) }),
      event = {
        point: { x: 400, y: 300 },
        originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
      }
    f.map.emit('mousemove', event)
    f.timer.flush()
    f.engine.setViewFilters([
      { id: 'no-a', kind: 'node-filter', predicate: (node) => node.id !== 'a' }
    ])
    expect(f.engine.getInteractionState().hoveredNodeId).toBeNull()
    expect(changed).toHaveBeenLastCalledWith(null)
    f.engine.setViewFilters([])
    f.timer.flush()
    f.map.emit('mousemove', event)
    f.input.dispose()
    expect(f.engine.getInteractionState().hoveredNodeId).toBeNull()
    f.close()
  })
  it('cleans input during actual engine destruction without calling dead engine APIs', () => {
    const f = inputFixture()
    f.map.emit('mousemove', {
      point: { x: 400, y: 300 },
      originalEvent: Object.assign(new Event('mousemove'), { buttons: 0 })
    })
    expect(() => f.engine.destroy()).not.toThrow()
    expect(f.input.disposed).toBe(true)
    expect(f.map.listenerCount()).toBe(0)
    f.close()
  })
  it('cleans partial native input registration and releases the input slot for retry', () => {
    const f = fixture(),
      surface = new Element(f.host.ownerDocument),
      on = f.map.on
    surface.style.pointerEvents = 'none'
    f.host.appendChild(surface)
    const before = f.map.listenerCount()
    f.map.on = function (...args) {
      on.apply(this, args)
      if (args[0] === 'mousemove')
        throw Error('native partial input registration')
    }
    expect(() =>
      f.geo.attachInput({ surface: surface as unknown as HTMLElement })
    ).toThrow()
    expect(f.map.listenerCount()).toBe(before)
    f.map.on = on
    const input = f.geo.attachInput({
      surface: surface as unknown as HTMLElement
    })
    input.dispose()
    surface.remove()
    f.close()
  })
  it('never allocates a second input owner when callbacks reenter construction', () => {
    const f = fixture(),
      surface = new Element(f.host.ownerDocument)
    surface.style.pointerEvents = 'none'
    const input = f.geo.attachInput({
      surface: surface as unknown as HTMLElement,
      callbacks: () => {
        expect(() =>
          f.geo.attachInput({ surface: surface as unknown as HTMLElement })
        ).toThrow(/One input owner/)
        return {}
      }
    })
    input.dispose()
    f.close()
  })
  it('returns bounded cached source results including non-geographic and filtered owners', () => {
    const f = inputFixture(),
      nodeText = vi.fn((node: { id: string | number }) => `service ${node.id}`),
      before = JSON.stringify(f.engine.snapshot())
    const first = f.input.getResults({ query: 'service', nodeText })
    expect(first.rows.map((row) => row.key)).toEqual([
      'node:a',
      'node:b',
      'node:missing'
    ])
    expect(first.rows.find((row) => row.key === 'node:missing')).toMatchObject({
      available: true,
      description: 'missing'
    })
    expect(nodeText).toHaveBeenCalledTimes(3)
    expect(f.input.getResults({ query: 'service', nodeText })).toBe(first)
    expect(nodeText).toHaveBeenCalledTimes(3)
    f.engine.setViewFilters([
      {
        id: 'hide-a',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'a'
      }
    ])
    f.timer.flush()
    expect(
      f.input
        .getResults({ query: 'a' })
        .rows.find((row) => row.key === 'node:a')
    ).toMatchObject({
      available: true,
      description: 'filtered from the graph view'
    })
    const limited = f.input.getResults({ maxRows: 1 })
    expect(limited.rows).toHaveLength(1)
    expect(limited.message).toContain('Showing the first 1')
    expect(limited.status).toBe('filtered')
    expect(JSON.stringify(f.engine.snapshot())).toBe(before)
    f.close()
  })
  it('admits search budgets before callbacks and rejects reentrant stale text without publishing a result', () => {
    const f = inputFixture(),
      text = vi.fn(() => 'text')
    expect(
      f.input.getResults({ maxCandidates: 1, nodeText: text })
    ).toMatchObject({ status: 'error', rows: [] })
    expect(text).not.toHaveBeenCalled()
    expect(() => f.input.getResults({ query: 'x'.repeat(1025) })).toThrow(
      /budget/
    )
    expect(() => f.input.getResults({ maxCandidates: 20001 })).toThrow(
      /hard ceiling/
    )
    const reentrant = vi.fn(() => {
      f.engine.store.addNode({ id: 'new' })
      return 'text'
    })
    expect(() => f.input.getResults({ nodeText: reentrant })).toThrow(
      /source or attachment changed/
    )
    expect(reentrant).toHaveBeenCalledOnce()
    expect(
      f.input.getResults().rows.some((row) => row.key === 'node:new')
    ).toBe(true)
    expect(() =>
      f.input.getResults({ nodeText: () => 'x'.repeat(257) })
    ).toThrow(/budget/)
    f.close()
  })
  it('emits source edge click and selection callbacks through the same native intent path', () => {
    const clicked = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onEdgeClick: clicked }) })
    Reflect.set(
      f.target,
      'pick',
      (point: ScreenPoint, snapshot: RenderSnapshot<Data>) => {
        const edge = snapshot.edges[0]
        return {
          type: 'edge',
          edgeId: edge.id,
          edge,
          screenPoint: point,
          worldPoint: point
        }
      }
    )
    f.click({ x: 450, y: 250 })
    expect(clicked).toHaveBeenCalledOnce()
    expect(clicked.mock.calls[0][0]).toMatchObject({
      edgeId: 'ab',
      geo: { hit: { provenance: { kind: 'source' } } }
    })
    expect(f.engine.getInteractionState().selectedEdgeIds).toEqual(['ab'])
    f.close()
  })
  it('disposes input even when an earlier Geo state observer supersedes the disposal notification', () => {
    const f = fixture(),
      surface = new Element(f.host.ownerDocument)
    surface.style.pointerEvents = 'none'
    const off = f.geo.subscribe((state) => {
      if (state.status === 'disabled') f.engine.render()
    })
    const input = f.geo.attachInput({
      surface: surface as unknown as HTMLElement
    })
    f.handle!.dispose()
    expect(input.disposed).toBe(true)
    expect(f.map.listenerCount()).toBe(0)
    off()
    f.close()
  })
  it('does not exempt a reentrant foreign interaction write as its own selection publication', () => {
    const changed = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onSelectionChange: changed }) })
    let once = true
    const off = f.engine.onLifecycle('render:scheduled', () => {
      if (!once) return
      once = false
      f.engine.setInteractionState({
        ...f.engine.getInteractionState(),
        selectedNodeIds: ['b']
      })
    })
    f.click()
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['b'])
    expect(changed).not.toHaveBeenCalled()
    off()
    f.close()
  })
  it('validates result and activation options without accepting null defaults or retiring the input owner', () => {
    const f = inputFixture()
    expect(() =>
      f.input.getResults({ query: null as unknown as string })
    ).toThrow()
    expect(() =>
      f.input.getResults({ maxRows: null as unknown as number })
    ).toThrow()
    expect(() =>
      f.input.activate(
        { type: 'node', nodeId: 'a' },
        { selection: null as unknown as 'replace' }
      )
    ).toThrow()
    expect(() =>
      f.input.activate({ type: 'node', nodeId: 'unknown' })
    ).toThrow()
    expect(f.input.enabled).toBe(true)
    expect(f.input.getResults().rows.length).toBe(5)
    f.close()
  })
  it('reconciles only its owned logical focus after visible membership changes, preserving source selection and foreign focus', () => {
    const focused = vi.fn(),
      f = inputFixture({ callbacks: () => ({ onFocusChange: focused }) })
    f.input.activate({ type: 'node', nodeId: 'a' })
    f.input.focus({ type: 'node', nodeId: 'a' })
    f.timer.flush()
    f.engine.setViewFilters([
      {
        id: 'hide-a',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'a'
      }
    ])
    expect(f.engine.getInteractionState().focusedNodeId).toBeNull()
    expect(focused).toHaveBeenLastCalledWith(null)
    expect(f.engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(() => f.input.focus({ type: 'node', nodeId: 'a' })).toThrow(
      /visible original owner/
    )
    f.input.focus({ type: 'node', nodeId: 'b' })
    f.engine.setInteractionState({
      ...f.engine.getInteractionState(),
      focusedNodeId: 'missing'
    })
    f.engine.setViewFilters([])
    expect(f.engine.getInteractionState().focusedNodeId).toBe('missing')
    f.close()
  })
})
describe('composite map export contract', () => {
  it('fails closed when the opt-in host cannot attest its source readiness', async () => {
    const getCompositeSourceReadiness = vi.fn(
      (): GeoCompositeSourceReadiness => {
        throw new Error('host evidence unavailable')
      }
    )
    const f = fixture({ getCompositeSourceReadiness })
    const exportImage = vi.fn()
    Object.assign(f.target, { exportImage })
    const listeners = f.map.listenerCount()
    expect(f.geo.getCompositeExportCapability()).toEqual({
      status: 'unavailable',
      reason: 'not-ready',
      detail: 'source-readiness-unknown'
    })
    await expect(
      f.geo.exportComposite({ attribution: [] })
    ).rejects.toMatchObject({
      kind: 'state',
      message: 'geo-export-source-readiness-unknown'
    })
    expect(getCompositeSourceReadiness).toHaveBeenCalledWith(f.map)
    expect(exportImage).not.toHaveBeenCalled()
    expect(f.map.listenerCount()).toBe(listeners)
    f.close()
  })

  it('rechecks the host source status before copying a pending frame', async () => {
    const getCompositeSourceReadiness = vi.fn(
      (): GeoCompositeSourceReadiness => 'ready'
    )
    const f = fixture({ getCompositeSourceReadiness })
    const exportImage = vi.fn()
    Object.assign(f.target, { exportImage })
    f.map.loaded = false
    const listeners = f.map.listenerCount()
    const pending = f.geo.exportComposite({ attribution: [] })
    expect(f.map.listenerCount()).toBe(listeners + 3)
    getCompositeSourceReadiness.mockReturnValue('failed')
    f.map.emit('render')
    await expect(pending).rejects.toMatchObject({
      kind: 'state',
      message: 'geo-export-map-error'
    })
    expect(exportImage).not.toHaveBeenCalled()
    expect(f.map.listenerCount()).toBe(listeners)
    f.close()
  })

  const tiles = (map: HostMap, loaded: boolean) => {
    Object.assign(map, { areTilesLoaded: () => loaded })
  }
  it('reports availability honestly across ready, context loss, disable and disposal', () => {
    const f = fixture()
    expect(f.geo.getCompositeExportCapability()).toEqual({
      status: 'unavailable',
      reason: 'no-2d-canvas',
      detail: 'renderer-export-unsupported'
    })
    Object.assign(f.target, { exportImage: () => null })
    expect(f.geo.getCompositeExportCapability()).toEqual({
      status: 'available',
      scope: 'map+graph+attribution'
    })
    f.map.emit('webglcontextlost')
    expect(f.geo.getCompositeExportCapability()).toMatchObject({
      status: 'unavailable',
      reason: 'context-lost'
    })
    f.handle!.disable()
    expect(f.geo.getCompositeExportCapability()).toMatchObject({
      status: 'unavailable',
      reason: 'disabled'
    })
    f.close()
    expect(f.geo.getCompositeExportCapability()).toMatchObject({
      status: 'unavailable',
      reason: 'disposed'
    })
  })
  it('validates options before acquiring host listeners', async () => {
    const f = fixture(),
      listeners = f.map.listenerCount()
    for (const options of [
      { unknown: true },
      { timeoutMs: 0 },
      { timeoutMs: 120_000 },
      { maxDimension: Number.NaN },
      { attribution: 'not an array' },
      { attribution: [42] },
      { additionalAttribution: 'credits' },
      { attribution: [], additionalAttribution: ['credits'] },
      { signal: {} }
    ])
      await expect(
        f.geo.exportComposite(options as never)
      ).rejects.toMatchObject({ kind: 'options' })
    expect(f.map.listenerCount()).toBe(listeners)
    f.close()
  })
  it('keeps style provider attribution and appends application lines', () => {
    const host = (sources: Record<string, unknown>) =>
      ({ getStyle: () => ({ sources }) }) as unknown as MapLibreHost
    const provider = host({
      tiles: {
        attribution:
          '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      },
      overlay: { attribution: 'Fictional data' }
    })
    expect(
      resolveAttribution(
        compositeOptions({ additionalAttribution: ['Fictional data', 'App'] }),
        provider
      )
    ).toEqual(['OpenFreeMap © OpenStreetMap', 'Fictional data', 'App'])
    // A tag that never ends does not get into the text.
    const broken = {
      getStyle: () => ({
        sources: { tiles: { attribution: '<b>Tiles</b> by us<script src=x' } }
      })
    } as never
    expect(resolveAttribution(compositeOptions({}), broken)).toEqual([
      'Tiles by us'
    ])
    // App lines alone never stand in for a missing provider attribution.
    expect(() =>
      resolveAttribution(
        compositeOptions({ additionalAttribution: ['App'] }),
        host({ tiles: {} })
      )
    ).toThrow('geo-export-attribution-missing')
    // Explicit attribution replaces the style lines, including an explicit none.
    expect(
      resolveAttribution(compositeOptions({ attribution: [] }), provider)
    ).toEqual([])
  })
  it('times out explicitly while tiles are missing and never moves the camera', async () => {
    const f = fixture(),
      listeners = f.map.listenerCount(),
      camera = JSON.stringify([f.map.center, f.map.zoom, f.map.padding])
    tiles(f.map, false)
    const repaints = f.map.calls.repaint
    const pending = f.geo.exportComposite({ timeoutMs: 5, attribution: [] })
    expect(f.map.calls.repaint).toBe(repaints + 1)
    expect(f.geo.getState().resources.mapListeners).toBeGreaterThan(0)
    await expect(pending).rejects.toMatchObject({
      kind: 'state',
      message: 'geo-export-timeout'
    })
    expect(f.map.listenerCount()).toBe(listeners)
    expect(JSON.stringify([f.map.center, f.map.zoom, f.map.padding])).toBe(
      camera
    )
    expect(f.map.calls).toMatchObject({ fit: 0, focus: 0 })
    expect(f.map.savedCalls.jump).toBe(0)
    f.close()
  })
  it('fails fast on map errors, lost contexts, aborts and disposal', async () => {
    const f = fixture(),
      listeners = f.map.listenerCount()
    tiles(f.map, false)
    const errored = f.geo.exportComposite({ attribution: [] })
    f.map.emit('error')
    await expect(errored).rejects.toMatchObject({
      message: 'geo-export-map-error'
    })
    const controller = new AbortController()
    const aborted = f.geo.exportComposite({
      attribution: [],
      signal: controller.signal
    })
    controller.abort()
    await expect(aborted).rejects.toMatchObject({
      kind: 'stale',
      message: 'geo-export-aborted'
    })
    const lost = f.geo.exportComposite({ attribution: [], timeoutMs: 25 })
    f.map.emit('webglcontextlost')
    await expect(lost).rejects.toMatchObject({
      kind: 'state',
      message: 'geo-export-context-lost'
    })
    expect(f.map.listenerCount()).toBe(listeners)
    await expect(
      f.geo.exportComposite({ attribution: [], timeoutMs: 25 })
    ).rejects.toMatchObject({
      kind: 'state',
      message: 'geo-export-context-lost'
    })
    f.map.emit('webglcontextrestored')
    const disposed = f.geo.exportComposite({ attribution: [] })
    f.geo.dispose()
    await expect(disposed).rejects.toMatchObject({
      kind: 'stale',
      message: 'geo-export-cancelled'
    })
    expect(f.geo.getState().resources.mapListeners).toBe(0)
    expect(f.map.listenerCount()).toBeLessThanOrEqual(listeners)
    await expect(f.geo.exportComposite()).rejects.toMatchObject({
      kind: 'state'
    })
    f.engine.destroy()
  })
  it('blocks on failed native tiles until they reload or the style reloads', async () => {
    const f = fixture()
    Object.assign(f.target, { exportImage: () => null })
    const tileEvent = { sourceId: 'base', tile: { tileID: { key: '3/4/2' } } }
    f.map.emit('error', tileEvent)
    expect(f.geo.getCompositeExportCapability()).toEqual({
      status: 'unavailable',
      reason: 'missing-tiles',
      detail: '1 tile(s) failed'
    })
    await expect(
      f.geo.exportComposite({ attribution: [] })
    ).rejects.toMatchObject({ message: 'geo-export-missing-tiles' })
    f.map.emit('sourcedata', tileEvent)
    f.map.emit('render')
    expect(f.geo.getCompositeExportCapability().status).toBe('available')
    f.map.emit('error', tileEvent)
    f.map.emit('style.load')
    f.map.emit('render')
    expect(f.geo.getCompositeExportCapability().status).toBe('available')
    f.close()
  })
  it('keeps a native source error blocked until the host loads a new style', async () => {
    const f = fixture(),
      exportImage = vi.fn(),
      sourceId = 'basemap-image'
    Object.assign(f.target, { exportImage })
    f.map.emit('error', { sourceId })
    f.map.emit('render')
    expect(f.geo.getCompositeExportCapability()).toEqual({
      status: 'unavailable',
      reason: 'not-ready',
      detail: 'source-error'
    })
    await expect(
      f.geo.exportComposite({ attribution: [], timeoutMs: 25 })
    ).rejects.toMatchObject({ kind: 'state', message: 'geo-export-map-error' })
    expect(exportImage).not.toHaveBeenCalled()
    for (const sourceDataType of ['visibility', 'content', 'metadata']) {
      f.map.emit('sourcedata', { sourceId, sourceDataType })
      f.map.emit('render')
      expect(f.geo.getCompositeExportCapability()).toMatchObject({
        status: 'unavailable',
        detail: 'source-error'
      })
    }
    f.handle!.disable()
    f.handle!.enable()
    f.map.emit('render')
    await expect(
      f.geo.exportComposite({ attribution: [] })
    ).rejects.toMatchObject({
      message: 'geo-export-map-error'
    })
    expect(exportImage).not.toHaveBeenCalled()
    f.map.emit('style.load')
    f.map.emit('render')
    expect(f.geo.getCompositeExportCapability().status).toBe('available')
    f.close()
  })
  it('rejects while disabled instead of exporting graph-only pixels', async () => {
    const f = fixture()
    f.handle!.disable()
    await expect(
      f.geo.exportComposite({ attribution: [] })
    ).rejects.toMatchObject({ message: 'geo-export-disabled' })
    f.close()
  })
})
describe('optional geographic clustering', () => {
  it('collapses nearby anchors into an explained synthetic marker without touching source or camera', () => {
    const f = fixture(),
      source = JSON.stringify(f.engine.snapshot()),
      fits = f.map.calls.fit
    expect(f.geo.getState().clusters).toEqual([])
    f.geo.setClustering({ radiusPx: 200 })
    f.timer.flush()
    f.map.emit('render')
    const state = f.geo.getState()
    expect(state.status).toBe('ready')
    expect(state.clusters).toHaveLength(1)
    const [cluster] = state.clusters
    expect(cluster).toMatchObject({
      count: 2,
      members: ['a', 'b'],
      spiderfied: false
    })
    const painted = f.target.snapshots.at(-1)!
    expect(painted.nodes.map((n) => n.id)).toEqual([cluster!.id])
    expect(painted.labels.map((l) => l.text)).toContain('2 locations')
    expect(painted.edges).toHaveLength(0)
    expect(state.omissions).toContainEqual(
      expect.objectContaining({ id: 'ab', reason: 'cluster-internal' })
    )
    const marker = painted.nodes[0]!.position
    const picked = f.geo.pickGeo(marker)!
    expect(picked.cluster?.id).toBe(cluster!.id)
    expect(picked.hit.type).toBe('canvas')
    expect(f.engine.pick(marker)?.type).toBe('canvas')
    expect(JSON.stringify(f.engine.snapshot())).toBe(source)
    expect(f.map.calls.fit).toBe(fits)
    f.geo.fitGeoCluster(cluster!.id)
    expect(f.map.calls.fit).toBe(fits + 1)
    f.close()
  })
  it('lifts member selection onto the marker and restores originals when disabled', () => {
    const f = fixture()
    f.geo.setClustering({ radiusPx: 200 })
    f.timer.flush()
    f.map.emit('render')
    f.engine.setInteractionState({ selectedNodeIds: ['a'] })
    f.timer.flush()
    f.map.emit('render')
    const id = f.geo.getState().clusters[0]!.id
    expect(f.target.snapshots.at(-1)!.interaction.selectedNodeIds).toEqual([
      'a',
      id
    ])
    f.geo.setClustering(null)
    f.timer.flush()
    f.map.emit('render')
    expect(f.geo.getState().clusters).toEqual([])
    expect(f.target.snapshots.at(-1)!.nodes.map((n) => n.id)).toEqual([
      'a',
      'b'
    ])
    f.close()
  })
  it('fans out identical locations around their true anchor and keeps original picks', () => {
    const f = fixture({
      read: (node) => (node.data ? { longitude: 5, latitude: 5 } : undefined)
    })
    f.geo.setClustering({})
    f.timer.flush()
    f.map.emit('render')
    const [cluster] = f.geo.getState().clusters
    expect(cluster).toMatchObject({
      count: 2,
      spiderfied: true,
      anchor: { longitude: 5, latitude: expect.closeTo(5, 9) }
    })
    const painted = f.target.snapshots.at(-1)!,
      a = painted.nodes.find((n) => n.id === 'a')!,
      b = painted.nodes.find((n) => n.id === 'b')!
    expect(
      Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y)
    ).toBeGreaterThan(20)
    const picked = f.geo.pickGeo(a.position)!
    expect(picked.hit).toMatchObject({ type: 'node', nodeId: 'a' })
    expect(picked.anchor).toEqual({ longitude: 5, latitude: 5 })
    f.close()
  })
  function nearDateline(worldPolicy: 'single' | 'nearest') {
    const f = fixture({
      worldPolicy,
      read: (node) =>
        node.id === 'a'
          ? { longitude: 178.3, latitude: 0 }
          : node.id === 'b'
            ? { longitude: -178.3, latitude: 0 }
            : undefined
    })
    // Flat projection at MapLibre's zoom scale instead of HostMap's fixed linear test scale.
    f.map.project = ({ lng, lat }) => ({
      x: 400 + (lng - f.map.center.lng) * ((512 * 2 ** f.map.zoom) / 360),
      y: 300 - lat
    })
    const move = (lng: number, zoom: number) => {
      f.map.center = { lng, lat: 0 }
      f.map.zoom = zoom
      f.map.emit('move')
      f.timer.flush()
      f.map.emit('render')
      expect(f.geo.getState().status).toBe('ready')
      return f.geo.getState().clusters
    }
    f.geo.setClustering({ radiusPx: 40 })
    return { ...f, move }
  }

  it('keeps membership through both zoom hysteresis thresholds without moving the camera itself', () => {
    const f = nearDateline('nearest')
    const [cluster] = f.move(180, 3)
    expect(cluster?.members).toEqual(['a', 'b'])
    for (const zoom of [3.24, 3.26, 3.34, 3.26]) {
      const [current] = f.move(180, zoom)
      expect(current?.id).toBe(cluster?.id)
      expect(current?.members).toEqual(['a', 'b'])
    }
    expect(f.move(180, 3.36)).toEqual([])
    for (const zoom of [3.26, 3.24, 3.16, 3.24])
      expect(f.move(180, zoom)).toEqual([])
    expect(f.move(180, 3.14)[0]?.id).toBe(cluster?.id)
    expect(f.map.calls).toMatchObject({ fit: 0, focus: 0 })
    expect(f.map.savedCalls.jump).toBe(0)
    expect(f.timer.pending.size).toBe(0)
    f.close()
    expect(f.map.listenerCount()).toBe(0)
  })

  it('clusters the drawn copies at the dateline and admits only visible source provenance', () => {
    const single = nearDateline('single')
    expect(single.move(180, 3)).toEqual([])
    single.close()

    const f = nearDateline('nearest'),
      source = f.engine.snapshot()
    expect(f.move(0, 3)).toEqual([])
    const [cluster] = f.move(180, 3)
    expect(cluster?.members).toEqual(['a', 'b'])
    expect(Math.abs(cluster!.anchor.longitude)).toBeCloseTo(180, 6)
    expect(f.geo.projectGeo(cluster!.anchor)).toEqual({ x: 400, y: 300 })
    expect(f.move(-180, 3)[0]?.id).toBe(cluster!.id)
    f.engine.setViewFilters([
      { id: 'b', kind: 'node-filter', predicate: (node) => node.id !== 'b' }
    ])
    expect(f.move(180, 3)).toEqual([])
    f.engine.setViewFilters([])
    expect(f.move(180, 3)[0]?.members).toEqual(['a', 'b'])
    f.engine.setViewGroups({
      groups: [{ id: 'ports', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['ports']
    })
    expect(f.move(180, 3)).toEqual([])
    expect(f.geo.getState().omissions).toContainEqual(
      expect.objectContaining({ reason: 'synthetic' })
    )
    expect(f.engine.snapshot()).toEqual(source)
    f.close()
  })

  it('rejects invalid clustering options', () => {
    const f = fixture()
    for (const options of [
      { radiusPx: 2 },
      { minPoints: 1 },
      { spiderfyMax: 100 },
      { other: 1 }
    ])
      expect(() => f.geo.setClustering(options as never)).toThrow(
        GeoAdapterError
      )
    f.close()
  })
})
