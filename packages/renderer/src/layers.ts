import type { RenderSnapshot } from './contract.js'
import type { GraphSvgPrimitive, SvgWriter } from './svg-primitives.js'
import { colorOver } from './opaque-color.js'
import { svgNumber } from './svg-primitives.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type WorldPoint,
  type ViewportState
} from './viewport.js'

export type GraphLayerCoordinates = 'screen' | 'world'
/**
 * Canvas layer paint slots: `background` before edges, `underlay` between
 * edges and nodes, `decoration` after nodes but below labels (e.g. selection
 * or focus rings that must not cover text), and `overlay` above everything.
 */
export type CanvasLayerOrder =
  'background' | 'underlay' | 'decoration' | 'overlay'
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
  /**
   * The layer takes every place from the snapshot that it gets. A map adapter
   * then shows it without its name in `geoLayerIds`.
   */
  readonly fitsMaps?: boolean
  dispose?(): void
}
/** A world rectangle that a layer fills, with extra room in CSS pixels. */
export interface GraphLayerBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** For parts that keep their screen size, such as a name on the border. */
  readonly margin?: {
    readonly top?: number
    readonly right?: number
    readonly bottom?: number
    readonly left?: number
  }
}
export interface CanvasGraphLayer<
  NodeData = unknown,
  EdgeData = unknown
