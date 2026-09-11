import type { RenderSnapshot } from './contract.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type WorldPoint,
  type ViewportState
} from './viewport.js'

export type GraphLayerCoordinates = 'screen' | 'world'
export type CanvasLayerOrder = 'background' | 'underlay' | 'overlay'
export interface GraphLayerContext<NodeData = unknown, EdgeData = unknown> {
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState
  worldToScreen(point: WorldPoint): ScreenPoint
  screenToWorld(point: ScreenPoint): WorldPoint
  invalidate(): void
}
export interface GraphLayerMountContext<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphLayerContext<NodeData, EdgeData> {
  readonly signal: AbortSignal
  onCleanup(cleanup: () => void): void
}
interface LayerBase {
  readonly id: string
  readonly coordinates?: GraphLayerCoordinates
  dispose?(): void
}
export interface CanvasGraphLayer<
  NodeData = unknown,
  EdgeData = unknown
> extends LayerBase {
  readonly type: 'canvas'
  readonly order?: CanvasLayerOrder
  mount?(
    context: GraphLayerMountContext<NodeData, EdgeData>
  ): void | (() => void)
  draw(
    context: CanvasRenderingContext2D,
    layer: GraphLayerContext<NodeData, EdgeData>
  ): void
}
export interface HtmlGraphLayer<
  NodeData = unknown,
  EdgeData = unknown
> extends LayerBase {
  readonly type: 'html'
  readonly input?: 'pass-through' | 'exclusive'
  mount(
    root: HTMLElement,
    context: GraphLayerMountContext<NodeData, EdgeData>
  ): void | (() => void)
  update?(
    root: HTMLElement,
    context: GraphLayerContext<NodeData, EdgeData>
  ): void
}
export type GraphLayer<NodeData = unknown, EdgeData = unknown> =
  CanvasGraphLayer<NodeData, EdgeData> | HtmlGraphLayer<NodeData, EdgeData>
export interface GraphLayerHandle {
  readonly id: string
  readonly enabled: boolean
  readonly disposed: boolean
  enable(): void
  disable(): void
  dispose(): void
}
interface Session {
  readonly controller: AbortController
  readonly cleanups: Array<() => void>
  root?: HTMLElement
  closed: boolean
}
interface Entry<N, E> {
  readonly layer: GraphLayer<N, E>
  readonly sequence: number
  readonly handle: GraphLayerHandle
  enabled: boolean
  disposed: boolean
  session: Session | null
}
const installed = new WeakSet<object>()
const inputEvents = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'click',
  'dblclick',
  'contextmenu',
  'wheel',
  'keydown',
  'keyup'
] as const

/** Internal renderer-owned registration and mounted-resource lifecycle. */
export class CanvasLayerRuntime<N, E> {
  private readonly entries = new Map<string, Entry<N, E>>()
  private sequence = 0
  private host: HTMLElement | null = null
  private previousPosition: string | null = null
  private destroyed = false
  constructor(private readonly invalidate: () => void) {}

