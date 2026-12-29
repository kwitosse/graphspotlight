import type { GraphEdge, GraphNode, GraphSnapshot } from '@graphspotlight/core'
import {
  skippedItems,
  type SkippedItems
} from '@graphspotlight/renderer/internal'

import { createClearItems } from './clear-items.js'
import { setControlRules } from './control-rules.js'
import type { GraphEngine } from './graph-engine.js'

export interface DisabledItemsOptions<NodeData = unknown, EdgeData = unknown> {
  /** Whether a node is disabled. */
  readonly node?: (node: GraphNode<NodeData>) => boolean
  /** Whether an edge is disabled. Edges at a disabled node always are. */
  readonly edge?: (edge: GraphEdge<EdgeData>) => boolean
  /** Fades the disabled items. Defaults to true. */
  readonly fade?: boolean
}

export interface DisabledItems<NodeData = unknown, EdgeData = unknown> {
  /** Everything reacts again. */
  (): void
  /** Call it too when the functions would answer differently than before. */
  update(options: DisabledItemsOptions<NodeData, EdgeData>): void
}

/**
 * Takes nodes and edges out of clicks, hover, dragging, the selection with a
 * frame and the order of the keyboard, and fades them. They stay in the graph
 * and in its layout. A closed group is disabled when all of its nodes are. What
 * is selected already stays selected, and your code can still select everything.
 *
 * A graph has one set of disabled items. Calling it again replaces the last one.
 */
export function attachDisabledItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: DisabledItemsOptions<NodeData, EdgeData>
): DisabledItems<NodeData, EdgeData> {
  const state = engine['state']
  let current: object | undefined
  let dimmed: object | undefined
  let fadeAgain: (() => void) | undefined

  function apply({
    node: isNodeDisabled,
    edge: isEdgeDisabled,
    fade = true
  }: DisabledItemsOptions<NodeData, EdgeData>): void {
    const findClear = createClearItems(engine, (nodes, edges) => {
      const free = {
        nodes: nodes.filter((node) => !isNodeDisabled?.(node)),
        edges: edges.filter((edge) => !isEdgeDisabled?.(edge))
      }
      const isFree =
        free.nodes.length === nodes.length && free.edges.length === edges.length
      return isFree
        ? null
        : { nodes: keysOf(free.nodes), edges: keysOf(free.edges) }
    })
    let clear: ReturnType<typeof findClear>
    let nodes: ReadonlySet<string> = new Set()
    let edges: ReadonlySet<string> = nodes
    const has = (type: 'node' | 'edge', key: string): boolean => {
      const view = engine.getViewState()
      const next = view.status === 'current' ? findClear(view.snapshot) : clear
      if (next && next !== clear) {
        nodes = new Set(next.highlightedNodeIds.map(String))
        edges = new Set(next.highlightedEdgeIds.map(String))
      }
      clear = next
      return !!clear && !(type === 'node' ? nodes : edges).has(key)
    }
    const reduced = new WeakMap<object, unknown>()
    const skipped: SkippedItems = {
      and: (skip) => (type, key) => has(type, key) || !!skip?.(type, key),
      leaveOut<Graph extends object>(graph: Graph): Graph {
        const known = reduced.get(graph) as Graph | undefined
        if (known) return known
        const { nodes, edges } = graph as unknown as GraphSnapshot
        const result = {
          ...graph,
          nodes: nodes.filter(({ key }) => !has('node', key)),
          edges: edges.filter(({ key }) => !has('edge', key))
        }
        reduced.set(graph, result)
        return result
      }
    }
    current = skipped
    skippedItems.set(engine, skipped)
    fadeAgain = () => {
      const { node, edge, label } = (dimmed = state.interactionStyles.dimmed)
      setControlRules(state, 'disabled', {
        nodes: [
          {
            id: 'graphspotlight-disabled-nodes',
            when: ({ key }) => has('node', key),
            appearance: { node, label }
          }
        ],
        edges: [
          {
            id: 'graphspotlight-disabled-edges',
            when: ({ key }) => has('edge', key),
            appearance: { edge, label }
          }
        ]
      })
    }
    if (fade) fadeAgain()
    else {
      fadeAgain = undefined
      setControlRules(state, 'disabled', null)
      // The list for the keyboard follows the next picture.
      engine.invalidateRender()
    }
  }

  apply(options)
  // A dark theme fades names with another color.
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    // React removes the engine of a graph before it cleans up effects.
    if (type === 'engine:destroyed') skippedItems.delete(engine)
    else if (
      type === 'render:after' &&
      state.interactionStyles.dimmed !== dimmed
    )
      fadeAgain?.()
  })
  return Object.assign(
    () => {
      stopEvents()
      if (skippedItems.get(engine) !== current) return
      skippedItems.delete(engine)
      setControlRules(state, 'disabled', null)
      engine.invalidateRender()
    },
    {
      update(next: DisabledItemsOptions<NodeData, EdgeData>) {
        if (skippedItems.get(engine) === current) apply(next)
      }
    }
  )
}

const keysOf = (
  items: readonly { readonly key: string }[]
): ReadonlySet<string> => new Set(items.map(({ key }) => key))