> extends LayerBase {
  readonly type: 'canvas'
  readonly order?: CanvasLayerOrder
  /**
   * World rectangles that the layer fills, also when it draws in screen
   * coordinates. `fitToView({ extent: 'rendered' })`
   * and the export of a whole graph make room for them. Without it, content
   * outside the nodes, edges and labels can be cut off. Return the same number
   * of rectangles at every zoom.
   */
  bounds?(
    context: GraphLayerContext<NodeData, EdgeData>
  ): readonly GraphLayerBounds[]
  /**
   * World rectangles that a `background` or `underlay` layer fills with a color.
   * Labels in them draw their halo in that color instead of the background
   * color. Use hex or `rgb()` colors, translucent ones included.
   */
  labelBackgrounds?(context: GraphLayerContext<NodeData, EdgeData>): readonly {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
    readonly fill: string
    readonly opacity?: number
  }[]
  /** Pure declarative export; HTML is never serialized. */
  svg?(
    context: GraphLayerContext<NodeData, EdgeData>
  ): readonly GraphSvgPrimitive[]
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
  /** Hand wheel to the graph while leaving other native controls exclusive. */
  readonly wheel?: 'exclusive' | 'graph'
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
  // Exclusive native controls must also isolate hosts using Mouse/Touch events.
  'mousedown',
  'touchstart',
  'touchmove',
  'touchend',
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
  private exportDrawing = false
  constructor(private readonly invalidate: () => void) {}

  add(
    layer: GraphLayer<N, E>,
    options: { readonly enabled?: boolean } = {}
  ): GraphLayerHandle {
    if (this.exportDrawing)
      throw new Error('Layer registry cannot change during export drawing.')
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
          !['background', 'underlay', 'decoration', 'overlay'].includes(
            layer.order
          )))
    )
      throw new TypeError('Invalid Canvas layer.')
    if (
      layer.type === 'canvas' &&
      layer.bounds !== undefined &&
      typeof layer.bounds !== 'function'
    )
      throw new TypeError('Layer bounds must be a function.')
    if (
      layer.type === 'canvas' &&
      layer.labelBackgrounds !== undefined &&
      typeof layer.labelBackgrounds !== 'function'
    )
      throw new TypeError('labelBackgrounds must be a function.')
    if (
      layer.type === 'html' &&
      (typeof layer.mount !== 'function' ||
        (layer.input !== undefined &&
          !['pass-through', 'exclusive'].includes(layer.input)) ||
        (layer.wheel !== undefined &&
          !['exclusive', 'graph'].includes(layer.wheel)))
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
          if (this.exportDrawing)
            throw new Error(
              'Layer registry cannot change during export drawing.'
            )
          if (entry.disposed) throw new Error(`Layer ${id} is disposed.`)
          if (entry.enabled) return
          entry.enabled = true
          this.invalidate()
        },
        disable: () => {
          if (this.exportDrawing)
            throw new Error(
              'Layer registry cannot change during export drawing.'
            )
          if (!entry.enabled) return
          entry.enabled = false
          try {
            this.stop(entry)
          } finally {
            this.invalidate()
          }
        },
        dispose: () => {
          if (this.exportDrawing)
            throw new Error(
              'Layer registry cannot change during export drawing.'
            )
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
  hasEnabledLayers(type?: 'canvas' | 'html'): boolean {
    for (const { enabled, disposed, layer } of this.entries.values())
      if (enabled && !disposed && (!type || layer.type === type)) return true
    return false
  }

  isEnabled(id: string): boolean {
    return this.entries.get(id)?.enabled === true
  }

  omittedLayerIds(): readonly string[] {
    return Object.freeze(
      [...this.entries.values()]
        .filter((entry) => entry.enabled && entry.session?.root)
        .map((entry) => entry.handle.id)
    )
  }
  /** What enabled Canvas layers fill. `selected` limits it to some layers. */
  bounds(
    snapshot: RenderSnapshot<N, E>,
    selected?: ReadonlySet<string>
  ): readonly GraphLayerBounds[] {
    const result: GraphLayerBounds[] = []
    for (const { layer, enabled, disposed } of this.entries.values()) {
      if (
        !enabled ||
        disposed ||
        layer.type !== 'canvas' ||
        !layer.bounds ||
        (selected && !selected.has(layer.id))
      )
        continue
      for (const bounds of layer.bounds(this.context(snapshot, () => {}))) {
        const { x, y, width, height, margin = {} } = bounds
        if (
          ![x, y, width, height].every(Number.isFinite) ||
          ![width, height, ...Object.values(margin)].every(
            (value) => value === undefined || (value >= 0 && value < Infinity)
          )
        )
          throw new TypeError(`Layer ${layer.id} has invalid bounds.`)
        result.push(bounds)
      }
    }
    return result
  }
  /** The color behind a label, for its halo. `selected` limits the layers. */
  labelBackground(
    snapshot: RenderSnapshot<N, E>,
    selected?: ReadonlySet<string>
  ): (label: { readonly screenPoint: ScreenPoint }) => string {
    const { theme } = snapshot
    const backgroundColor = theme.labelHaloColor ?? theme.backgroundColor
    const areas = (['background', 'underlay'] as const).flatMap((order) =>
      [...this.entries.values()].flatMap(({ layer, enabled, disposed }) =>
        enabled &&
        !disposed &&
        layer.type === 'canvas' &&
        layer.order === order &&
        layer.labelBackgrounds &&
        (!selected || selected.has(layer.id))
          ? layer.labelBackgrounds(this.context(snapshot, () => {}))
          : []
      )
    )
    if (areas.length === 0) return () => backgroundColor
    return ({ screenPoint }) =>
      colorOver(
        backgroundColor,
        areas,
        screenToWorld(snapshot.viewport, screenPoint)
      )
  }
  /** Layers whose content can lie outside the exported area. */
  unboundedLayerIds(ids: readonly string[]): readonly string[] {
    return Object.freeze(
      ids.filter((id) => {
        const layer = this.entries.get(id)?.layer
        return !(layer?.type === 'canvas' && layer.bounds)
      })
    )
  }
  exportInfo(): readonly {
    readonly id: string
    readonly type: 'canvas' | 'html'
    readonly mounted: boolean
    readonly enabled: boolean
  }[] {
    return Object.freeze(
      [...this.entries.values()]
        .filter((entry) => !entry.disposed)
        .map((entry) =>
          Object.freeze({
            id: entry.handle.id,
            type: entry.layer.type,
            mounted: entry.session !== null && !entry.session.closed,
            enabled: entry.enabled
          })
        )
    )
  }
  drawSvg(
    order: CanvasLayerOrder,
    writer: SvgWriter,
    snapshot: RenderSnapshot<N, E>,
    selected: ReadonlySet<string>
  ): readonly string[] {
    const included: string[] = []
    for (const entry of this.entries.values()) {
      const layer = entry.layer
      if (
        !entry.enabled ||
        entry.disposed ||
        !entry.session ||
        layer.type !== 'canvas' ||
        !selected.has(layer.id) ||
        (layer.order ?? 'overlay') !== order ||
        !layer.svg
      )
        continue
      if (typeof layer.svg !== 'function')
        throw new TypeError('Layer svg must be a function.')
      this.exportDrawing = true
      try {
        const view = snapshot.viewport
        const transform =
          layer.coordinates === 'world'
            ? ` transform="matrix(${svgNumber(view.zoom)} 0 0 ${svgNumber(view.zoom)} ${svgNumber(view.width / 2 - view.center.x * view.zoom)} ${svgNumber(view.height / 2 - view.center.y * view.zoom)})"`
            : ''
        writer.append(`<g${transform}>`)
        writer.primitives(layer.svg(this.context(snapshot, () => {})))
        writer.append('</g>', 0)
        included.push(layer.id)
      } finally {
        this.exportDrawing = false
      }
    }
    return included
  }
  drawCanvas(
    order: CanvasLayerOrder,
    canvas: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<N, E>,
    exporting?: ReadonlySet<string>
  ): void {
    for (const entry of [...this.entries.values()]) {
      const layer = entry.layer
      if (
        !entry.enabled ||
        entry.disposed ||
        layer.type !== 'canvas' ||
        (exporting !== undefined && !exporting.has(layer.id)) ||
        (layer.order ?? 'overlay') !== order
      )
        continue
      if (exporting === undefined) this.ensureSession(entry, snapshot)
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
        this.exportDrawing = exporting !== undefined
        layer.draw(
          canvas,
          this.context(
            snapshot,
            exporting === undefined ? this.invalidate : () => {}
          )
        )
      } finally {
        this.exportDrawing = false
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
  private context(
    snapshot: RenderSnapshot<N, E>,
    invalidate = this.invalidate
  ): GraphLayerContext<N, E> {
    return Object.freeze({
      snapshot,
      viewport: snapshot.viewport,
      worldToScreen: (point: WorldPoint) =>
        worldToScreen(snapshot.viewport, point),
      screenToWorld: (point: ScreenPoint) =>
        screenToWorld(snapshot.viewport, point),
      invalidate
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
        if (layer.wheel === 'graph')
          root.setAttribute('data-graphora-wheel', 'graph')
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
            if (name === 'wheel' && layer.wheel === 'graph') continue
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
