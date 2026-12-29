import type {
  RenderNode,
  RenderEdge,
  RenderLabel,
  RenderSnapshot,
  ResolvedEdgeStyle
} from './contract.js'
import type { WorldPoint } from './viewport.js'
import { mergeInteractionRenderState } from './styles.js'
import { normalizeStrokeDash, normalizeEdgeMarker } from './edge-decorations.js'

const prepared = new WeakSet<object>()

/** Copy/freeze resolved rendering fields without freezing application data or attributes. */
export function freezeRenderSnapshot<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  if (prepared.has(snapshot)) return snapshot
  const result: RenderSnapshot<NodeData, EdgeData> = Object.freeze({
    ...snapshot,
    ...(snapshot.displayDetail
      ? {
          displayDetail: Object.freeze({
            ...snapshot.displayDetail,
            ...(snapshot.displayDetail.stationaryLabels
              ? {
                  stationaryLabels: Object.freeze({
                    ...snapshot.displayDetail.stationaryLabels
                  })
                }
              : {})
          })
        }
      : {}),
    viewport: Object.freeze({
      ...snapshot.viewport,
      center: point(snapshot.viewport.center)
    }),
    nodes: prepared.has(snapshot.nodes)
      ? snapshot.nodes
      : Object.freeze(snapshot.nodes.map(prepareNode)),
    edges: prepared.has(snapshot.edges)
      ? snapshot.edges
      : prepareEdges(snapshot.edges),
    labels: prepared.has(snapshot.labels)
      ? snapshot.labels
      : Object.freeze(snapshot.labels.map(prepareLabel)),
    theme: Object.freeze({
      ...snapshot.theme,
      node: Object.freeze({ ...snapshot.theme.node }),
      edge: edgeStyle(snapshot.theme.edge),
      label: Object.freeze({ ...snapshot.theme.label })
    }),
    interaction:
      Object.isFrozen(snapshot.interaction) &&
      [
        snapshot.interaction.selectedNodeIds,
        snapshot.interaction.selectedEdgeIds,
        snapshot.interaction.highlightedNodeIds,
        snapshot.interaction.highlightedEdgeIds
      ].every(Object.isFrozen)
        ? snapshot.interaction
        : mergeInteractionRenderState(snapshot.interaction),
    ...(snapshot.view === undefined
      ? {}
      : { view: Object.freeze({ ...snapshot.view }) })
  })
  prepared.add(result.nodes)
  prepared.add(result.edges)
  prepared.add(result.labels)
  prepared.add(result)
  return result
}

export function isPreparedRenderSnapshot(snapshot: object): boolean {
  return prepared.has(snapshot)
}

/** Whether this node, edge or label array was frozen with its records. */
export function arePreparedRecords(records: readonly unknown[]): boolean {
  return prepared.has(records)
}

/** Freezes an array whose records are all frozen already. */
export function prepareRecords(records: readonly unknown[]): void {
  prepared.add(Object.freeze(records))
}

/**
 * Marks edge records whose fields are frozen, except maybe parts of the style.
 * Checking all fields of a million edges takes longer than making them.
 */
export function prepareOwnEdges(edges: readonly RenderEdge[]): void {
  let frozen: ResolvedEdgeStyle | undefined
  for (const { style } of edges) {
    if (style === frozen) continue
    if (!edgeStyleFrozen(style)) return
    frozen = style
  }
  prepareRecords(edges)
}

/** @hidden */
export function prepareNode<N>(node: RenderNode<N>): RenderNode<N> {
  return Object.isFrozen(node) &&
    Object.isFrozen(node.position) &&
    Object.isFrozen(node.size) &&
    Object.isFrozen(node.style)
    ? node
    : Object.freeze({
        ...node,
        position: point(node.position),
        size: Object.freeze({ ...node.size }),
        style: Object.isFrozen(node.style)
          ? node.style
          : Object.freeze({ ...node.style })
      })
}

function prepareEdges<E>(
  edges: readonly RenderEdge<E>[]
): readonly RenderEdge<E>[] {
  // Edges that follow each other often have the same style.
  let frozen: ResolvedEdgeStyle | undefined
  return Object.freeze(
    edges.map((edge) => {
      const result = prepareEdge(edge, frozen)
      frozen = result.style
      return result
    })
  )
}

