import * as React from 'react'
import {
  installGraphExtension,
  type GraphEngine,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import {
  createMinimapPlugin,
  type MinimapAppearance,
  type MinimapPlugin
} from '@graphspotlight/layer-minimap'
import {
  createFullScreen,
  createNodeMover,
  FULL_SCREEN_ICON,
  MOVE_ICON,
  PANEL_BOTTOM,
  PANEL_TOP,
  PRESSED_BACKGROUND,
  placePanel,
  type FullScreen,
  type NodeMover
} from '@graphspotlight/engine/internal'
import type { Point } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphRef } from './index.js'
import { graphViewInternals, isEngineDestroyed, useGraphView } from './view.js'

export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface GraphPanelProps {
  /** Corner of the graph. Defaults to `top-left`. */
  readonly position?: GraphPanelPosition
  readonly className?: string
  readonly style?: React.CSSProperties
  readonly children?: React.ReactNode
}

/**
 * Places your own content in a corner, inside `Graph` and above the drawing.
 * Panels in the same corner stand below each other.
 */
export function GraphPanel({
  position = 'top-left',
  className,
  style,
  children
}: GraphPanelProps): React.ReactElement {
  const [vertical, horizontal] = position.split('-') as [
    'top' | 'bottom',
    'left' | 'right'
  ]
  const ref = React.useRef<HTMLDivElement>(null)
  const view = useGraphView()
  // Before the browser paints. A server has nothing to place.
  const useStackEffect =
    typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect
  useStackEffect(
    () =>
      // Test renderers have no elements.
      ref.current
        ? placePanel(ref.current, () => vertical, view?.getEngine())
        : undefined,
    [vertical, view]
  )
  return React.createElement(
    'div',
    {
      ref,
      className,
      style: {
        position: 'absolute',
        // A timeline and other panels in the same corner move it further in.
        [vertical]: vertical === 'top' ? PANEL_TOP : PANEL_BOTTOM,
        [horizontal]: 12,
        // Above the layers of the renderer.
        zIndex: 100,
        ...style
      }
    },
    children
  )
}

export interface GraphControlLabels {
  /** Name of the button group. */
  readonly group?: string
  readonly zoomIn?: string
  readonly zoomOut?: string
  readonly fitToView?: string
  /** Name of the button for full screen. Defaults to `Full screen`. */
  readonly fullScreen?: string
  /** Name of the button that moves nodes. Defaults to `Move selection`. */
  readonly move?: string
  /** Announced once that button is pressed, with what to do next. */
  readonly moveHint?: string
  /**
   * Announced after an arrow key. `offset` is the whole distance in graph units.
   * Positive `x` is right and positive `y` is down.
   */
  readonly moved?: (offset: Point) => string
}

