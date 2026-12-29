import { FIT_MAX_ZOOM } from './engine-camera.js'
import type { GraphEngineFitOptions } from './engine-options.js'
import {
  createFullScreen,
  FULL_SCREEN_ICON,
  type FullScreen
} from './full-screen.js'
import type { GraphEngine } from './graph-engine.js'
import {
  createNodeMover,
  type GraphMoveTexts,
  type NodeMover
} from './node-mover.js'
import type { ViewportState } from '@graphspotlight/renderer'

export interface GraphControlTexts extends GraphMoveTexts {
  /** Name of the button group. Defaults to `Graph controls`. */
  readonly group?: string
  readonly zoomIn?: string
  readonly zoomOut?: string
  readonly fitToView?: string
  /** Name of the button for full screen. Defaults to `Full screen`. */
  readonly fullScreen?: string
}

export interface GraphControlsOptions {
  /** Defaults to `vertical`. */
  readonly orientation?: 'vertical' | 'horizontal'
  readonly showZoom?: boolean
  readonly showFitToView?: boolean
  /**
   * Adds a button that moves the selected nodes without dragging: press it,
   * then click their new place. Off by default.
   */
  readonly showMove?: boolean
  /**
   * Adds a button that shows the graph in full screen. Off by default. It is
   * missing where the browser cannot do that, as on iPhones.
   */
  readonly showFullScreen?: boolean
  /** Defaults to the rendered graph with some padding. */
  readonly fitOptions?: GraphEngineFitOptions
  /** Translate the names that screen readers announce. */
  readonly labels?: GraphControlTexts
  /** Called after a button has moved the camera. */
  readonly onViewportChange?: (viewport: ViewportState) => void
}

export interface GraphControlsHandle {
  /** Removes the buttons and gives the element back as it was. */
  (): void
  /** Applies new options and keeps the focused button. */
  update(options: GraphControlsOptions): void
}

const ZOOM_STEP = 1.3
const BUTTON_STYLE =
  'display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:4px;background:none;color:inherit;'
/** The background of a button that is switched on. */
export const PRESSED_BACKGROUND =
  'color-mix(in srgb, currentColor 20%, transparent)'
export const MOVE_ICON =
  'M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6 2 8l2 2M12 6l2 2-2 2'
const SVG = 'http://www.w3.org/2000/svg'

/** The boxes of open groups reach past their nodes and need more room. */
function defaultFit<N, E>(engine: GraphEngine<N, E>): GraphEngineFitOptions {
  const { width, height } = engine.getViewport()
  const hasBoxes = engine
    .viewSnapshot()
    .groups?.some((group) => !group.collapsed)
  return {
    padding: Math.min(hasBoxes ? 80 : 24, Math.min(width, height) / 4),
    extent: 'rendered',
    maxZoom: FIT_MAX_ZOOM
  }
}

/**
 * Turns an element into a group of buttons that zoom in, zoom out and show the
 * whole graph, in the colors of the graph theme. `showMove` and `showFullScreen`
 * add one that moves the selected nodes and one for full screen. Its own children
 * stay below the buttons. Works with every renderer.
 */
