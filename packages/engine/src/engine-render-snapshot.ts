import { getSourceNodeSize } from '@graphspotlight/core'
import type { EngineState } from './engine-state.js'
import type { GraphId } from '@graphspotlight/core'
import {
  type RenderSnapshot,
  resolveNodeStyle,
  resolveEdgeStyle,
  DEFAULT_INTERACTION_RENDER_STATE,
  resolveDisplayDetail,
  freezeRenderSnapshot,
  GRAPHORA_STYLE_ATTRIBUTE,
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

const origin = Object.freeze({ x: 0, y: 0 })

export function createPresentationSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  view?: GraphViewSnapshot<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  const snapshot = createRenderSnapshot(runtime, view)
  return runtime.renderSnapshotCache?.presentation ?? snapshot
}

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
  const interactionStyles = runtime.interactionStyles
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
    runtime.renderSnapshotCache.interaction === runtime.interaction &&
    runtime.renderSnapshotCache.interactionStyles === interactionStyles
  ) {
    if (runtime.renderSnapshotCache.viewport !== runtime.viewport) {
      const { snapshot, presentation } = runtime.renderSnapshotCache
      const viewport = runtime.viewport
      const displayDetail = runtime.displayDecision
      runtime.renderSnapshotCache = {
        ...runtime.renderSnapshotCache,
        viewport,
        snapshot: freezeRenderSnapshot({
          ...snapshot,
          viewport,
          displayDetail
        }),
        ...(presentation && {
          presentation: freezeRenderSnapshot({
            ...presentation,
            viewport,
            displayDetail
          })
        })
      }
    }
    return runtime.renderSnapshotCache.snapshot
  }
  const interaction = projectInteraction(runtime.interaction, snapshot)
  const styles = getEvaluatedStyles(runtime, snapshot)
  const cache = runtime.renderRecords
  const renderNodes = new Map<string, RenderNode<NodeData>>()
  const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
    const position =
      runtime.previewPositions?.get(node.key) ??
      runtime.simulationPositions?.get(node.key) ??
      runtime.animationPositions?.get(node.key) ??
      node.position ??
      origin
    const cached = cache.nodes.get(node)
    const baseStyle = styles.nodes.get(node.key)?.node
    const style =
      cached &&
      cached.baseStyle === baseStyle &&
      cached.interaction === interaction &&
      cached.interactionStyles === interactionStyles &&
      !(GRAPHORA_STYLE_ATTRIBUTE in node.attributes)
        ? cached.record.style
        : resolveNodeStyle({
            id: node.id,
            theme: runtime.theme,
            baseStyle,
            attributes: node.attributes,
            interaction,
            interactionStyles
          })

    const measurement =
      getSourceNodeSize(node.attributes) ??
      runtime.nodeMeasurements.get(node.key)
    if (
      cached &&
      cached.record.position === position &&
      cached.measurement === measurement &&
      cached.record.style === style
    ) {
      cached.baseStyle = baseStyle
      cached.interaction = interaction
      cached.interactionStyles = interactionStyles
      renderNodes.set(node.key, cached.record)
      return cached.record
    }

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
    cache.nodes.set(node, {
      record: renderNode,
      baseStyle,
      interaction,
      interactionStyles,
      measurement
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
  const edgeProvenance = cache.edgeProvenance(
    snapshot.provenance.edges,
    () => runtime.engine.store.snapshot().edges
  )
  const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
    const cached = cache.edges.get(edge)
    const baseStyle = styles.edges.get(edge.key)?.edge
    const style =
      cached &&
      cached.baseStyle === baseStyle &&
      cached.interaction === interaction &&
      cached.interactionStyles === interactionStyles &&
      !(GRAPHORA_STYLE_ATTRIBUTE in edge.attributes)
        ? cached.record.style
        : resolveEdgeStyle({
            id: edge.id,
            theme: runtime.theme,
            baseStyle,
            attributes: edge.attributes,
            interaction,
            interactionStyles
          })

    const anchorSource = renderNodes.get(edge.sourceKey)
    const anchorTarget = renderNodes.get(edge.targetKey)
    const sourcePoint = anchorSource?.position ?? origin
    const targetPoint = anchorTarget?.position ?? origin
    const provenance = edgeProvenance.get(edge.key)
    const route = routes.get(edge.key)?.points
    const resolveAnchors =
      runtime.edgeAnchors !== null &&
      provenance === undefined &&
      anchorSource !== undefined &&
      anchorTarget !== undefined
    if (
      !resolveAnchors &&
      cached &&
      cached.record.sourcePoint === sourcePoint &&
      cached.record.targetPoint === targetPoint &&
      cached.record.provenance === provenance &&
      cached.record.route === route &&
      cached.record.sourceAnchor === undefined &&
      cached.record.targetAnchor === undefined &&
      cached.record.style === style
    ) {
      cached.baseStyle = baseStyle
      cached.interaction = interaction
      cached.interactionStyles = interactionStyles
      return cached.record
    }
    const anchors = resolveAnchors
      ? resolveEdgeAnchors(runtime.edgeAnchors, {
          edge,
          source: anchorSource,
          target: anchorTarget
        })
      : undefined
    const record: RenderEdge<EdgeData> = Object.freeze({
      id: edge.id,
      key: edge.key,
      sourceId: edge.source,
      targetId: edge.target,
      sourceKey: edge.sourceKey,
      targetKey: edge.targetKey,
      sourcePoint,
      targetPoint,
      label: edge.label,
      data: edge.data,
      attributes: edge.attributes,
      directed: edge.directed,
      ...(provenance === undefined ? {} : { provenance }),
      ...(anchors?.waypoints
        ? {
            route: Object.freeze([
              sourcePoint,
              ...anchors.waypoints,
              targetPoint
            ])
          }
        : route === undefined
          ? {}
          : { route }),
      ...(anchors?.sourceAnchor ? { sourceAnchor: anchors.sourceAnchor } : {}),
      ...(anchors?.targetAnchor ? { targetAnchor: anchors.targetAnchor } : {}),
      style
    })
    cache.edges.set(edge, { record, baseStyle, interaction, interactionStyles })
    return record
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
      interactionStyles,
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
    ...(snapshot.view === undefined ? {} : { view: snapshot.view }),
    ...(runtime.blendedView === snapshot && { blend: true })
  })
  const presentation = runtime.raiseActiveItems
    ? raiseActiveItems(renderSnapshot)
    : undefined
  runtime.renderSnapshotCache = {
    view: snapshot,
    viewport: runtime.viewport,
    interaction: runtime.interaction,
    interactionStyles,
    snapshot: renderSnapshot,
    ...(presentation && { presentation })
  }
  return renderSnapshot
}

