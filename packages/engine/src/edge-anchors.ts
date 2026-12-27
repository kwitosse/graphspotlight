import type { GraphEdge } from '@graphspotlight/core'
import type { RenderNode, WorldPoint } from '@graphspotlight/renderer'

/** One visible source edge and its resolved render endpoints. */
export interface GraphEdgeAnchorInput<NodeData = unknown, EdgeData = unknown> {
  readonly edge: GraphEdge<EdgeData>
  readonly source: RenderNode<NodeData>
  readonly target: RenderNode<NodeData>
  /**
   * The way that the layout found, from node center to node center. Missing
   * without one, for example after someone has moved a node.
   */
  readonly route?: readonly WorldPoint[]
}

/**
 * Explicit world-space attachment points. An omitted end keeps the default
 * node-boundary clipping.
 */
export interface GraphEdgeAnchors {
  readonly source?: WorldPoint
  readonly target?: WorldPoint
  /**
   * Optional user-owned bend points between the ends. They replace a layout
   * route for this edge.
   */
  readonly waypoints?: readonly WorldPoint[]
}

/**
 * Pure, synchronous presentation hook for explicit edge attachment points,
 * for example semantic ports. It is not called for aggregate edges.
 */
export type GraphEdgeAnchorResolver<NodeData = unknown, EdgeData = unknown> = (
  input: GraphEdgeAnchorInput<NodeData, EdgeData>
) => GraphEdgeAnchors | null | undefined

function finitePoint(value: unknown): WorldPoint | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { x, y } = value as { x?: unknown; y?: unknown }
  return typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y)
    ? Object.freeze({ x, y })
    : undefined
}

/** Validate resolver output; malformed points fall back to boundary clipping. */
export function resolveEdgeAnchors<NodeData, EdgeData>(
  resolver: GraphEdgeAnchorResolver<NodeData, EdgeData> | null,
  input: GraphEdgeAnchorInput<NodeData, EdgeData>
): {
  sourceAnchor?: WorldPoint
  targetAnchor?: WorldPoint
  waypoints?: readonly WorldPoint[]
} {
  if (resolver === null) return {}
  const anchors = resolver(input)
  if (anchors === null || anchors === undefined) return {}
  const sourceAnchor = finitePoint(anchors.source)
  const targetAnchor = finitePoint(anchors.target)
  const waypoints = Array.isArray(anchors.waypoints)
    ? anchors.waypoints.map(finitePoint)
    : []
  const valid =
    waypoints.length > 0 && waypoints.every((point) => point !== undefined)
  return {
    ...(sourceAnchor ? { sourceAnchor } : {}),
    ...(targetAnchor ? { targetAnchor } : {}),
    ...(valid ? { waypoints: Object.freeze(waypoints as WorldPoint[]) } : {})
  }
}