export interface GraphControlsProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphPanelProps, 'position'> {
  /** Defaults to `bottom-left`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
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
  readonly labels?: GraphControlLabels
}

const ZOOM_STEP = 1.3
/** The boxes of open groups reach past their nodes and need more room. */
function defaultFit<N, E>(engine: GraphEngine<N, E>): GraphEngineFitOptions {
  const { width, height } = engine.getViewport()
  const hasBoxes = engine
    .viewSnapshot()
    .groups?.some((group) => !group.collapsed)
  return {
    padding: Math.min(hasBoxes ? 80 : 24, Math.min(width, height) / 4),
    extent: 'rendered',
    maxZoom: 1.25
  }
}
const ICONS = {
  zoomIn: 'M8 3v10M3 8h10',
  zoomOut: 'M3 8h10',
  fitToView: 'M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3',
  move: MOVE_ICON,
  fullScreen: FULL_SCREEN_ICON
}

/**
 * Buttons that zoom in, zoom out and bring the whole graph into view. Put it
 * inside `Graph`. Its children appear below the buttons.
 */
export function GraphControls<NodeData = unknown, EdgeData = unknown>({
  view: viewProp,
  position = 'bottom-left',
  orientation = 'vertical',
  showZoom = true,
  showFitToView = true,
  showMove = false,
  showFullScreen = false,
  fitOptions,
  labels,
  className,
  style,
  children
}: GraphControlsProps<NodeData, EdgeData>): React.ReactElement | null {
  const contextView = useGraphView<NodeData, EdgeData>()
  const view = viewProp ?? contextView
  const engine = view?.getEngine() ?? null
  const subscribe = React.useCallback(
    (notify: () => void) =>
      engine && !isEngineDestroyed(engine)
        ? engine.onLifecycle('render:after', notify)
        : noop,
    [engine]
  )
  const read = <Value>(select: () => Value) => {
    // The engine of a removed graph no longer answers.
    const current = () => (view?.getEngine() === engine ? select() : undefined)
    return React.useSyncExternalStore(subscribe, current, () => undefined)
  }
  const theme = read(() => engine?.getTheme())
  const atMinimum = read(() => {
    const viewport = engine?.getViewport()
    return viewport && viewport.zoom <= viewport.minZoom
  })
  const atMaximum = read(() => {
    const viewport = engine?.getViewport()
    return viewport && viewport.zoom >= viewport.maxZoom
  })
  const [moveButton, setMoveButton] = React.useState<HTMLElement | null>(null)
  const moverRef = React.useRef<NodeMover | null>(null)
  const labelsRef = React.useRef(labels)
  const [isMoving, setIsMoving] = React.useState(false)
  const [canMove, setCanMove] = React.useState(false)
  React.useEffect(() => {
    labelsRef.current = labels
  }, [labels])
  React.useEffect(() => {
    if (!engine || !moveButton || isEngineDestroyed(engine)) return undefined
    const mover = createNodeMover(
      engine,
      moveButton,
      () => labelsRef.current,
      () => setIsMoving(mover.isActive())
    )
    moverRef.current = mover
    const check = () => setCanMove(mover.canMove())
    check()
    const stopRender = engine.onLifecycle('render:after', check)
    return () => {
      moverRef.current = null
      stopRender()
      mover.dispose()
      setIsMoving(false)
    }
  }, [engine, moveButton])
  const [group, setGroup] = React.useState<HTMLElement | null>(null)
  const [screen, setScreen] = React.useState<FullScreen | null>(null)
  const [isFullScreen, setIsFullScreen] = React.useState(false)
  React.useEffect(() => {
    if (!showFullScreen || !engine || !group || isEngineDestroyed(engine))
      return undefined
    const created = createFullScreen(engine, group, () =>
      setIsFullScreen(created.isActive())
    )
    setScreen(created)
    return () => {
      created.dispose()
      setScreen(null)
      setIsFullScreen(false)
    }
  }, [showFullScreen, engine, group])
  if (!view || !engine || !theme) return null

  /** The ref methods count as moves by the app. These buttons do not. */
  const report = (viewport: ViewportState) =>
    graphViewInternals.get(view)?.onViewportChange(viewport)
  const zoomBy = (factor: number) =>
    report(engine.setViewport({ zoom: engine.getViewport().zoom * factor }))
  const button = (
    icon: keyof typeof ICONS,
    label: string,
    onClick: () => void,
    disabled = false,
    pressed?: boolean
  ) =>
    React.createElement(
      'button',
      {
        key: icon,
        type: 'button',
        'aria-label': label,
        title: label,
        // A disabled button would lose the keyboard focus at the last step.
        'aria-disabled': disabled || undefined,
        'aria-pressed': pressed,
        ref: icon === 'move' ? setMoveButton : undefined,
        onClick: disabled ? undefined : onClick,
        style: {
          display: 'grid',
          placeItems: 'center',
          width: 28,
          height: 28,
          padding: 0,
          border: 0,
          borderRadius: 4,
          background: pressed ? PRESSED_BACKGROUND : 'none',
          color: 'inherit',
          cursor: disabled ? 'default' : 'pointer'
        }
      },
      React.createElement(
        'svg',
        {
          width: 16,
          height: 16,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          opacity: disabled ? 0.4 : 1,
          'aria-hidden': true
        },
        React.createElement('path', { d: ICONS[icon] })
      )
    )
  return React.createElement(
    GraphPanel,
    { position, className, style },
    React.createElement(
      'div',
      {
        ref: setGroup,
        role: 'group',
        'aria-label': labels?.group ?? 'Graph controls',
        style: {
          display: 'flex',
          flexDirection: orientation === 'vertical' ? 'column' : 'row',
          padding: 2,
          border: `1px solid ${theme.edge.stroke}`,
          borderRadius: 6,
          background: theme.backgroundColor,
          color: theme.label.fill
        }
      },
      showZoom &&
        button(
          'zoomIn',
          labels?.zoomIn ?? 'Zoom in',
          () => zoomBy(ZOOM_STEP),
          atMaximum
        ),
      showZoom &&
        button(
          'zoomOut',
          labels?.zoomOut ?? 'Zoom out',
          () => zoomBy(1 / ZOOM_STEP),
          atMinimum
        ),
      showFitToView &&
        button('fitToView', labels?.fitToView ?? 'Show whole graph', () =>
          report(engine.fitToView(fitOptions ?? defaultFit(engine)))
        ),
      showMove &&
        button(
          'move',
          labels?.move ?? 'Move selection',
          () => moverRef.current?.toggle(),
          !canMove,
          isMoving
        ),
      screen?.isAvailable() &&
        button(
          'fullScreen',
          labels?.fullScreen ?? 'Full screen',
          () => screen.toggle(),
          false,
          isFullScreen
        ),
      children
    )
  )
}

const noop = () => {}

export interface GraphMinimapProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphPanelProps, 'position' | 'children'> {
  /** Defaults to `bottom-right`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  /**
   * Defaults to 180. On a phone, it is at most about a third of the width of
   * the graph, unless you set `width` or `height`.
   */
  readonly width?: number
  /** Defaults to 120, or less on a phone. */
  readonly height?: number
  /** Accessible name. Defaults to `Graph overview`. */
  readonly label?: string
  /**
   * Colors and node drawing. By default, nodes keep their color and shape, and
   * everything else follows the theme of the graph.
   */
  readonly appearance?: MinimapAppearance<NodeData, EdgeData>
}

/** The minimaps on each engine. Every one needs its own extension ID. */
const minimapSlots = new WeakMap<object, Set<number>>()

function claimMinimapSlot(engine: object): [number, () => void] {
  const slots = minimapSlots.get(engine) ?? new Set<number>()
  minimapSlots.set(engine, slots)
  let slot = 1
  while (slots.has(slot)) slot++
  slots.add(slot)
  return [slot, () => slots.delete(slot)]
}

const DEFAULT_APPEARANCE: MinimapAppearance = { nodeMode: 'graph' }

/**
 * A small overview with the visible area. People drag in it to move the
 * camera. Put it inside `Graph`. It needs the Canvas renderer and reports an
 * error to `onError` with the WebGL renderer.
 */
export function GraphMinimap<NodeData = unknown, EdgeData = unknown>({
  view: viewProp,
  position = 'bottom-right',
  width,
  height,
  label,
  appearance = DEFAULT_APPEARANCE as MinimapAppearance<NodeData, EdgeData>,
  className,
  style
}: GraphMinimapProps<NodeData, EdgeData>): React.ReactElement {
  const contextView = useGraphView<NodeData, EdgeData>()
  const view = viewProp ?? contextView
  const [host, setHost] = React.useState<HTMLDivElement | null>(null)
  const pluginRef = React.useRef<MinimapPlugin<NodeData, EdgeData> | null>(null)
  const appearanceRef = React.useRef(appearance)

  React.useEffect(() => {
    const engine = view?.getEngine()
    const internals = view && graphViewInternals.get(view)
    if (!engine || !internals || !host) return
    if (!internals.layers) {
      internals.reportMissingLayers('GraphMinimap')
      return
    }
    const [slot, releaseSlot] = claimMinimapSlot(engine)
    const plugin = createMinimapPlugin<NodeData, EdgeData>({
      ...(slot > 1 && { id: `graphora-minimap-${slot}` }),
      renderer: internals.layers,
      container: host,
      width,
      height,
      label,
      compact: true,
      appearance: appearanceRef.current,
      onViewportChange: (viewport) => internals.onViewportChange(viewport)
    })
    const handle = installGraphExtension(engine, plugin)
    pluginRef.current = plugin
    return () => {
      pluginRef.current = null
      releaseSlot()
      handle.dispose()
    }
  }, [view, host, width, height, label])

  React.useEffect(() => {
    if (appearanceRef.current === appearance) return
    appearanceRef.current = appearance
    pluginRef.current?.setAppearance(appearance)
  }, [appearance])

  return React.createElement(
    GraphPanel,
    { position, className, style },
    React.createElement('div', { ref: setHost })
  )
}
