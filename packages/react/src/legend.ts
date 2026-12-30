import * as React from 'react'
import {
  attachGraphLegend,
  type GraphLegendHandle,
  type GraphLegendOptions
} from '@graphspotlight/engine'

import { PANEL_MAX_HEIGHT } from '@graphspotlight/engine/internal'
import { GraphPanel, type GraphPanelPosition } from './controls.js'
import type { GraphRef } from './index.js'
import { graphViewInternals, useGraphView } from './view.js'

export interface GraphLegendProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphLegendOptions<NodeData, EdgeData>, 'onError'> {
  /** Corner of the graph. Defaults to `top-right`. */
  readonly position?: GraphPanelPosition
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. The legend then
   * stays where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * Explains colors, sizes and lines. Put it inside `Graph` and give it your
 * style scales or your own entries. Pointing at an entry highlights its nodes
 * or edges, and a click hides them. Works with every renderer.
 */
export function GraphLegend<NodeData = unknown, EdgeData = unknown>({
  view: viewProp,
  position = 'top-right',
  className,
  style,
  ...options
}: GraphLegendProps<NodeData, EdgeData>): React.ReactElement {
  const contextView = useGraphView<NodeData, EdgeData>()
  const view = viewProp ?? contextView
  const [host, setHost] = React.useState<HTMLDivElement | null>(null)
  const handleRef = React.useRef<GraphLegendHandle<NodeData, EdgeData> | null>(
    null
  )
  const optionsRef = React.useRef(options)

  const report = React.useCallback(
    (error: unknown) => {
      const internals = view && graphViewInternals.get(view)
      if (internals) internals.onError(error)
      else throw error
    },
    [view]
  )

  React.useEffect(() => {
    optionsRef.current = options
    handleRef.current?.update({ ...options, onError: report })
  })

  React.useEffect(() => {
    const engine = view?.getEngine()
    if (!engine || !host) return undefined
    const handle = attachGraphLegend(host, engine, {
      ...optionsRef.current,
      onError: report
    })
    handleRef.current = handle
    return () => {
      handleRef.current = null
      handle()
    }
  }, [view, host, report])

  // Hidden until the graph is there.
  const legend = React.createElement('div', {
    ref: setHost,
    style: { display: 'none' }
  })
  return viewProp === undefined
    ? React.createElement(
        GraphPanel,
        {
          position,
          className,
          // A long legend scrolls inside the graph.
          style: { display: 'flex', maxHeight: PANEL_MAX_HEIGHT, ...style }
        },
        legend
      )
    : React.createElement('div', { className, style }, legend)
}
