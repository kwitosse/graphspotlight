import * as React from 'react'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'

import type { GraphRef } from './index.js'

export interface GraphCompanionProps<NodeData = unknown, EdgeData = unknown> {
  /** The view passed to `onReady` of the graph. Renders nothing while null. */
  readonly view: GraphRef<NodeData, EdgeData> | null
  /** Accessible name of the list region. */
  readonly label?: string
  readonly searchLabel?: string
  /** Maximum result rows per page. Defaults to 25. */
  readonly pageSize?: number
  readonly className?: string
}

/**
 * Searchable list of the nodes and edges in a graph. It gives keyboard and
 * screen reader users the selection that others make on the Canvas. Both stay
 * in sync, and list changes call the graph's `onSelectionChange`.
 */
export function GraphCompanion<NodeData = unknown, EdgeData = unknown>({
  view,
  label,
  searchLabel,
  pageSize = 25,
  className
}: GraphCompanionProps<NodeData, EdgeData>): React.ReactElement {
  const root = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    const engine = view?.getEngine()
    if (!view || !engine || !root.current) return
    const exploration = createGraphExploration<NodeData, EdgeData>(
      {
        snapshot: () => engine.snapshot(),
        getViewState: () => engine.getViewState(),
        getInteractionState: () => engine.getInteractionState(),
        setInteractionState(next) {
          const current = engine.getInteractionState()
          engine.setInteractionState(next)
          // Report through the graph so that onSelectionChange runs.
          if (
            current.selectedNodeIds !== next.selectedNodeIds ||
            current.selectedEdgeIds !== next.selectedEdgeIds
          )
            view.setSelection(next)
        }
      },
      {
        subscribe(refresh) {
          const stops = [
            engine.onAny(refresh),
            engine.onLifecycle('view:changed', refresh),
            engine.onLifecycle('render:after', ({ reasons }) => {
              if (reasons.includes('interaction')) refresh()
            })
          ]
          return () => stops.forEach((stop) => stop())
        }
      }
    )
    const detach = attachGraphCompanion(root.current, exploration, {
      label,
      searchLabel,
      pageSize
    })
    return () => {
      detach()
      exploration.destroy()
    }
  }, [view, label, searchLabel, pageSize])
  return React.createElement('div', { ref: root, className })
}