  add(
    layer: GraphLayer<N, E>,
    options: { readonly enabled?: boolean } = {}
  ): GraphLayerHandle {
    if (this.destroyed) throw new Error('Layer runtime is destroyed.')
    if (typeof layer.id !== 'string' || layer.id.trim() === '')
      throw new TypeError('Layer id must be nonempty.')
    if (!['canvas', 'html'].includes(layer.type))
      throw new TypeError('Unknown layer type.')
    if (
      layer.coordinates !== undefined &&
      !['world', 'screen'].includes(layer.coordinates)
    )
      throw new TypeError('Unknown layer coordinates.')
    if (
      layer.type === 'canvas' &&
      (typeof layer.draw !== 'function' ||
        (layer.order !== undefined &&
          !['background', 'underlay', 'overlay'].includes(layer.order)))
    )
      throw new TypeError('Invalid Canvas layer.')
    if (
      layer.type === 'html' &&
      (typeof layer.mount !== 'function' ||
        (layer.input !== undefined &&
          !['pass-through', 'exclusive'].includes(layer.input)))
    )
      throw new TypeError('Invalid HTML layer.')
    if (options.enabled !== undefined && typeof options.enabled !== 'boolean')
      throw new TypeError('enabled must be boolean.')
    const id = layer.id
    if (this.entries.has(id) || installed.has(layer))
      throw new Error(`Layer ${id} is already installed.`)
    const entry: Entry<N, E> = {
      layer,
      sequence: this.sequence++,
      enabled: options.enabled !== false,
      disposed: false,
      session: null,
      handle: Object.freeze({
        id,
        get enabled() {
          return entry.enabled
        },
        get disposed() {
          return entry.disposed
        },
        enable: () => {
          if (entry.disposed) throw new Error(`Layer ${id} is disposed.`)
          if (entry.enabled) return
          entry.enabled = true
          this.invalidate()
        },
        disable: () => {
          if (!entry.enabled) return
          entry.enabled = false
          try {
            this.stop(entry)
          } finally {
            this.invalidate()
          }
        },
        dispose: () => {
          if (entry.disposed) return
          entry.disposed = true
          entry.enabled = false
          const errors: unknown[] = []
          attempt(() => this.stop(entry), errors)
          attempt(() => layer.dispose?.(), errors)
          this.entries.delete(id)
          installed.delete(layer)
          attempt(this.invalidate, errors)
          throwErrors(errors)
        }
      })
    }
    this.entries.set(id, entry)
    installed.add(layer)
    try {
      this.invalidate()
    } catch (error) {
      const errors: unknown[] = [error]
      attempt(() => entry.handle.dispose(), errors)
      throwErrors(errors)
    }
    return entry.handle
  }
  mount(host: HTMLElement): void {
    this.host = host
  }
  unmount(): void {
    const errors: unknown[] = []
    for (const entry of [...this.entries.values()])
      attempt(() => this.stop(entry), errors)
    this.restorePosition()
    this.host = null
    throwErrors(errors)
  }
  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    const errors: unknown[] = []
    attempt(() => this.unmount(), errors)
    for (const entry of [...this.entries.values()])
      attempt(() => entry.handle.dispose(), errors)
    throwErrors(errors)
  }
  omittedLayerIds(): readonly string[] {
    return Object.freeze(
      [...this.entries.values()]
        .filter((entry) => entry.enabled && entry.session?.root)
        .map((entry) => entry.handle.id)
    )
  }
  drawCanvas(
    order: CanvasLayerOrder,
    canvas: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<N, E>
  ): void {
    for (const entry of [...this.entries.values()]) {
      const layer = entry.layer
      if (
        !entry.enabled ||
        entry.disposed ||
        layer.type !== 'canvas' ||
        (layer.order ?? 'overlay') !== order
      )
        continue
      this.ensureSession(entry, snapshot)
      if (!entry.enabled || entry.disposed || !entry.session) continue
      canvas.save()
      canvas.beginPath()
      try {
        if (layer.coordinates === 'world') {
          const view = snapshot.viewport
          canvas.transform(
            view.zoom,
            0,
            0,
            view.zoom,
            view.width / 2 - view.center.x * view.zoom,
            view.height / 2 - view.center.y * view.zoom
          )
        }
        layer.draw(canvas, this.context(snapshot))
      } finally {
        canvas.restore()
        canvas.beginPath()
      }
    }
  }
  drawHtml(snapshot: RenderSnapshot<N, E>): void {
    for (const entry of [...this.entries.values()]) {
      if (!entry.enabled || entry.disposed || entry.layer.type !== 'html')
        continue
      this.ensureSession(entry, snapshot)
      const root = entry.session?.root
      if (!entry.enabled || entry.disposed || !root) continue
      this.positionRoot(root, entry.layer, snapshot)
      entry.layer.update?.(root, this.context(snapshot))
    }
  }
  private context(snapshot: RenderSnapshot<N, E>): GraphLayerContext<N, E> {
    return Object.freeze({
      snapshot,
      viewport: snapshot.viewport,
      worldToScreen: (point: WorldPoint) =>
        worldToScreen(snapshot.viewport, point),
      screenToWorld: (point: ScreenPoint) =>
        screenToWorld(snapshot.viewport, point),
      invalidate: this.invalidate
    })
  }
  private ensureSession(
    entry: Entry<N, E>,
    snapshot: RenderSnapshot<N, E>
  ): void {
    if (entry.session || !this.host) return
    const session: Session = {
      controller: new AbortController(),
      cleanups: [],
      closed: false
    }
    entry.session = session
    const onCleanup = (callback: () => void) => {
      if (typeof callback !== 'function')
        throw new TypeError('Cleanup must be a function.')
      if (session.closed) callback()
      else session.cleanups.push(callback)
    }
    const context = Object.freeze({
      ...this.context(snapshot),
      signal: session.controller.signal,
      onCleanup
    })
    try {
      const layer = entry.layer
      let cleanup: void | (() => void)
      if (layer.type === 'html') {
        const host = this.host
        const computed =
          host.ownerDocument.defaultView?.getComputedStyle(host).position ??
          (host.style.position || 'static')
        if (computed === 'static' && this.previousPosition === null) {
          this.previousPosition = host.style.position
          host.style.position = 'relative'
        }
        const root = host.ownerDocument.createElement('div')
        session.root = root
        root.setAttribute('data-graphora-layer', entry.handle.id)
        root.style.position = 'absolute'
        root.style.left = '0px'
        root.style.top = '0px'
        root.style.transformOrigin = '0 0'
        root.style.zIndex = String(entry.sequence + 1)
        root.style.pointerEvents = layer.input === 'exclusive' ? 'auto' : 'none'
        onCleanup(() => root.remove())
        if (layer.input === 'exclusive') {
          const stop = (event: Event) => event.stopPropagation()
          for (const name of inputEvents) {
            root.addEventListener(name, stop)
            onCleanup(() => root.removeEventListener(name, stop))
          }
        }
        this.positionRoot(root, layer, snapshot)
        host.appendChild(root)
        cleanup = layer.mount(root, context)
      } else cleanup = layer.mount?.(context)
      if (cleanup !== undefined) onCleanup(cleanup)
    } catch (error) {
      const errors: unknown[] = [error]
      if (entry.session === session) {
        entry.enabled = false
        attempt(() => this.stop(entry), errors)
      } else {
        attempt(() => this.closeSession(session), errors)
      }
      throwErrors(errors)
    }
  }
  private positionRoot(
    root: HTMLElement,
    layer: HtmlGraphLayer<N, E>,
    snapshot: RenderSnapshot<N, E>
  ): void {
    const view = snapshot.viewport
    root.style.transform =
      layer.coordinates === 'world'
        ? `matrix(${view.zoom},0,0,${view.zoom},${view.width / 2 - view.center.x * view.zoom},${view.height / 2 - view.center.y * view.zoom})`
        : 'none'
  }
  private stop(entry: Entry<N, E>): void {
    const session = entry.session
    entry.session = null
    try {
      if (session) this.closeSession(session)
    } finally {
      if (![...this.entries.values()].some((item) => item.session?.root))
        this.restorePosition()
    }
  }
  private closeSession(session: Session): void {
    if (session.closed) return
    session.closed = true
    const errors: unknown[] = []
    attempt(() => session.controller.abort(), errors)
    for (const cleanup of session.cleanups.splice(0).reverse())
      attempt(cleanup, errors)
    throwErrors(errors)
  }
  private restorePosition(): void {
    if (
      this.host &&
      this.previousPosition !== null &&
      this.host.style.position === 'relative'
    )
      this.host.style.position = this.previousPosition
    this.previousPosition = null
  }
}
function attempt(callback: () => void, errors: unknown[]): void {
  try {
    callback()
  } catch (error) {
    errors.push(error)
  }
}
function throwErrors(errors: unknown[]): void {
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1)
    throw new AggregateError(errors, 'Layer cleanup failed.')
}
