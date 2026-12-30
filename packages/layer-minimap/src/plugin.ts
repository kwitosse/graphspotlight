import type { Point } from '@graphspotlight/core'
import type { GraphExtension, GraphEngine } from '@graphspotlight/engine'
import { graphSurface, keepFitsClearOf } from '@graphspotlight/engine/internal'
import type {
  GraphLayer,
  GraphLayerHandle,
  HtmlGraphLayer,
  GraphLayerContext,
  ResolvedTheme,
  ViewportPartial,
  ViewportState
} from '@graphspotlight/renderer'
import { focusFromPointer } from '@graphspotlight/renderer/internal'
import {
  createMinimapContent,
  minimapToWorld,
  positionMinimapViewport,
  type MinimapModel,
  type MinimapModelOptions,
  type ResolvedMinimapModel
} from './model.js'
import {
  captureAppearance,
  paintMinimapContent,
  useGraphNodes,
  type MinimapAppearance,
  type MinimapPalette
} from './appearance.js'

export interface MinimapLayerRegistrar<N = unknown, E = unknown> {
  addLayer(layer: GraphLayer<N, E>): GraphLayerHandle
}
let instructionSequence = 0
/** With more nodes and edges than this, a new graph is drawn a frame later. */
const MANY_ITEMS = 2000

/** The largest part of the width of a graph that an overview on it takes. */
const LARGEST_SHARE = 0.35
const SMALLEST_WIDTH = 100
/** Padding and border of the panel, both sides together. */
const PANEL_FRAME = 14

const HIDDEN_TEXT =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'

function themePalette(theme: ResolvedTheme): MinimapPalette {
  return {
    panelBackground: theme.backgroundColor,
    panelText: theme.label.fill,
    panelBorder: theme.edge.stroke,
    background: theme.backgroundColor,
    edgeStroke: theme.edge.stroke,
    nodeFill: theme.node.fill
  }
}
export interface MinimapPluginOptions<
  N = unknown,
  E = unknown
> extends MinimapModelOptions {
  readonly renderer: MinimapLayerRegistrar<N, E>
  readonly id?: string
  readonly label?: string
  readonly container?: HTMLElement
  readonly corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  readonly margin?: number
  readonly appearance?: MinimapAppearance<N, E>
  /**
   * Show only the overview. Leaves out the zoom buttons, keeps the status text
   * for screen readers, and takes its colors from the graph's theme unless
   * `appearance.palette` is set. It is 180 by 120 pixels instead of 200 by 140
   * unless you set a size. Defaults to false.
   */
  readonly compact?: boolean
  /** Called after people move or zoom the camera with the overview. */
  readonly onViewportChange?: (viewport: ViewportState) => void
}

/** The appearance can change before or after installation. */
export interface MinimapPlugin<N = unknown, E = unknown> extends GraphExtension<
  N,
  E
> {
  /** Replace appearance settings and schedule a redraw of mounted overviews. */
  setAppearance(appearance: MinimapAppearance<N, E>): void
  /** Redraw after application state used by a visual or style callback changes. */
  invalidate(): void
}

