import type { EngineState } from './engine-state.js'
import {
  type RenderSnapshot,
  resolveNodeStyle,
  resolveEdgeStyle,
  DEFAULT_INTERACTION_RENDER_STATE,
  resolveDisplayDetail,
  freezeRenderSnapshot,
  type WorldPoint,
  type RenderNode,
  type RenderEdge,
  type ViewportState,
  type InteractionRenderState,
  type ResolvedTheme,
  type ResolvedInteractionStyleSet,
  type RenderLabel,
  resolveLabelStyle
} from '@graphspotlight/renderer'
import { getEvaluatedStyles } from './engine-rendering.js'
import type { GraphViewSnapshot } from './view.js'
import {
  GraphStyleEvaluationError,
  type EvaluatedStyles
} from './style-rules.js'
import { resolveEdgeAnchors } from './edge-anchors.js'
import { projectGroupedInteraction } from './semantic-interaction.js'
import type { AdditionalLabel } from './additional-labels.js'

export function createArtifactRepairSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  const input = runtime.engine.viewSnapshot()
  const render = createRenderSnapshot(runtime, input)
  const styles = getEvaluatedStyles(runtime, input)
  const nodes = render.nodes.map((node) => ({
    ...node,
    style: resolveNodeStyle({
      id: node.id,
      theme: runtime.theme,
      attributes: node.attributes,
      baseStyle: styles.nodes.get(node.key)?.node
    })
  }))
  const edges = render.edges.map((edge) => ({
    ...edge,
    style: resolveEdgeStyle({
      id: edge.id,
      theme: runtime.theme,
      attributes: edge.attributes,
      baseStyle: styles.edges.get(edge.key)?.edge
    })
  }))
  return {
    ...render,
    nodes,
    edges,
    interaction: render.interaction,
    labels: createRenderLabels(
      nodes,
      edges,
      runtime.theme,
      DEFAULT_INTERACTION_RENDER_STATE,
      runtime.interactionStyles,
      styles,
      runtime.additionalLabels
    )
  }
}