/** @hidden */
export function prepareEdge<E>(
  edge: RenderEdge<E>,
  frozen?: ResolvedEdgeStyle
): RenderEdge<E> {
  return (edge.provenance === undefined ||
    (Object.isFrozen(edge.provenance) &&
      Object.isFrozen(edge.provenance.sourceEdges) &&
      edge.provenance.sourceEdges.every(Object.isFrozen))) &&
    Object.isFrozen(edge) &&
    Object.isFrozen(edge.sourcePoint) &&
    Object.isFrozen(edge.targetPoint) &&
    (edge.style === frozen || edgeStyleFrozen(edge.style)) &&
    (edge.route === undefined ||
      (Object.isFrozen(edge.route) && edge.route.every(Object.isFrozen))) &&
    (edge.sourceAnchor === undefined || Object.isFrozen(edge.sourceAnchor)) &&
    (edge.targetAnchor === undefined || Object.isFrozen(edge.targetAnchor))
    ? edge
    : Object.freeze({
        ...edge,
        ...(edge.provenance
          ? {
              provenance: Object.freeze({
                sourceEdges: Object.freeze(
                  edge.provenance.sourceEdges.map((source) =>
                    Object.freeze({ ...source })
                  )
                )
              })
            }
          : {}),
        sourcePoint: point(edge.sourcePoint),
        targetPoint: point(edge.targetPoint),
        ...(edge.route === undefined
          ? {}
          : { route: Object.freeze(edge.route.map(point)) }),
        ...(edge.sourceAnchor === undefined
          ? {}
          : { sourceAnchor: point(edge.sourceAnchor) }),
        ...(edge.targetAnchor === undefined
          ? {}
          : { targetAnchor: point(edge.targetAnchor) }),
        style: edgeStyle(edge.style)
      })
}

/** @hidden */
export function prepareLabel(label: RenderLabel): RenderLabel {
  return Object.freeze({
    ...label,
    position: point(label.position),
    ...(label.screenOffset === undefined
      ? {}
      : { screenOffset: point(label.screenOffset) }),
    ...(label.pathAnchor === undefined
      ? {}
      : { pathAnchor: Object.freeze({ ...label.pathAnchor }) }),
    style:
      Object.isFrozen(label.style) &&
      Object.isFrozen(label.style.backgroundInsets)
        ? label.style
        : Object.freeze({
            ...label.style,
            ...(label.style.backgroundInsets === undefined
              ? {}
              : {
                  backgroundInsets: Object.freeze({
                    ...label.style.backgroundInsets
                  })
                })
          }),
    ...(label.layoutCenter === undefined
      ? {}
      : { layoutCenter: point(label.layoutCenter) })
  })
}

function point(value: WorldPoint): WorldPoint {
  return Object.isFrozen(value)
    ? value
    : Object.freeze({ x: value.x, y: value.y })
}

function edgeStyle(style: ResolvedEdgeStyle): ResolvedEdgeStyle {
  return edgeStyleFrozen(style)
    ? style
    : Object.freeze({
        ...style,
        arrow: Object.freeze({ ...style.arrow }),
        ...(style.strokeDash === undefined
          ? {}
          : { strokeDash: normalizeStrokeDash(style.strokeDash) }),
        ...(style.startMarker === undefined
          ? {}
          : { startMarker: normalizeEdgeMarker(style.startMarker) }),
        ...(style.endMarker === undefined
          ? {}
          : { endMarker: normalizeEdgeMarker(style.endMarker) })
      })
}

function edgeStyleFrozen(style: ResolvedEdgeStyle): boolean {
  return (
    Object.isFrozen(style) &&
    Object.isFrozen(style.arrow) &&
    (style.strokeDash === undefined || Object.isFrozen(style.strokeDash)) &&
    (style.startMarker === undefined || Object.isFrozen(style.startMarker)) &&
    (style.endMarker === undefined || Object.isFrozen(style.endMarker))
  )
}
