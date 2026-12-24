import { FIT_MAX_ZOOM } from './engine-camera.js'
import type { GraphEngineFitOptions } from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import type { ViewportState } from '@graphspotlight/renderer'

export interface GraphControlTexts {
  /** Name of the button group. Defaults to `Graph controls`. */
  readonly group?: string
  readonly zoomIn?: string
  readonly zoomOut?: string
  readonly fitToView?: string
}

export interface GraphControlsOptions {
  /** Defaults to `vertical`. */
  readonly orientation?: 'vertical' | 'horizontal'
  readonly showZoom?: boolean
  readonly showFitToView?: boolean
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
 * whole graph, in the colors of the graph theme. Its own children stay below
 * the buttons. Works with every renderer.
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

  const create = (path: string, onClick: () => ViewportState) => {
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
      options.onViewportChange?.(viewport)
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

  let shown: readonly unknown[] = []
  const refresh = () => {
    const theme = engine.getTheme()
    const { zoom, minZoom, maxZoom } = engine.getViewport()
    const atMinimum = zoom <= minZoom
    const atMaximum = zoom >= maxZoom
    // This runs after every frame, so an unchanged state must cost nothing.
    const next = [options, theme, atMinimum, atMaximum]
    if (next.every((value, i) => value === shown[i])) return []
    shown = next
    const { labels, orientation, showZoom = true } = options
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', labels?.group ?? 'Graph controls')
    element.style.cssText = `display:flex;flex-direction:${orientation === 'horizontal' ? 'row' : 'column'};padding:2px;border:1px solid;border-radius:6px;`
    element.style.borderColor = theme.edge.stroke
    element.style.background = theme.backgroundColor
    element.style.color = theme.label.fill
    return [
      zoomIn(showZoom, labels?.zoomIn ?? 'Zoom in', atMaximum),
      zoomOut(showZoom, labels?.zoomOut ?? 'Zoom out', atMinimum),
      fit(
        options.showFitToView !== false,
        labels?.fitToView ?? 'Show whole graph'
      )
    ]
  }
  const buttons = refresh()
  element.prepend(...buttons)
  const stopRender = engine.onLifecycle('render:after', () => void refresh())
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    active = false
  })

  const dispose = () => {
    active = false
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
      if (active) refresh()
    }
  })
}
