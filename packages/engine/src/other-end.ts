import type { GraphId, GraphNode, Point } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'
import {
  findItem,
  selectItem,
  showItem,
  type GraphItemControlOptions
} from './graph-items.js'

export interface ShowOtherEndOptions extends GraphItemControlOptions {
  /**
   * Where the edge was clicked, in graph units: `worldPoint` of the click. The
   * camera then goes to the end that is further away from it.
   */
  readonly from?: Point
  /** Selects the node at that end. Defaults to true. */
  readonly select?: boolean
}

function isInView({ x, y }: Point, viewport: ViewportState): boolean {
  const { center, zoom, width, height } = viewport
  return (
    Math.abs(x - center.x) * zoom <= width / 2 &&
    Math.abs(y - center.y) * zoom <= height / 2
  )
}

/**
 * Moves the camera along an edge to the end that is out of view, and selects the
 * node there. When both ends are in view or both are not, it takes the one that
 * is further away from `from`, or else from the middle of the view. Call it from
 * the click handler of the edges. Returns the node, or `null` when the edge is
 * not in the picture.
 */
export function showOtherEnd<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  edgeId: GraphId,
  options: ShowOtherEndOptions = {}
): GraphNode<NodeData> | null {
  const item = findItem(engine.viewSnapshot(), 'edge', edgeId)
  if (item?.type !== 'edge') return null
  const { source, target } = item
  if (!source?.position || !target?.position) return null
  const viewport = engine.getViewport()
  const { x, y } = options.from ?? viewport.center
  const away = (node: GraphNode) =>
    // Out of view counts before any distance.
    (isInView(node.position!, viewport) ? 0 : 1e12) +
    Math.hypot(node.position!.x - x, node.position!.y - y)
  const node = away(source) > away(target) ? source : target
  if (options.select !== false)
    selectItem(engine, { type: 'node', node }, options)
  showItem(engine, { type: 'node', node }, options)
  return node
}
