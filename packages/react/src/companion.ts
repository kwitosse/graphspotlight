import * as React from 'react'
import type { GraphId } from '@graphspotlight/core'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'

import type { GraphRef, GraphSelectionInput } from './index.js'

/** How a graph takes a user's selection, including a controlled `selection`. */
export const selectionProposals = new WeakMap<
  object,
  (selection: GraphSelectionInput) => void
>()

export interface GraphCompanionProps<NodeData = unknown, EdgeData = unknown> {
  /** The view passed to `onReady` of the graph. Renders nothing while null. */
  readonly view: GraphRef<NodeData, EdgeData> | null
  /** Accessible name of the list region. */
  readonly label?: string
  readonly searchLabel?: string
  /** Maximum result rows per page. Defaults to 25. */
  readonly pageSize?: number
  /**
   * `single` replaces the selection, like a plain click on the canvas.
   * Defaults to `multiple`, where each checkbox adds or removes one item.
   */
  readonly selectionMode?: 'multiple' | 'single'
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
  selectionMode = 'multiple',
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
          const { selectedNodeIds, selectedEdgeIds } =
            engine.getInteractionState()
          if (
            next.selectedNodeIds === selectedNodeIds &&
            next.selectedEdgeIds === selectedEdgeIds
          ) {
            engine.setInteractionState(next)
            return
          }
          engine.setInteractionState({
            ...next,
            selectedNodeIds,
            selectedEdgeIds
          })
          const selection =
            selectionMode === 'single'
              ? {
                  selectedNodeIds: added(selectedNodeIds, next.selectedNodeIds),
                  selectedEdgeIds: added(selectedEdgeIds, next.selectedEdgeIds)
                }
              : next
          // The graph applies it, or only reports it when controlled.
          const propose = selectionProposals.get(view)
          if (propose) propose(selection)
          else view.setSelection(selection)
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
  }, [view, label, searchLabel, pageSize, selectionMode])
  return React.createElement('div', { ref: root, className })
}

function added(
  before: readonly GraphId[],
  after: readonly GraphId[]
): readonly GraphId[] {
  return after.filter((id) => !before.includes(id))
}