export function attachGraphControls<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphControlsOptions = {}
): GraphControlsHandle {
  const document = element.ownerDocument
  const attributes = ['style', 'role', 'aria-label'].map(
    (name) => [name, element.getAttribute(name)] as const
  )
  let options = initialOptions
  let active = true

  const create = (path: string, onClick: () => ViewportState | undefined) => {
    const button = document.createElement('button')
    button.type = 'button'
    const svg = document.createElementNS(SVG, 'svg')
    for (const [name, value] of Object.entries({
      width: 16,
      height: 16,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': true
    }))
      svg.setAttribute(name, String(value))
    const line = document.createElementNS(SVG, 'path')
    line.setAttribute('d', path)
    svg.append(line)
    button.append(svg)
    button.addEventListener('click', () => {
      if (!active || button.getAttribute('aria-disabled') === 'true') return
      const viewport = onClick()
      if (viewport) options.onViewportChange?.(viewport)
    })
    return (visible: boolean, label: string, disabled = false) => {
      button.style.cssText = BUTTON_STYLE
      if (!visible) button.style.display = 'none'
      button.style.cursor = disabled ? 'default' : 'pointer'
      button.title = label
      button.setAttribute('aria-label', label)
      // A disabled button would lose the keyboard focus at the last step.
      if (disabled) button.setAttribute('aria-disabled', 'true')
      else button.removeAttribute('aria-disabled')
      svg.setAttribute('opacity', disabled ? '0.4' : '1')
      return button
    }
  }
  const zoomBy = (factor: number) => () =>
    engine.setViewport({ zoom: engine.getViewport().zoom * factor })
  const zoomIn = create('M8 3v10M3 8h10', zoomBy(ZOOM_STEP))
  const zoomOut = create('M3 8h10', zoomBy(1 / ZOOM_STEP))
  const fit = create('M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3', () =>
    engine.fitToView(options.fitOptions ?? defaultFit(engine))
  )
  let mover: NodeMover | null = null
  const move = create(MOVE_ICON, () => {
    mover?.toggle()
    return undefined
  })
  let screen: FullScreen | null = null
  const fullScreen = create(FULL_SCREEN_ICON, () => {
    screen?.toggle()
    return undefined
  })

  let shown: readonly unknown[] = []
  const refresh = () => {
    // Moving nodes ends when the engine is destroyed, and reports that here.
    if (!active) return []
    const theme = engine.getTheme()
    const { zoom, minZoom, maxZoom } = engine.getViewport()
    const atMinimum = zoom <= minZoom
    const atMaximum = zoom >= maxZoom
    // This runs after every frame, so an unchanged state must cost nothing.
    const canMove = mover?.canMove() === true
    const isMoving = mover?.isActive() === true
    const isFull = screen?.isActive() === true
    const next = [
      options,
      theme,
      atMinimum,
      atMaximum,
      canMove,
      isMoving,
      isFull,
      screen
    ]
    if (next.every((value, i) => value === shown[i])) return []
    shown = next
    const { labels, orientation, showZoom = true } = options
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', labels?.group ?? 'Graph controls')
    element.style.cssText = `display:flex;flex-direction:${orientation === 'horizontal' ? 'row' : 'column'};padding:2px;border:1px solid;border-radius:6px;`
    element.style.borderColor = theme.edge.stroke
    element.style.background = theme.backgroundColor
    element.style.color = theme.label.fill
    const moveButton = move(
      options.showMove === true,
      labels?.move ?? 'Move selection',
      !canMove
    )
    moveButton.setAttribute('aria-pressed', String(isMoving))
    if (isMoving) moveButton.style.background = PRESSED_BACKGROUND
    const screenButton = fullScreen(
      screen?.isAvailable() === true,
      labels?.fullScreen ?? 'Full screen'
    )
    screenButton.setAttribute('aria-pressed', String(isFull))
    if (isFull) screenButton.style.background = PRESSED_BACKGROUND
    return [
      zoomIn(showZoom, labels?.zoomIn ?? 'Zoom in', atMaximum),
      zoomOut(showZoom, labels?.zoomOut ?? 'Zoom out', atMinimum),
      fit(
        options.showFitToView !== false,
        labels?.fitToView ?? 'Show whole graph'
      ),
      moveButton,
      screenButton
    ]
  }
  const updateScreen = () => {
    if ((options.showFullScreen === true) === (screen !== null)) return
    screen?.dispose()
    screen = options.showFullScreen
      ? createFullScreen(engine, element, () => void refresh())
      : null
  }
  const updateMover = () => {
    if ((options.showMove === true) === (mover !== null)) return
    mover?.dispose()
    mover = options.showMove
      ? createNodeMover(
          engine,
          buttons.at(-2)!,
          () => options.labels,
          () => void refresh()
        )
      : null
  }
  const buttons = refresh()
  element.prepend(...buttons)
  updateMover()
  updateScreen()
  refresh()
  const stopRender = engine.onLifecycle('render:after', () => void refresh())
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
  })

  const dispose = () => {
    active = false
    mover?.dispose()
    screen?.dispose()
    stopRender()
    stopDestroy()
    for (const button of buttons) button.remove()
    for (const [name, value] of attributes)
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
  }
  return Object.assign(dispose, {
    update(next: GraphControlsOptions) {
      options = next
      if (!active) return
      updateMover()
      updateScreen()
      refresh()
    }
  })
}
