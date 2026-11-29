import type { GraphId, GraphSnapshot, RawGraph } from '@graphspotlight/core'
import {
  traverseNeighborhood,
  type TraversalLimitReason
} from '@graphspotlight/analytics'

export type NeighborhoodDirection = 'predecessors' | 'successors' | 'both'

export interface NeighborhoodViewOptions {
  readonly direction: NeighborhoodDirection
  /** Inclusive hop limit, 1–4. */
  readonly depth: number
  /** Maximum nodes in the side view, including the anchor. */
  readonly maxNodes: number
  /** Ring spacing in side-view world units. Default 90. */
  readonly ringSpacing?: number
}

export interface NeighborhoodViewItem {
  readonly id: GraphId
  readonly label: string
  readonly depth: number
  /** Which side of the anchor the item was reached on. */
  readonly side: 'anchor' | 'predecessor' | 'successor'
}

export interface NeighborhoodView {
  readonly anchorId: GraphId
  readonly sourceVersion: number
  /** Graph for the side view. Node and edge ids are the original ids. */
  readonly graph: RawGraph
  readonly items: readonly NeighborhoodViewItem[]
  readonly truncated: boolean
  readonly limitReasons: readonly TraversalLimitReason[]
  /** Readable summary with the truncation hint. */
  readonly summary: string
}

const ANCHOR_FILL = '#2563eb'
const PREDECESSOR_FILL = '#7c3aed'
const SUCCESSOR_FILL = '#d97706'

/**
 * App recipe for GAP-I09: a bounded, separately laid out neighborhood of one
 * anchor. Pure and deterministic: it reads a source snapshot and returns a new
 * small graph whose ids are the original ids, so activation in the side view
 * maps back to the main graph without any shared state.
 */
export function buildNeighborhoodView(
  source: GraphSnapshot,
  anchorId: GraphId,
  options: NeighborhoodViewOptions
): NeighborhoodView | null {
  if (
    !Number.isInteger(options.depth) ||
    options.depth < 1 ||
    options.depth > 4
  )
    throw new RangeError('Neighborhood depth must be an integer from 1 to 4.')
  if (!Number.isInteger(options.maxNodes) || options.maxNodes < 2)
    throw new RangeError(
      'Neighborhood maxNodes must be an integer of at least 2.'
    )
  const anchor = source.nodes.find((node) => node.id === anchorId)
  if (!anchor) return null

  const sides: ('predecessor' | 'successor')[] =
    options.direction === 'both'
      ? ['predecessor', 'successor']
      : [options.direction === 'predecessors' ? 'predecessor' : 'successor']
  // Share the node budget between the sides so neither starves the other.
  const perSide = Math.max(
    2,
    Math.floor((options.maxNodes - 1) / sides.length) + 1
  )
  const reached = new Map<GraphId, NeighborhoodViewItem>([
    [
      anchor.id,
      { id: anchor.id, label: labelOf(anchor), depth: 0, side: 'anchor' }
    ]
  ])
  const limits = new Set<TraversalLimitReason>()
  const byId = new Map(source.nodes.map((node) => [node.id, node]))
  for (const side of sides) {
    const result = traverseNeighborhood(source, anchor.id, {
      direction: side === 'predecessor' ? 'in' : 'out',
      maxDepth: options.depth,
      maxNodes: perSide,
      maxEdgeVisits: 20_000
    })
    for (const reason of result.limitReasons) limits.add(reason)
    for (const visit of result.visits) {
      if (reached.has(visit.nodeId)) continue
      const node = byId.get(visit.nodeId)!
      reached.set(visit.nodeId, {
        id: visit.nodeId,
        label: labelOf(node),
        depth: visit.depth,
        side
      })
    }
  }
  // Depth limit is the requested bound, not a truncation the reader must act on.
  const truncated = limits.has('nodes') || limits.has('edges')

  const items = [...reached.values()]
  const spacing = options.ringSpacing ?? 90
  const positions = layoutRings(items, spacing)
  const ids = new Set(items.map((item) => item.id))
  const edges = source.edges.filter(
    (edge) => ids.has(edge.source) && ids.has(edge.target)
  )
  const graph: RawGraph = {
    nodes: items.map((item) => ({
      id: item.id,
      label: item.label,
      position: positions.get(item.id)!,
      attributes: {
        'graphora:style': {
          fill:
            item.side === 'anchor'
              ? ANCHOR_FILL
              : item.side === 'predecessor'
                ? PREDECESSOR_FILL
                : SUCCESSOR_FILL,
          radius: item.side === 'anchor' ? 14 : 9
        }
      }
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      directed: edge.directed
    }))
  }
  const counts = {
    predecessor: items.filter((item) => item.side === 'predecessor').length,
    successor: items.filter((item) => item.side === 'successor').length
  }
  const parts = sides.map((side) =>
    side === 'predecessor'
      ? `${counts.predecessor} predecessors`
      : `${counts.successor} successors`
  )
  const summary =
    `${labelOf(anchor)}: ${parts.join(' and ')} within ${options.depth} ` +
    `hop${options.depth === 1 ? '' : 's'}.` +
    (truncated
      ? ` Truncated at ${options.maxNodes} nodes; more neighbors exist. Lower the depth or open the view from a neighbor.`
      : '')
  return {
    anchorId: anchor.id,
    sourceVersion: source.version,
    graph,
    items,
    truncated,
    limitReasons: [...limits],
    summary
  }
}

/**
 * Concentric rings by hop distance. Predecessors fill the left half and
 * successors the right half of each ring, so direction reads at a glance.
 */
function layoutRings(
  items: readonly NeighborhoodViewItem[],
  spacing: number
): Map<GraphId, { x: number; y: number }> {
  const positions = new Map<GraphId, { x: number; y: number }>()
  const groups = new Map<string, NeighborhoodViewItem[]>()
  for (const item of items) {
    if (item.side === 'anchor') {
      positions.set(item.id, { x: 0, y: 0 })
      continue
    }
    const key = `${item.side}:${item.depth}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const both =
    items.some((item) => item.side === 'predecessor') &&
    items.some((item) => item.side === 'successor')
  for (const [key, group] of groups) {
    const [side, depthText] = key.split(':')
    const radius = Number(depthText) * spacing
    // Half circle per side when both are shown, else the full circle.
    const start = both
      ? side === 'predecessor'
        ? Math.PI / 2
        : -Math.PI / 2
      : -Math.PI / 2
    const span = both ? Math.PI : Math.PI * 2
    group.forEach((item, index) => {
      const t = both ? (index + 0.5) / group.length : index / group.length
      const angle = start + span * t
      positions.set(item.id, {
        x: Math.round(Math.cos(angle) * radius * 100) / 100,
        y: Math.round(Math.sin(angle) * radius * 100) / 100
      })
    })
  }
  return positions
}

function labelOf(node: { id: GraphId; label?: string }): string {
  return node.label ? node.label : String(node.id)
}