export interface RenderSnapshotCache<NodeData, EdgeData> {
  readonly view: GraphViewSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState | null
  readonly interaction: InteractionRenderState
  readonly interactionStyles: ResolvedInteractionStyleSet
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  readonly presentation?: RenderSnapshot<NodeData, EdgeData>
}

function raiseActiveItems<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> | undefined {
  const { interaction } = snapshot
  const nodes = raiseSelected(
    snapshot.nodes,
    interaction.selectedNodeIds,
    interaction.draggingNodeId
  )
  const edges = raiseSelected(snapshot.edges, interaction.selectedEdgeIds)
  return nodes === snapshot.nodes && edges === snapshot.edges
    ? undefined
    : freezeRenderSnapshot({ ...snapshot, nodes, edges })
}

function raiseSelected<Item extends { readonly key: string }>(
  items: readonly Item[],
  selectedIds: readonly GraphId[],
  draggedId: GraphId | null = null
): readonly Item[] {
  if (selectedIds.length === 0 && draggedId === null) return items
  const selectedKeys = new Set(selectedIds.map(String))
  const draggedKey = draggedId === null ? null : String(draggedId)
  const base: Item[] = []
  const selected: Item[] = []
  let dragged: Item | undefined
  for (const item of items) {
    if (item.key === draggedKey) dragged = item
    else if (selectedKeys.has(item.key)) selected.push(item)
    else base.push(item)
  }
  if (dragged) selected.push(dragged)
  return selected.length === 0 ? items : base.concat(selected)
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
        style:
          label.ownerType === 'edge'
            ? { visible: theme.label.visible, ...label.style }
            : label.style,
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