export function createRenderSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<
    NodeData,
    EdgeData
  > = runtime.engine.viewSnapshot()
): RenderSnapshot<NodeData, EdgeData> {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot read resolved styles reentrantly.'
    )
  runtime.displayDecision = resolveDisplayDetail(
    runtime.displayDetail,
    {
      zoom: runtime.viewport.zoom,
      visibleNodeCount: snapshot.nodes.length,
      visibleEdgeCount: snapshot.edges.length,
      moving: runtime.motionOwners.size > 0
    },
    runtime.displayDecision
  )
  if (
    runtime.renderSnapshotCache?.view === snapshot &&
    runtime.renderSnapshotCache.interaction === runtime.interaction
  ) {
    if (runtime.renderSnapshotCache.viewport !== runtime.viewport) {
      runtime.renderSnapshotCache = {
        ...runtime.renderSnapshotCache,
        viewport: runtime.viewport,
        snapshot: freezeRenderSnapshot({
          ...runtime.renderSnapshotCache.snapshot,
          viewport: runtime.viewport,
          displayDetail: runtime.displayDecision
        })
      }
    }
    return runtime.renderSnapshotCache.snapshot
  }
  const interaction = projectInteraction(runtime.interaction, snapshot)
  const styles = getEvaluatedStyles(runtime, snapshot)
  const nodePositions = new Map<string, WorldPoint>()
  const renderNodes = new Map<string, RenderNode<NodeData>>()
  const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
    const position =
      runtime.previewPositions?.get(node.key) ??
      runtime.simulationPositions?.get(node.key) ??
      runtime.animationPositions?.get(node.key) ??
      node.position ??
      Object.freeze({ x: 0, y: 0 })
    const style = resolveNodeStyle({
      id: node.id,
      theme: runtime.theme,
      baseStyle: styles.nodes.get(node.key)?.node,
      attributes: node.attributes,
      interaction,
      interactionStyles: runtime.interactionStyles
    })

    nodePositions.set(node.key, position)
    const measurement = runtime.nodeMeasurements.get(node.key)

    const renderNode: RenderNode<NodeData> = Object.freeze({
      id: node.id,
      key: node.key,
      position,
      radius: measurement
        ? Math.max(measurement.width, measurement.height) / 2
        : style.radius,
      ...(measurement ? { boundary: 'rectangle' as const } : {}),
      size: Object.freeze(
        measurement
          ? { width: measurement.width, height: measurement.height }
          : {
              width: style.radius * 2,
              height: style.radius * 2
            }
      ),
      label: node.label,
      data: node.data,
      attributes: node.attributes,
      needsLayout: node.needsLayout,
      style
    })
    renderNodes.set(node.key, renderNode)
    return renderNode
  })
  const routes = new Map(
    runtime.previewPositions === null &&
      runtime.animationPositions === null &&
      runtime.simulationPositions === null
      ? runtime.layoutArtifacts.edgeRoutes?.map((route) => [route.key, route])
      : []
  )
  const placements = new Map(
    runtime.previewPositions === null &&
      runtime.animationPositions === null &&
      runtime.simulationPositions === null
      ? runtime.layoutArtifacts.labelPlacements?.map((label) => [
          label.id,
          label.center
        ])
      : []
  )
  const edgeProvenance = new Map(
    snapshot.provenance.edges
      .filter((item) => item.kind === 'aggregate')
      .map((item) => [item.visibleKey, item.sourceEdgeKeys])
  )
  const originalEdges = new Map(
    edgeProvenance.size
      ? runtime.engine.store
          .snapshot()
          .edges.map((edge) => [edge.key, edge] as const)
      : []
  )
  const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
    const style = resolveEdgeStyle({
      id: edge.id,
      theme: runtime.theme,
      baseStyle: styles.edges.get(edge.key)?.edge,
      attributes: edge.attributes,
      interaction,
      interactionStyles: runtime.interactionStyles
    })

    const anchorSource = renderNodes.get(edge.sourceKey)
    const anchorTarget = renderNodes.get(edge.targetKey)
    const anchors: ReturnType<typeof resolveEdgeAnchors> =
      runtime.edgeAnchors === null ||
      edgeProvenance.has(edge.key) ||
      anchorSource === undefined ||
      anchorTarget === undefined
        ? {}
        : resolveEdgeAnchors(runtime.edgeAnchors, {
            edge,
            source: anchorSource,
            target: anchorTarget
          })

    return Object.freeze({
      id: edge.id,
      key: edge.key,
      sourceId: edge.source,
      targetId: edge.target,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      sourcePoint: nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
      targetPoint: nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 },
      label: edge.label,
      data: edge.data,
      attributes: edge.attributes,
      directed: edge.directed,
      ...(edgeProvenance.has(edge.key)
        ? {
            provenance: Object.freeze({
              sourceEdges: Object.freeze(
                edgeProvenance.get(edge.key)!.map((key) => {
                  const source = originalEdges.get(key)
                  if (!source)
                    throw new Error(
                      'Visible edge provenance references a missing source edge.'
                    )
                  return Object.freeze({ id: source.id, key: source.key })
                })
              )
            })
          }
        : {}),
      ...(anchors.waypoints
        ? {
            route: Object.freeze([
              nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
              ...anchors.waypoints,
              nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 }
            ])
          }
        : routes.has(edge.key)
          ? { route: routes.get(edge.key)!.points }
          : {}),
      ...(anchors.sourceAnchor ? { sourceAnchor: anchors.sourceAnchor } : {}),
      ...(anchors.targetAnchor ? { targetAnchor: anchors.targetAnchor } : {}),
      style
    })
  })

  const renderSnapshot = freezeRenderSnapshot<NodeData, EdgeData>({
    displayDetail: runtime.displayDecision,
    viewport: runtime.viewport,
    nodes,
    edges,
    labels: createRenderLabels(
      nodes,
      edges,
      runtime.theme,
      interaction,
      runtime.interactionStyles,
      styles,
      runtime.additionalLabels
    ).map((label) => {
      const layoutCenter = placements.get(String(label.id))
      return layoutCenter === undefined ? label : { ...label, layoutCenter }
    }),
    theme: runtime.theme,
    interaction,
    version: snapshot.sourceVersion,
    sourceVersion: snapshot.sourceVersion,
    ...(snapshot.view === undefined ? {} : { view: snapshot.view })
  })
  runtime.renderSnapshotCache = {
    view: snapshot,
    viewport: runtime.viewport,
    interaction: runtime.interaction,
    snapshot: renderSnapshot
  }
  return renderSnapshot
}

export interface RenderSnapshotCache<NodeData, EdgeData> {
  readonly view: GraphViewSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState
  readonly interaction: InteractionRenderState
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
}

