import * as React from 'react'
import type {
  GraphEngine,
  GraphItemControlOptions
} from '@graphspotlight/engine'
import {
  forwardMethods,
  LIST_PANEL_Z_INDEX,
  type ControlHandle
} from '@graphspotlight/engine/internal'

import { selectionProposals } from './companion.js'
import { GraphPanel, type GraphPanelPosition } from './controls.js'
import type { GraphRef } from './index.js'
import { graphViewInternals, useGraphView } from './view.js'

/** What the graph around a control takes care of. */
export type Reports = keyof GraphItemControlOptions | 'onError'

export interface ViewProps<NodeData, EdgeData> {
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. The control then
   * stays where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

export interface ElementProps<NodeData, EdgeData> extends ViewProps<
  NodeData,
  EdgeData
> {
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface CornerProps<
  NodeData,
  EdgeData,
  Edge extends string = never
> extends ElementProps<NodeData, EdgeData> {
  /**
   * Corner of the graph. `static` leaves the control where you put it, for
   * example next to another one in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static' | Edge
}

/** Connects a control of the engine with the lifetime of a component. */
export function useControl<
  N,
  E,
  Options,
  Attached extends ControlHandle<Options> = ControlHandle<Options>
>(
  viewProp: GraphRef<N, E> | null | undefined,
  options: Options,
  attach: (engine: GraphEngine<N, E>, options: Options) => Attached | undefined
): React.RefObject<Attached> {
  const contextView = useGraphView<N, E>()
  const view = viewProp ?? contextView
  const handleRef = React.useRef<Attached | null>(null)
  const latest = React.useRef({ options, attach })

  const internals = () => view && graphViewInternals.get(view)
  const onError = (error: unknown) => {
    const graph = internals()
    if (!graph) throw error
    graph.onError(error)
  }
  const connect = (own: Options): Options =>
    ({
      ...own,
      onViewportChange: (viewport) => internals()?.onViewportChange(viewport),
      onSelectionChange: (selection) =>
        view && selectionProposals.get(view)?.(selection),
      onError
    }) satisfies GraphItemControlOptions & {
      onError(error: unknown): void
    } & Options

  React.useEffect(() => {
    latest.current = { options, attach }
    handleRef.current?.update(connect(options))
  })
  React.useEffect(() => {
    const engine = view?.getEngine()
    if (!engine) return undefined
    try {
      const { options, attach } = latest.current
      const handle = attach(engine, connect(options))
      if (!handle) return undefined
      handleRef.current = handle
      return () => {
        handleRef.current = null
        handle()
      }
    } catch (error) {
      onError(error)
      return undefined
    }
  }, [view])
  return handleRef
}

/** What `ref` gives: the methods of the control, also while there is no graph. */
export function useMethods<Methods extends object>(
  ref: React.ForwardedRef<Methods>,
  idle: Methods,
  handle: React.RefObject<Methods>
): void {
  React.useImperativeHandle(
    ref,
    () => forwardMethods(idle, () => handle.current),
    []
  )
}

/** The options of the engine among the props of a component. */
type OptionsIn<Props, Placement extends object> = Omit<Props, keyof Placement>

type Attach<N, E, Options, Attached> = (
  element: HTMLElement,
  engine: GraphEngine<N, E>,
  options: Options
) => Attached

/** The middle of an edge, for a panel in its left corner. */
const CENTERED: React.CSSProperties = {
  right: 12,
  width: 'fit-content',
  margin: '0 auto'
}

/**
 * A control in a corner of the graph, or where the app puts it. Returns its
 * element and its handle.
 */
export function useCornerControl<
  N,
  E,
  Props extends object,
  Attached extends ControlHandle<OptionsIn<Props, CornerProps<N, E>>>
>(
  props: Props & CornerProps<N, E, 'top' | 'bottom'>,
  attach: Attach<N, E, OptionsIn<Props, CornerProps<N, E>>, Attached>,
  corner: GraphPanelPosition | 'top' | 'bottom',
  /** Of the panel. An open list covers the details. */
  panelStyle: React.CSSProperties = { zIndex: LIST_PANEL_Z_INDEX }
): readonly [React.ReactElement, React.RefObject<Attached>] {
  const { position = corner, view, className, style, ...options } = props
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    N,
    E,
    OptionsIn<Props, CornerProps<N, E>>,
    Attached
  >(view, options, (engine, connected) =>
    attach(element.current!, engine, connected)
  )
  const host = React.createElement('div', { ref: element })
  if (position === 'static' || view !== undefined)
    return [
      React.createElement(
        'div',
        {
          className,
          style: position === 'top' ? { ...CENTERED, ...style } : style
        },
        host
      ),
      handle
    ]
  const isCentered = position === 'top' || position === 'bottom'
  return [
    React.createElement(
      GraphPanel,
      {
        position: isCentered ? `${position}-left` : position,
        className,
        style: { ...panelStyle, ...(isCentered && CENTERED), ...style }
      },
      host
    ),
    handle
  ]
}

/** A control in an element of its own. Returns its element and its handle. */
export function useElementControl<
  N,
  E,
  Props extends object,
  Attached extends ControlHandle<OptionsIn<Props, ElementProps<N, E>>>
>(
  props: Props & ElementProps<N, E>,
  attach: Attach<N, E, OptionsIn<Props, ElementProps<N, E>>, Attached>,
  ownStyle: React.CSSProperties
): readonly [React.ReactElement, React.RefObject<Attached>] {
  const { view, className, style, ...options } = props
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    N,
    E,
    OptionsIn<Props, ElementProps<N, E>>,
    Attached
  >(view, options, (engine, connected) =>
    attach(element.current!, engine, connected)
  )
  return [
    React.createElement(
      'div',
      { className, style: { ...ownStyle, ...style } },
      React.createElement('div', { ref: element })
    ),
    handle
  ]
}