/** Scoped optional minimap; public layer snapshots remain the only render source. */
export function createMinimapPlugin<N = unknown, E = unknown>(
  options: MinimapPluginOptions<N, E>
): MinimapPlugin<N, E> {
  const renderer = options.renderer,
    container = options.container
  const id = options.id ?? 'graphora-minimap',
    label = options.label ?? 'Graph overview',
    margin = options.margin ?? 8,
    corner = options.corner ?? 'bottom-right'
  if (
    typeof id !== 'string' ||
    id.trim() === '' ||
    typeof label !== 'string' ||
    label.trim() === ''
  )
    throw new Error('Minimap identity and label must be nonempty.')
  if (
    !Number.isFinite(margin) ||
    margin < 0 ||
    !['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(corner)
  )
    throw new Error('Invalid minimap placement.')
  const config = {
    width: options.width ?? (options.compact ? 180 : 200),
    height: options.height ?? (options.compact ? 120 : 140),
    padding: options.padding ?? 12,
    bounds:
      options.bounds === undefined
        ? undefined
        : Object.freeze({ ...options.bounds })
  }
  // Validate dimensions before installation, including for an initially empty graph.
  if (
    !Number.isFinite(config.width) ||
    !Number.isFinite(config.height) ||
    config.width <= 0 ||
    config.height <= 0 ||
    !Number.isFinite(config.padding) ||
    config.padding < 0 ||
    2 * config.padding >= Math.min(config.width, config.height)
  )
    throw new Error('Invalid minimap dimensions.')
  /** Without a size of its own, an overview on a narrow graph is smaller. */
  const sizeOn = (engine: GraphEngine<N, E>) => {
    const surface = graphSurface(engine)
    const room =
      options.width === undefined &&
      options.height === undefined &&
      surface &&
      (!container || surface.contains(container))
        ? Math.round(engine.getViewport().width * LARGEST_SHARE)
        : 0
    if (room === 0 || room >= config.width) return config
    const width = Math.max(SMALLEST_WIDTH, room)
    return {
      width,
      height: Math.round((width * config.height) / config.width)
    }
  }
  let appearance = captureAppearance(options.appearance ?? {})
  const mounted = new Set<() => void>()
  const invalidate = () => {
    for (const update of mounted) update()
  }
  return {
    id,
    category: 'plugin',
    setAppearance(next) {
      appearance = captureAppearance(next)
      invalidate()
    },
    invalidate,
    activate(scope) {
      // The panel appears with the first frame. Its place is kept free until
      // then, so the first fit is right and the graph is not drawn twice.
      let panel: HTMLElement | null =
        container && options.compact
          ? placeholder(container, sizeOn(scope.engine))
          : null
      scope.onCleanup(() => panel?.remove())
      const layer = createLayer(
        scope.engine,
        id,
        label,
        container,
        corner,
        margin,
        config,
        () => sizeOn(scope.engine),
        () => appearance,
        mounted,
        options.compact === true,
        options.onViewportChange,
        (element) => {
          panel?.remove()
          panel = element
        }
      )
      const handle = renderer.addLayer(layer)
      scope.onCleanup(() => handle.dispose())
      scope.onCleanup(keepFitsClearOf(scope.engine, () => panel))
    }
  }
}

function placeholder(
  container: HTMLElement,
  { width, height }: { readonly width: number; readonly height: number }
): HTMLElement {
  const element = container.ownerDocument.createElement('div')
  element.style.cssText = `visibility:hidden;width:${width + PANEL_FRAME}px;height:${height + PANEL_FRAME}px;`
  container.append(element)
  return element
}

function createLayer<N, E>(
  engine: GraphEngine<N, E>,
  id: string,
  label: string,
  container: HTMLElement | undefined,
  corner: string,
  margin: number,
  config: MinimapModelOptions,
  getSize: () => { readonly width: number; readonly height: number },
  getAppearance: () => MinimapAppearance<N, E>,
  mounted: Set<() => void>,
  compact: boolean,
  onViewportChange: ((viewport: ViewportState) => void) | undefined,
  onPanel: (panel: HTMLElement | null) => void
): HtmlGraphLayer<N, E> {
  // The zoom buttons and the status text sit below the overview.
  const footer = compact ? 0 : 36
  const moveCamera = (viewport: ViewportPartial) => {
    const next = engine.setViewport(viewport)
    onViewportChange?.(next)
  }
  let draw: ((layer: GraphLayerContext<N, E>) => void) | null = null
  return {
    id: `${id}:surface`,
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    mount(root, scope) {
      const document = (container ?? root).ownerDocument
      const panel = document.createElement('div')
      panel.dataset.graphoraMinimap = id
      panel.setAttribute('role', 'group')
      panel.setAttribute('aria-label', label)
      panel.style.cssText =
        'box-sizing:border-box;position:relative;padding:6px;border:1px solid #64748b;border-radius:6px;background:#fff;color:#172033;font:12px system-ui;cursor:default;'
      const canvas = document.createElement('canvas')
      canvas.tabIndex = 0
      canvas.setAttribute('role', 'group')
      canvas.setAttribute('aria-label', `${label} navigation`)
      canvas.style.cssText =
        'display:block;touch-action:none;cursor:grab;max-width:100%;'
      const help = document.createElement('span')
      help.id = `graphora-minimap-instructions-${++instructionSequence}`
      help.textContent =
        'Arrow keys pan. Shift moves farther. Plus and minus zoom. Home centers the graph. Drag the overview to navigate.'
      help.style.cssText = HIDDEN_TEXT
      canvas.setAttribute('aria-describedby', help.id)
      const status = document.createElement('output')
      status.setAttribute('aria-live', 'polite')
      if (compact) status.style.cssText = HIDDEN_TEXT
      else status.style.display = 'block'
      const controls = document.createElement('div')
      controls.style.cssText = 'display:flex;gap:4px;align-items:center;'
      panel.append(canvas, help, ...(compact ? [] : [controls]), status)
      ;(container ?? root).append(panel)
      onPanel(panel)
      scope.onCleanup(() => {
        panel.remove()
        onPanel(null)
      })
      const context = canvas.getContext('2d')
      if (context === null)
        throw new Error('Minimap requires a Canvas 2D context.')
      let model: ResolvedMinimapModel | null = null
      type Scene = {
        readonly nodes: GraphLayerContext<N, E>['snapshot']['nodes']
        readonly edges: GraphLayerContext<N, E>['snapshot']['edges']
        readonly content: ReturnType<typeof createMinimapContent>
      }
      let scene: Scene | null = null
      let bitmap: HTMLCanvasElement | null = null
      let bitmapContext: CanvasRenderingContext2D | null = null
      let painted: {
        scene: Scene
        ratio: number
        revision: number
      } | null = null
      let revision = 0
      let currentAppearance: MinimapAppearance<N, E> | null = null
      let unsubscribe: (() => void)[] = []
      let themedFrom: readonly unknown[] = []
      let themedAppearance: MinimapAppearance<N, E>
      const themed = (
        appearance: MinimapAppearance<N, E>,
        theme: ResolvedTheme
      ) => {
        if (!compact) return appearance
        if (themedFrom[0] !== appearance || themedFrom[1] !== theme) {
          themedFrom = [appearance, theme]
          themedAppearance = {
            ...appearance,
            palette: { ...themePalette(theme), ...appearance.palette }
          }
        }
        return themedAppearance
      }
      let gesture: {
        id: number
        offset: Readonly<Point>
        model: MinimapModel
      } | null = null
      let closed = false
      const invalidate = (): void => {
        if (closed) return
        revision++
        scope.invalidate()
      }
      mounted.add(invalidate)
      const listen = (
        target: EventTarget,
        name: string,
        callback: EventListener
      ): void => {
        target.addEventListener(name, callback)
        scope.onCleanup(() => target.removeEventListener(name, callback))
      }
      const release = (): void => {
        const previous = gesture
        gesture = null
        canvas.style.cursor = 'grab'
        if (previous !== null) {
          try {
            if (canvas.hasPointerCapture(previous.id))
              canvas.releasePointerCapture(previous.id)
          } catch {
            /* Capture may already be released by removal/cancellation. */
          }
        }
      }
      scope.onCleanup(() => {
        closed = true
        mounted.delete(invalidate)
        for (const dispose of unsubscribe) dispose()
        unsubscribe = []
        release()
        draw = null
      })
      const announce = (): void => {
        status.textContent =
          model === null || model.empty
            ? 'No visible nodes'
            : `${model.nodes.length} visible nodes${model.viewportOutside ? '; viewport outside overview' : ''}`
      }
      const navigate = (
        point: Readonly<Point>,
        offset: Readonly<Point> = { x: 0, y: 0 },
        input: MinimapModel | null = model
      ): void => {
        if (closed || input === null) return
        const world = minimapToWorld(input, point)
        if (world !== null)
          moveCamera({
            center: { x: world.x + offset.x, y: world.y + offset.y }
          })
      }
      const local = (event: PointerEvent): Point => {
        const bounds = canvas.getBoundingClientRect()
        return {
          x:
            ((event.clientX - bounds.left) * model!.width) /
            Math.max(1, bounds.width),
          y:
            ((event.clientY - bounds.top) * model!.height) /
            Math.max(1, bounds.height)
        }
      }
      const zoom = (factor: number): void => {
        if (model !== null && !model.empty) {
          moveCamera({ zoom: engine.getViewport().zoom * factor })
          announce()
        }
      }
      const zoomButtons: HTMLButtonElement[] = []
      for (const [text, title, factor] of [
        ['+', 'zoom in', 1.2],
        ['−', 'zoom out', 1 / 1.2]
      ] as const) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = text
        button.setAttribute('aria-label', `${label}: ${title}`)
        listen(button, 'click', () => zoom(factor))
        controls.append(button)
        zoomButtons.push(button)
      }
      listen(canvas, 'pointerdown', (event) => {
        const pointer = event as PointerEvent
        if (
          closed ||
          model === null ||
          model.empty ||
          gesture !== null ||
          pointer.button !== 0 ||
          pointer.isPrimary === false
        )
          return
        const point = local(pointer),
          world = minimapToWorld(model, point)!,
          rect = model.viewportRect!
        const inside =
          !model.viewportOutside &&
          point.x >= rect.x &&
          point.x <= rect.x + rect.width &&
          point.y >= rect.y &&
          point.y <= rect.y + rect.height
        const center = engine.getViewport().center
        gesture = {
          id: pointer.pointerId,
          offset: inside
            ? { x: center.x - world.x, y: center.y - world.y }
            : { x: 0, y: 0 },
          model
        }
        if (!inside) navigate(point)
        canvas.setPointerCapture(pointer.pointerId)
        canvas.style.cursor = 'grabbing'
        focusFromPointer(canvas)
        pointer.preventDefault()
      })
      listen(canvas, 'pointermove', (event) => {
        const pointer = event as PointerEvent
        if (gesture === null || pointer.pointerId !== gesture.id) return
        navigate(local(pointer), gesture.offset, gesture.model)
        pointer.preventDefault()
      })
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
        listen(canvas, name, (event) => {
          if (
            gesture === null ||
            (event as PointerEvent).pointerId !== gesture.id
          )
            return
          release()
          announce()
        })
      listen(canvas, 'keydown', (event) => {
        const key = event as KeyboardEvent
        if (
          model === null ||
          model.empty ||
          key.ctrlKey ||
          key.metaKey ||
          key.altKey
        )
          return
        const viewport = engine.getViewport(),
          amount = key.shiftKey ? 0.3 : 0.1
        const stepX = (viewport.width / viewport.zoom) * amount,
          stepY = (viewport.height / viewport.zoom) * amount
        const deltas: Record<string, Point> = {
          ArrowLeft: { x: -stepX, y: 0 },
          ArrowRight: { x: stepX, y: 0 },
          ArrowUp: { x: 0, y: -stepY },
          ArrowDown: { x: 0, y: stepY }
        }
        if (deltas[key.key])
          moveCamera({
            center: {
              x: viewport.center.x + deltas[key.key].x,
              y: viewport.center.y + deltas[key.key].y
            }
          })
        else if (key.key === '+' || key.key === '=') zoom(1.2)
        else if (key.key === '-' || key.key === '−') zoom(1 / 1.2)
        else if (key.key === 'Home')
          moveCamera({ center: model.transform!.center })
        else return
        key.preventDefault()
        announce()
      })
      // The explicit boundary also isolates an application-owned external container.
      for (const name of [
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
      ])
        listen(panel, name, (event) => event.stopPropagation())
      let waiting: GraphLayerContext<N, E> | null = null
      draw = (layer) => {
        const { nodes, edges } = layer.snapshot
        // The graph and its overview in one go would block the page for longer.
        const isSlow =
          nodes.length + edges.length > MANY_ITEMS &&
          (scene?.nodes !== nodes || scene.edges !== edges)
        const view = document.defaultView
        if (waiting === null && !(isSlow && view)) return paint(layer)
        if (waiting === null)
          view!.requestAnimationFrame(() => {
            const last = waiting!
            waiting = null
            if (!closed) paint(last)
          })
        waiting = layer
      }
      const paint = (layer: GraphLayerContext<N, E>): void => {
        let { width, height } = getSize()
        if (container === undefined) {
          const { viewport } = layer
          width = Math.min(width, viewport.width - margin * 2 - 12)
          height = Math.min(height, viewport.height - margin * 2 - 12 - footer)
        }
        width = Math.max(1, width)
        height = Math.max(1, height)
        const { snapshot } = layer
        if (
          scene?.nodes !== snapshot.nodes ||
          scene.edges !== snapshot.edges ||
          scene.content.width !== width ||
          scene.content.height !== height ||
          !Object.isFrozen(snapshot.nodes) ||
          !Object.isFrozen(snapshot.edges)
        ) {
          scene = {
            nodes: snapshot.nodes,
            edges: snapshot.edges,
            content: createMinimapContent(snapshot, {
              ...config,
              width,
              height,
              padding: Math.min(
                config.padding ?? 12,
                (Math.min(width, height) - 1) / 2
              )
            })
          }
        }
        const next = positionMinimapViewport(scene.content, snapshot.viewport)
        if (
          gesture !== null &&
          (JSON.stringify(next.worldBounds) !==
            JSON.stringify(gesture.model.worldBounds) ||
            next.width !== gesture.model.width ||
            next.height !== gesture.model.height)
        )
          release()
        const announceChange =
          model?.nodes.length !== next.nodes.length ||
          model?.viewportOutside !== next.viewportOutside
        model = next
        const ratio = Math.min(
          2,
          Math.max(1, document.defaultView?.devicePixelRatio ?? 1)
        )
        canvas.width = Math.ceil(width * ratio)
        canvas.height = Math.ceil(height * ratio)
        canvas.style.width = `${width}px`
        canvas.style.height = `${height}px`
        context.setTransform(ratio, 0, 0, ratio, 0, 0)
        const appearance = themed(getAppearance(), snapshot.theme)
        const palette = appearance.palette
        if (currentAppearance !== appearance) {
          const oldPalette = currentAppearance?.palette
          if (oldPalette?.panelBackground || palette?.panelBackground)
            panel.style.backgroundColor = palette?.panelBackground ?? '#fff'
          if (oldPalette?.panelText || palette?.panelText)
            panel.style.color = palette?.panelText ?? '#172033'
          if (oldPalette?.panelBorder || palette?.panelBorder)
            panel.style.borderColor = palette?.panelBorder ?? '#64748b'
          for (const button of zoomButtons) {
            button.style.backgroundColor = palette?.buttonBackground ?? ''
            button.style.color = palette?.buttonText ?? ''
            button.style.borderColor = palette?.buttonBorder ?? ''
          }
          for (const dispose of unsubscribe) dispose()
          unsubscribe = []
          for (const asset of appearance.imageAssets ?? []) {
            const { status } = asset.getState()
            if (status !== 'cancelled' && status !== 'disposed')
              unsubscribe.push(asset.subscribe(invalidate))
          }
          currentAppearance = appearance
          painted = null
        }
        if (useGraphNodes(appearance)) {
          if (bitmap === null || bitmapContext === null) {
            bitmap = document.createElement('canvas')
            bitmapContext = bitmap.getContext('2d')
            if (bitmapContext === null)
              throw new Error('Minimap requires a Canvas 2D context.')
          }
          if (
            painted?.scene !== scene ||
            painted.ratio !== ratio ||
            painted.revision !== revision
          ) {
            const paintRevision = revision
            bitmap.width = canvas.width
            bitmap.height = canvas.height
            bitmapContext.setTransform(ratio, 0, 0, ratio, 0, 0)
            paintMinimapContent(
              bitmapContext,
              model,
              snapshot,
              appearance,
              true,
              invalidate
            )
            painted = { scene, ratio, revision: paintRevision }
          }
          context.drawImage(
            bitmap,
            0,
            0,
            bitmap.width / ratio,
            bitmap.height / ratio
          )
        } else {
          bitmap = null
          bitmapContext = null
          paintMinimapContent(
            context,
            model,
            snapshot,
            appearance,
            false,
            invalidate
          )
        }
        if (model.viewportIndicator !== null) {
          const rect = model.viewportIndicator
          context.fillStyle = palette?.viewportFill ?? 'rgba(37,99,235,0.12)'
          context.strokeStyle = palette?.viewportStroke ?? '#1d4ed8'
          context.lineWidth = 2
          context.fillRect(rect.x, rect.y, rect.width, rect.height)
          context.strokeRect(rect.x, rect.y, rect.width, rect.height)
        }
        canvas.setAttribute('aria-disabled', String(model.empty))
        for (const button of zoomButtons) button.disabled = model.empty
        canvas.dataset.nodeCount = String(model.nodes.length)
        canvas.dataset.edgeCount = String(model.edges.length)
        canvas.dataset.viewportOutside = String(model.viewportOutside)
        if (container === undefined) {
          root.style.left = `${corner.endsWith('right') ? Math.max(margin, layer.viewport.width - width - margin - 12) : margin}px`
          root.style.top = `${corner.startsWith('bottom') ? Math.max(margin, layer.viewport.height - height - margin - 12 - footer) : margin}px`
        }
        if ((announceChange && gesture === null) || status.textContent === '')
          announce()
        panel.dataset.empty = String(model.empty)
      }
      draw(scope)
    },
    update(_root, layer) {
      draw?.(layer)
    }
  }
}