function projectInteraction<NodeData, EdgeData>(
  interaction: InteractionRenderState,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): InteractionRenderState {
  if (snapshot.view === undefined) {
    return interaction
  }
  if (
    snapshot.provenance.nodes.some((provenance) => provenance.kind === 'group')
  )
    return projectGroupedInteraction(interaction, snapshot)
  const nodeIds = new Set(snapshot.nodes.map((node) => node.id))
  const edgeIds = new Set(snapshot.edges.map((edge) => edge.id))
  return Object.freeze({
    hoveredNodeId:
      interaction.hoveredNodeId !== null &&
      nodeIds.has(interaction.hoveredNodeId)
        ? interaction.hoveredNodeId
        : null,
    hoveredEdgeId:
      interaction.hoveredEdgeId !== null &&
      edgeIds.has(interaction.hoveredEdgeId)
        ? interaction.hoveredEdgeId
        : null,
    selectedNodeIds: Object.freeze(
      interaction.selectedNodeIds.filter((id) => nodeIds.has(id))
    ),
    selectedEdgeIds: Object.freeze(
      interaction.selectedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    focusedNodeId:
      interaction.focusedNodeId !== null &&
      nodeIds.has(interaction.focusedNodeId)
        ? interaction.focusedNodeId
        : null,
    focusedEdgeId:
      interaction.focusedEdgeId !== null &&
      edgeIds.has(interaction.focusedEdgeId)
        ? interaction.focusedEdgeId
        : null,
    highlightedNodeIds: Object.freeze(
      interaction.highlightedNodeIds.filter((id) => nodeIds.has(id))
    ),
    highlightedEdgeIds: Object.freeze(
      interaction.highlightedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    draggingNodeId:
      interaction.draggingNodeId !== null &&
      nodeIds.has(interaction.draggingNodeId)
        ? interaction.draggingNodeId
        : null
  })
}

function createRenderLabels<NodeData, EdgeData>(
  nodes: readonly RenderNode<NodeData>[],
  edges: readonly RenderEdge<EdgeData>[],
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  styles: EvaluatedStyles,
  additionalLabels: readonly AdditionalLabel[]
): readonly RenderLabel[] {
  const labels: RenderLabel[] = []

  for (const node of nodes) {
    if (node.label === undefined || !node.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'node',
      ownerId: node.id,
      theme,
      baseStyle: styles.nodes.get(node.key)?.label,
      attributes: node.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `node:${node.key}:label`,
      ownerType: 'node',
      ownerId: node.id,
      ownerKey: node.key,
      text: node.label,
      position: node.position,
      style
    })
  }

  for (const edge of edges) {
    if (edge.label === undefined || !edge.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'edge',
      ownerId: edge.id,
      theme,
      baseStyle: styles.edges.get(edge.key)?.label,
      attributes: edge.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `edge:${edge.key}:label`,
      ownerType: 'edge',
      ownerId: edge.id,
      ownerKey: edge.key,
      text: edge.label,
      position: {
        x: (edge.sourcePoint.x + edge.targetPoint.x) / 2,
        y: (edge.sourcePoint.y + edge.targetPoint.y) / 2
      },
      style
    })
  }

  if (additionalLabels.length > 0) {
    const nodeOwners = new Map(nodes.map((node) => [node.id, node]))
    const edgeOwners = new Map(edges.map((edge) => [edge.id, edge]))
    for (const label of additionalLabels) {
      const owner =
        label.ownerType === 'node'
          ? nodeOwners.get(label.ownerId)
          : edgeOwners.get(label.ownerId)
      if (!owner || !owner.style.visible) continue
      const base =
        label.ownerType === 'node'
          ? styles.nodes.get(owner.key)?.label
          : styles.edges.get(owner.key)?.label
      const style = resolveLabelStyle({
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        theme,
        baseStyle: base,
        style: label.style,
        attributes: owner.attributes,
        interaction,
        interactionStyles
      })
      if (!style.visible) continue
      const position =
        'position' in owner
          ? owner.position
          : {
              x: (owner.sourcePoint.x + owner.targetPoint.x) / 2,
              y: (owner.sourcePoint.y + owner.targetPoint.y) / 2
            }
      labels.push({
        id: label.id,
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        ownerKey: owner.key,
        text: label.text,
        position,
        style,
        ...(label.pathAnchor === undefined
          ? {
              screenOffset: label.screenOffset ?? Object.freeze({ x: 0, y: 0 })
            }
          : { pathAnchor: label.pathAnchor })
      })
    }
  }
  return labels
}
