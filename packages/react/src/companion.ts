import * as React from 'react'
import type { GraphNode, GraphSnapshot } from '@graphspotlight/core'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions/internal'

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
   * `single` shows radio buttons and replaces the selection, like a plain click
   * on the canvas. Defaults to `multiple`, where each checkbox adds or removes
   * one item.
   */
  readonly selectionMode?: 'multiple' | 'single'
  /** Pass `false` to list only nodes. */
  readonly edges?: boolean
  /**
   * More text that finds a node, besides its ID and label. Defaults to the
   * texts and numbers in `data`.
   */
  readonly searchText?: (node: GraphNode<NodeData>) => string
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
  edges = true,
  searchText,
  className
}: GraphCompanionProps<NodeData, EdgeData>): React.ReactElement {
  const root = React.useRef<HTMLDivElement | null>(null)
  const latestSearchText = React.useRef(searchText)
  latestSearchText.current = searchText
  React.useEffect(() => {
    const engine = view?.getEngine()
    const host = root.current
    if (!view || !engine || !host) return
    const named = nameEdges<NodeData, EdgeData>()
    const exploration = createGraphExploration<NodeData, EdgeData>(
      {
        snapshot: () => named(engine.snapshot()),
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
          // The graph applies it, or only reports it when controlled.
          const propose = selectionProposals.get(view)
          if (propose) propose(next)
          else view.setSelection(next)
        }
      },
      {
        singleSelection: selectionMode === 'single',
        nodeText: (node) =>
          latestSearchText.current?.(node) ?? dataText(node.data),
        edgeText: (edge) => dataText(edge.data),
        edgeFilter: () => edges,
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
    const detach = attachGraphCompanion(host, exploration, {
      label,
      searchLabel,
      pageSize,
      compact: true
    })
    // Without this, the last item keeps its focus ring after people leave.
    const onFocusOut = (event: FocusEvent) => {
      if (host.contains(event.relatedTarget as Node | null)) return
      const { focusedNodeId, focusedEdgeId } = engine.getInteractionState()
      queueMicrotask(() => {
        if (view.getEngine() !== engine) return
        const state = engine.getInteractionState()
        const tree = host.getRootNode() as Document | ShadowRoot
        if (
          state.focusedNodeId === focusedNodeId &&
          state.focusedEdgeId === focusedEdgeId &&
          !host.contains(tree.activeElement)
        )
          engine.setInteractionState({
            ...state,
            focusedNodeId: null,
            focusedEdgeId: null
          })
      })
    }
    host.addEventListener('focusout', onFocusOut)
    return () => {
      detach()
      host.removeEventListener('focusout', onFocusOut)
      exploration.destroy()
    }
  }, [view, label, searchLabel, pageSize, selectionMode, edges])
  return React.createElement('div', { ref: root, className })
}

function dataText(data: unknown): string {
  if (typeof data !== 'object' || data === null) return ''
  return Object.values(data)
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(' ')
}

/** Names edges without a label by their nodes, such as "Gateway → Orders". */
function nameEdges<NodeData, EdgeData>() {
  let source: GraphSnapshot<NodeData, EdgeData> | undefined
  let named: GraphSnapshot<NodeData, EdgeData>
  return (snapshot: GraphSnapshot<NodeData, EdgeData>) => {
    if (snapshot === source) return named
    source = snapshot
    const names = new Map(snapshot.nodes.map(({ id, label }) => [id, label]))
    named = {
      ...snapshot,
      edges: snapshot.edges.map((edge) => {
        if (edge.label) return edge
        const from = names.get(edge.source) ?? edge.source
        const to = names.get(edge.target) ?? edge.target
        return { ...edge, label: `${from} ${edge.directed ? '→' : '—'} ${to}` }
      })
    }
    return named
  }
}
