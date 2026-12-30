import { ownNodeSize } from './node-size.js'
import type { EngineState } from './engine-state.js'
import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import type { LayoutNodePosition } from '@graphspotlight/layouts'
import type {
  EdgeStyleInput,
  NodeStyleInput,
  RenderSnapshot,
  RenderNode,
  NodeBadge,
  ResolvedEdgeStyle,
  ResolvedLabelStyle,
  ResolvedNodeStyle,
  RenderEdge,
  ViewportState,
  InteractionRenderState,
  ResolvedTheme,
  ResolvedInteractionStyleSet,
  RenderLabel
} from '@graphspotlight/renderer'
import {
  resolveNodeStyle,
  resolveEdgeStyle,
  DEFAULT_INTERACTION_RENDER_STATE,
  resolveDisplayDetail,
  freezeRenderSnapshot,
  GRAPHORA_STYLE_ATTRIBUTE,
  resolveLabelStyle,
  addEdgesOf,
  areFewChanges,
  denseEdgeStep,
  edgeEndPlaces,
  fittedLabelStyle,
  isFittedSize,
  largeGraphTools,
  prepareEdge,
  prepareOwnEdges,
  prepareLabel,
  prepareNode,
  raiseRecords,
  recordChanges,
  type RecordChanges,
  recordPlaces,
  replaceRecords,
  setEdgeEndPlaces
} from '@graphspotlight/renderer/internal'
import { fadeEverything, findClearItems } from './clear-items.js'
import { currentLayoutArtifacts } from './engine-layout-artifacts.js'
import { getEvaluatedStyles } from './evaluated-styles.js'
import { changedPlaces, readLoadedEdgeEnds } from './group-index.js'
import { isSourceOnlyView, type GraphViewSnapshot } from './view.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import {
  collectRestyled,
  GraphStyleEvaluationError,
  type EvaluatedStyles
} from './style-rules.js'
import { sameLook } from './render-record-cache.js'
import { resolveEdgeAnchors } from './edge-anchors.js'
import {
  createEdgeBoxes,
  hasEdgeBoxes,
  type EdgeBoxes
} from './edge-group-ends.js'
import { projectGroupedInteraction } from './semantic-interaction.js'
import type { AdditionalLabel } from './additional-labels.js'

const origin = Object.freeze({ x: 0, y: 0 })
const NO_PROVENANCE = Object.freeze([])
/** Making the records of a smaller graph again takes about a millisecond. */
const MIN_KEPT_ITEMS = 1_000
/** As wide as a phone, in CSS pixels. */
const NARROW_VIEW = 480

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
      baseStyle: styles.edges.get(edge.key)?.edge,
      edgeCount: render.edges.length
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
  // Names next to bars break elsewhere when a phone turns.
  const { width } = runtime.viewport
  const last = runtime.renderSnapshotCache?.viewport?.width
  if (last !== width && Math.min(last!, width) < NARROW_VIEW)
    runtime.renderSnapshotCache = null
  if (
    runtime.renderSnapshotCache?.view === snapshot &&
    runtime.renderSnapshotCache.interaction === runtime.interaction &&
    runtime.renderSnapshotCache.interactionStyles === interactionStyles &&
    runtime.remeasured.size === 0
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
  const clear = hasHighlight(runtime.interaction)
    ? null
    : findClearItems(runtime, snapshot)
  const projected = projectInteraction(
    clear ? { ...runtime.interaction, ...clear } : runtime.interaction,
    snapshot
  )
  const interaction =
    clear && !hasHighlight(projected) ? fadeEverything(projected) : projected
  const patched = patchRenderSnapshot(runtime, snapshot, interaction)
  if (patched) return cacheRenderSnapshot(runtime, snapshot, patched)
  const styles = getEvaluatedStyles(runtime, snapshot)
  const cache = runtime.renderRecords
  const isSource = isSourceOnlyView(snapshot)
  cache.nodes.begin(snapshot.nodes.length, isSource)
  cache.edges.begin(snapshot.edges.length, isSource)
  // Only the pointer or a selection makes the style depend on the item itself.
  const shared = Object.values(interaction)
    .flat()
    .every((id) => id === null)
  const nodeStyles: SharedStyles<ResolvedNodeStyle> | undefined = shared
    ? new Map()
    : undefined
  const nodes = snapshot.nodes.map((node) =>
    createNodeRecord(runtime, node, interaction, styles, nodeStyles)
  )
  const ends = findEdgeEnds(snapshot)
  const routes = new Map(
    runtime.previewPositions === null &&
      runtime.animationPositions === null &&
      runtime.simulationPositions === null
      ? currentLayoutArtifacts(runtime).edgeRoutes?.map((route) => [
          route.key,
          route
        ])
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
    isSource ? NO_PROVENANCE : snapshot.provenance.edges,
    () => runtime.engine.store.snapshot().edges,
    (key) => runtime.engine.store.getEdge(key)
  )
  const boxes = createEdgeBoxes(runtime, snapshot, nodes)
  const edgeStyles: SharedStyles<ResolvedEdgeStyle> | undefined = shared
    ? new Map()
    : undefined
  const edges = snapshot.edges.map((edge, place) =>
    createEdgeRecord(
      runtime,
      boxes,
      edge,
      nodes[ends[place * 2]],
      nodes[ends[place * 2 + 1]],
      lookUp(edgeProvenance, edge.key),
      runtime.animationRoutes?.get(edge.key) ??
        lookUp(routes, edge.key)?.points,
      interaction,
      styles,
      snapshot.edges.length,
      edgeStyles
    )
  )

  // All points are then those of Core, which are frozen.
  if (
    isAtRest(runtime) &&
    !runtime.heldPlaces &&
    !runtime.edgeAnchors &&
    !runtime.animationRoutes &&
    !boxes &&
    routes.size === 0 &&
    edgeProvenance.size === 0
  )
    prepareOwnEdges(edges)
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
      const placed =
        layoutCenter === undefined ? label : { ...label, layoutCenter }
      return withOutward(runtime, placed)
    }),
    theme: runtime.theme,
    interaction,
    version: snapshot.sourceVersion,
    sourceVersion: snapshot.sourceVersion,
    ...(snapshot.view && { view: snapshot.view }),
    ...(runtime.blendedView === snapshot && { blend: true })
  })
  setEdgeEndPlaces(renderSnapshot.edges, renderSnapshot.nodes, ends)
  return cacheRenderSnapshot(runtime, snapshot, renderSnapshot)
}

/** Does not read the key for an empty map, which adds up for a million edges. */
const lookUp = <Value>(
  map: ReadonlyMap<string, Value>,
  key: string
): Value | undefined => (map.size > 0 ? map.get(key) : undefined)

const findEdgeEnds = ({ nodes, edges }: GraphViewSnapshot): Int32Array =>
  readLoadedEdgeEnds(nodes, edges) ??
  edgeEndPlaces(recordChanges(edges), recordChanges(nodes))

/** The styles of items with the same input in one snapshot. */
type SharedStyles<Style> = Map<unknown, Style>

/**
 * A large graph then needs a few styles instead of one for every item. The
 * input can change later, so do not keep them for another snapshot.
 */
function knownStyle<Style>(
  shared: SharedStyles<Style> | undefined,
  own: unknown,
  base: object | undefined
): Style | undefined {
  return !shared || (own && base) ? undefined : shared.get(own ?? base)
}

function shareStyle<Style>(
  shared: SharedStyles<Style> | undefined,
  own: unknown,
  base: object | undefined,
  style: Style
): Style {
  // Data with more different styles gains nothing.
  if (shared && !(own && base) && shared.size < 256)
    shared.set(own ?? base, style)
  return style
}

function newNodeStyle<NodeData, EdgeData>(
  { theme, interactionStyles }: EngineState<NodeData, EdgeData>,
  { id, attributes }: GraphNode<NodeData>,
  baseStyle: NodeStyleInput | undefined,
  interaction: InteractionRenderState,
  shared: SharedStyles<ResolvedNodeStyle> | undefined
): ResolvedNodeStyle {
  return shareStyle(
    shared,
    attributes[GRAPHORA_STYLE_ATTRIBUTE],
    baseStyle,
    resolveNodeStyle({
      id,
      theme,
      baseStyle,
      attributes,
      interaction,
      interactionStyles
    })
  )
}

function newEdgeStyle<NodeData, EdgeData>(
  { theme, interactionStyles }: EngineState<NodeData, EdgeData>,
  { id, attributes }: GraphEdge<EdgeData>,
  baseStyle: EdgeStyleInput | undefined,
  interaction: InteractionRenderState,
  edgeCount: number,
  shared: SharedStyles<ResolvedEdgeStyle> | undefined
): ResolvedEdgeStyle {
  return shareStyle(
    shared,
    attributes[GRAPHORA_STYLE_ATTRIBUTE],
    baseStyle,
    resolveEdgeStyle({
      id,
      theme,
      baseStyle,
      attributes,
      interaction,
      interactionStyles,
      edgeCount
    })
  )
}

/** Only labels that ask for it, so that others stay as they are. */
function withOutward<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  label: RenderLabel
): RenderLabel {
  if (label.style.placement !== 'outside' || label.ownerType !== 'node')
    return label
  return outsideLabel(
    label,
    runtime.arranged.get(label.ownerKey),
    runtime.viewport.width
  )
}

/**
 * The label with its direction from the layout. Next to the bars of a flow it
 * breaks into lines in a narrow view, so that the bands keep most of the width.
 */
export function outsideLabel(
  label: RenderLabel,
  place: Pick<LayoutNodePosition, 'outward' | 'nodeSize'> | undefined,
  viewWidth: number
): RenderLabel {
  const outward = place?.outward
  if (outward === undefined) return label
  const { style, text } = label
  if (
    !place!.nodeSize ||
    viewWidth >= NARROW_VIEW ||
    // Only names to the left or right take width from the bands.
    Math.abs(Math.cos(outward)) !== 1 ||
    style.maxWidth
  )
    return { ...label, outward }
  // At least the longest word, about half of the text, and never too wide.
  const longest = Math.max(
    text.length / 2,
    ...text.split(' ').map((word) => word.length)
  )
  const maxWidth = Math.min(viewWidth * 0.22, longest * style.fontSize * 0.65)
  return { ...label, outward, style: { ...style, maxWidth } }
}

function cacheRenderSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  snapshot: RenderSnapshot<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  // Routes can share a line, where a later edge would cover an active one.
  const scene = runtime.decoration?.apply(snapshot, view) ?? snapshot
  const raised =
    runtime.raiseActiveItems || currentLayoutArtifacts(runtime).edgeRoutes
      ? raiseActiveItems(scene, runtime.raiseActiveItems)
      : undefined
  const presentation = raised ?? (scene === snapshot ? undefined : scene)
  runtime.remeasured.clear()
  runtime.renderSnapshotCache = {
    view,
    viewport: runtime.viewport,
    interaction: runtime.interaction,
    interactionStyles: runtime.interactionStyles,
    layoutArtifacts: currentLayoutArtifacts(runtime),
    atRest: isAtRest(runtime),
    styles: getEvaluatedStyles(runtime, view),
    snapshot,
    ...(presentation && { presentation })
  }
  return snapshot
}

function createNodeRecord<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  node: GraphNode<NodeData>,
  interaction: InteractionRenderState,
  styles: EvaluatedStyles,
  shared?: SharedStyles<ResolvedNodeStyle>
): RenderNode<NodeData> {
  const { interactionStyles, theme } = runtime
  const cache = runtime.renderRecords
  const position =
    runtime.previewPositions?.get(node.key) ??
    runtime.simulationPositions?.get(node.key) ??
    runtime.animationPositions?.get(node.key) ??
    node.position ??
    runtime.heldPlaces?.get(node.key) ??
    origin
  const cached = cache.nodes.get(node)
  const baseStyle = styles.nodes.get(node.key)?.node
  const pinned = runtime.pins.has(node.key)
  const look = cache.lookOf(baseStyle, interaction, interactionStyles, theme, 0)
  const own = node.attributes[GRAPHORA_STYLE_ATTRIBUTE]
  const style =
    cached &&
    (cached.pinned ?? false) === pinned &&
    sameLook(cached.look, look) &&
    own === undefined
      ? cached.record.style
      : markPinned(
          knownStyle(shared, own, baseStyle) ??
            newNodeStyle(runtime, node, baseStyle, interaction, shared),
          pinned && theme.pin ? theme.pin : undefined
        )

  const measurement =
    runtime.arranged.get(node.key)?.nodeSize ??
    ownNodeSize(runtime, node, styles)
  if (
    cached &&
    cached.record.position === position &&
    cached.measurement === measurement &&
    cached.record.style === style
  ) {
    if (cached.look !== look)
      cache.nodes.set(node, cached.record, look, pinned, measurement)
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
    size: !measurement
      ? cache.sizeOf(style.radius)
      : isFittedSize(measurement)
        ? measurement
        : Object.freeze({
            width: measurement.width,
            height: measurement.height
          }),
    label: node.label,
    data: node.data,
    attributes: node.attributes,
    needsLayout: node.needsLayout,
    style
  })
  cache.nodes.set(node, renderNode, look, pinned, measurement)
  return renderNode
}

/** The marker of a pinned node comes after the node's own badges. */
function markPinned(
  style: ResolvedNodeStyle,
  marker: NodeBadge | undefined
): ResolvedNodeStyle {
  return marker
    ? Object.freeze({
        ...style,
        badges: Object.freeze([...(style.badges ?? []), marker])
      })
    : style
}

function createEdgeRecord<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  /** Null when no edge ends at a group. */
  boxes: EdgeBoxes | null,
  edge: GraphEdge<EdgeData>,
  anchorSource: RenderNode<NodeData> | undefined,
  anchorTarget: RenderNode<NodeData> | undefined,
  provenance: RenderEdge['provenance'],
  route: RenderEdge['route'],
  interaction: InteractionRenderState,
  styles: EvaluatedStyles,
  edgeCount: number,
  shared?: SharedStyles<ResolvedEdgeStyle>
): RenderEdge<EdgeData> {
  const { interactionStyles, theme } = runtime
  const cache = runtime.renderRecords
  const denseStep = denseEdgeStep(edgeCount)
  const cached = cache.edges.get(edge)
  const baseStyle = lookUp(styles.edges, edge.key)?.edge
  const look = cache.lookOf(
    baseStyle,
    interaction,
    interactionStyles,
    theme,
    denseStep
  )
  const own = edge.attributes[GRAPHORA_STYLE_ATTRIBUTE]
  const style =
    cached && sameLook(cached.look, look) && own === undefined
      ? cached.record.style
      : (knownStyle(shared, own, baseStyle) ??
        newEdgeStyle(runtime, edge, baseStyle, interaction, edgeCount, shared))

  const sourceCenter = anchorSource?.position ?? origin
  const targetCenter = anchorTarget?.position ?? origin
  const resolveAnchors =
    runtime.edgeAnchors !== null &&
    provenance === undefined &&
    anchorSource !== undefined &&
    anchorTarget !== undefined
  const anchors = resolveAnchors
    ? resolveEdgeAnchors(runtime.edgeAnchors, {
        edge,
        source: anchorSource,
        target: anchorTarget,
        ...(route && { route })
      })
    : undefined
  const cut = boxes?.cut(edge, {
    points: anchors?.waypoints
      ? [sourceCenter, ...anchors.waypoints, targetCenter]
      : (route ?? [sourceCenter, targetCenter]),
    source: anchors?.sourceAnchor,
    target: anchors?.targetAnchor
  })
  const sourcePoint = cut?.source ?? sourceCenter
  const targetPoint = cut?.target ?? targetCenter
  if (
    cached &&
    cut === undefined &&
    cached.record.sourcePoint === sourcePoint &&
    cached.record.targetPoint === targetPoint &&
    cached.record.provenance === provenance &&
    cached.record.style === style &&
    samePoint(cached.record.sourceAnchor, anchors?.sourceAnchor) &&
    samePoint(cached.record.targetAnchor, anchors?.targetAnchor) &&
    // Records with waypoints have a route of their own.
    anchors?.waypoints === undefined &&
    cached.record.route === route
  ) {
    if (cached.look !== look) cache.edges.set(edge, cached.record, look)
    return cached.record
  }
  const source = cut?.source ?? anchors?.sourceAnchor
  const target = cut?.target ?? anchors?.targetAnchor
  const plain = {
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
    style
  }
  const way = cut
    ? cut.points.length > 2
      ? cut.points
      : undefined
    : anchors?.waypoints
      ? Object.freeze([sourcePoint, ...anchors.waypoints, targetPoint])
      : route
  // Spreading makes every record larger, and most edges are plain.
  const record: RenderEdge<EdgeData> = Object.freeze(
    provenance || way || source || target
      ? {
          ...plain,
          ...(provenance && { provenance }),
          ...(way && { route: way }),
          ...(source && { sourceAnchor: source }),
          ...(target && { targetAnchor: target })
        }
      : plain
  )
  cache.edges.set(edge, record, look)
  return record
}

function samePoint(
  a: RenderEdge['sourceAnchor'],
  b: RenderEdge['sourceAnchor']
): boolean {
  return a === b || (a?.x === b?.x && a?.y === b?.y)
}

export interface RenderSnapshotCache<NodeData, EdgeData> {
  readonly view: GraphViewSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState | null
  readonly interaction: InteractionRenderState
  readonly interactionStyles: ResolvedInteractionStyleSet
  readonly layoutArtifacts: GraphLayoutArtifacts
  /** Whether the nodes were at their own positions, see isAtRest. */
  readonly atRest: boolean
  readonly styles: EvaluatedStyles
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  readonly presentation?: RenderSnapshot<NodeData, EdgeData>
}

function raiseActiveItems<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  withNodes: boolean
): RenderSnapshot<NodeData, EdgeData> | undefined {
  const { interaction } = snapshot
  const nodes = withNodes
    ? raiseSelected(
        snapshot.nodes,
        interaction.selectedNodeIds,
        interaction.draggingNodeId
      )
    : snapshot.nodes
  const edges = raiseSelected(
    snapshot.edges,
    interaction.highlightedEdgeIds.concat(
      interaction.selectedEdgeIds,
      interaction.focusedEdgeId ?? []
    ),
    interaction.hoveredEdgeId
  )
  return nodes === snapshot.nodes && edges === snapshot.edges
    ? undefined
    : freezeRenderSnapshot({ ...snapshot, nodes, edges })
}

function raiseSelected<Item extends RenderNode | RenderEdge>(
  items: readonly Item[],
  selectedIds: readonly GraphId[],
  topId: GraphId | null
): readonly Item[] {
  if (selectedIds.length === 0 && topId === null) return items
  const places = recordPlaces(recordChanges(items))
  const top = topId === null ? undefined : places.get(String(topId))
  const raised = new Set<number>()
  for (const id of selectedIds) {
    const place = places.get(String(id))
    if (place !== undefined && place !== top) raised.add(place)
  }
  const order = [...raised].sort((a, b) => a - b)
  if (top !== undefined) order.push(top)
  return raiseRecords(items, order)
}

/** Whether no preview, simulation or animation moves the nodes. */
function isAtRest(
  runtime: Pick<
    EngineState<unknown, unknown>,
    'previewPositions' | 'animationPositions' | 'simulationPositions'
  >
): boolean {
  return (
    runtime.previewPositions === null &&
    runtime.animationPositions === null &&
    runtime.simulationPositions === null
  )
}

/**
 * Updates the last snapshot when only a few items changed, as with hovering,
 * selecting or dragging. Returns null when everything needs a new look.
 */
function patchRenderSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  interaction: InteractionRenderState
): RenderSnapshot<NodeData, EdgeData> | null {
  const cached = runtime.renderSnapshotCache
  if (
    cached === null ||
    cached.interactionStyles !== runtime.interactionStyles ||
    cached.layoutArtifacts !== currentLayoutArtifacts(runtime) ||
    runtime.edgeAnchors !== null ||
    runtime.additionalLabels.length > 0 ||
    hasEdgeBoxes(view)
  )
    return null
  let previous = cached.snapshot
  const nodePlaces = new Set<number>()
  const edgePlaces = new Set<number>()
  if (cached.view !== view) {
    if (
      !cached.atRest ||
      !isAtRest(runtime) ||
      !isSourceOnlyView(cached.view) ||
      !isSourceOnlyView(view)
    )
      return null
    const collect = (
      items: Pick<GraphViewSnapshot<NodeData, EdgeData>, 'nodes' | 'edges'>
    ) =>
      collectReplaced(items.nodes, view.nodes, nodePlaces) &&
      collectReplaced(items.edges, view.edges, edgePlaces)
    const aligned = collect(cached.view)
    if (!aligned) {
      const kept = keepSnapshotRecords(runtime, cached, view, interaction)
      nodePlaces.clear()
      edgePlaces.clear()
      if (!kept || !collect(kept.items)) return null
      previous = { ...previous, ...kept.records }
    }
    const styles = getEvaluatedStyles(runtime, view)
    collectRestyled(
      'nodes',
      cached.styles,
      styles,
      view.nodes,
      aligned,
      nodePlaces
    )
    collectRestyled(
      'edges',
      cached.styles,
      styles,
      view.edges,
      aligned,
      edgePlaces
    )
  }

  const before = previous.interaction
  if (hasHighlight(before) !== hasHighlight(interaction)) return null
  const nodeChanges = recordChanges(previous.nodes)
  const edgeChanges = recordChanges(previous.edges)
  if (runtime.remeasured.size > 0) {
    const places = recordPlaces(nodeChanges)
    for (const key of runtime.remeasured) {
      const place = places.get(key)
      if (place !== undefined) nodePlaces.add(place)
    }
  }
  const strict = !isSourceOnlyView(view)
  if (
    !collectActive(
      nodeChanges,
      strict,
      nodePlaces,
      [before.hoveredNodeId, before.focusedNodeId, before.draggingNodeId],
      [
        interaction.hoveredNodeId,
        interaction.focusedNodeId,
        interaction.draggingNodeId
      ],
      [before.selectedNodeIds, interaction.selectedNodeIds],
      [before.highlightedNodeIds, interaction.highlightedNodeIds]
    ) ||
    !collectActive(
      edgeChanges,
      strict,
      edgePlaces,
      [before.hoveredEdgeId, before.focusedEdgeId],
      [interaction.hoveredEdgeId, interaction.focusedEdgeId],
      [before.selectedEdgeIds, interaction.selectedEdgeIds],
      [before.highlightedEdgeIds, interaction.highlightedEdgeIds]
    ) ||
    !areFewChanges(nodePlaces.size, view.nodes.length)
  )
    return null

  const styles = getEvaluatedStyles(runtime, view)
  const newNodes = new Map<number, RenderNode<NodeData>>()
  const moved: number[] = []
  for (const place of nodePlaces) {
    const old = previous.nodes[place]
    const record = keepEqual(
      nodeChanges.base[place],
      prepareNode(
        createNodeRecord(runtime, view.nodes[place], interaction, styles)
      )
    )
    if (record === old) continue
    newNodes.set(place, record)
    if (record.position !== old.position) moved.push(place)
  }
  const ends = edgeEndPlaces(edgeChanges, nodeChanges)
  addEdgesOf(moved, ends, view.nodes.length, edgePlaces)
  if (!areFewChanges(edgePlaces.size, view.edges.length)) return null
  const newEdges = new Map<number, RenderEdge<EdgeData>>()
  for (const place of edgePlaces) {
    const source = ends[place * 2],
      target = ends[place * 2 + 1]
    const old = previous.edges[place]
    const record = keepEqual(
      edgeChanges.base[place],
      prepareEdge(
        createEdgeRecord(
          runtime,
          null,
          view.edges[place],
          newNodes.get(source) ?? previous.nodes[source],
          newNodes.get(target) ?? previous.nodes[target],
          old.provenance,
          old.route,
          interaction,
          styles,
          view.edges.length
        )
      )
    )
    if (record !== old) newEdges.set(place, record)
  }

  const labelChanges = recordChanges(previous.labels)
  const newLabels = new Map<number, RenderLabel>()
  const { theme, interactionStyles } = runtime
  const updateLabel = (id: string, next: RenderLabel | undefined): boolean => {
    const place =
      previous.labels.length > 0
        ? recordPlaces(labelChanges).get(id)
        : undefined
    if (place === undefined || next === undefined)
      return place === undefined && next === undefined
    const old = previous.labels[place]
    const { layoutCenter } = old
    const label = keepEqual(
      labelChanges.base[place],
      prepareLabel(
        withOutward(
          runtime,
          layoutCenter === undefined ? next : { ...next, layoutCenter }
        )
      )
    )
    if (label !== old) newLabels.set(place, label)
    return true
  }
  for (const place of nodePlaces) {
    const node = newNodes.get(place) ?? previous.nodes[place]
    if (
      !updateLabel(
        `node:${node.key}:label`,
        createNodeLabel(node, theme, interaction, interactionStyles, styles)
      )
    )
      return null
  }
  for (const place of edgePlaces) {
    const edge = newEdges.get(place) ?? previous.edges[place]
    if (
      !updateLabel(
        `edge:${edge.key}:label`,
        createEdgeLabel(edge, theme, interaction, interactionStyles, styles)
      )
    )
      return null
  }

  return freezeRenderSnapshot<NodeData, EdgeData>({
    displayDetail: runtime.displayDecision,
    viewport: runtime.viewport,
    nodes: replaceRecords(previous.nodes, newNodes),
    edges: replaceRecords(previous.edges, newEdges),
    labels: replaceRecords(previous.labels, newLabels),
    theme,
    interaction,
    version: view.sourceVersion,
    sourceVersion: view.sourceVersion,
    ...(view.view && { view: view.view })
  })
}

/** Records for a large graph that lost or got a few items, see keepRecords. */
function keepSnapshotRecords<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  {
    snapshot,
    view: before,
    layoutArtifacts
  }: RenderSnapshotCache<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  interaction: InteractionRenderState
) {
  if (
    before.nodes.length + before.edges.length < MIN_KEPT_ITEMS ||
    denseEdgeStep(before.edges.length) !== denseEdgeStep(view.edges.length) ||
    layoutArtifacts.edgeRoutes !== null ||
    layoutArtifacts.labelPlacements !== null
  )
    return null
  const styles = getEvaluatedStyles(runtime, view)
  const { theme, interactionStyles } = runtime
  return largeGraphTools()?.keepRecords(snapshot, before, view, {
    node: (node) => createNodeRecord(runtime, node, interaction, styles),
    edge: (edge, source, target) =>
      createEdgeRecord(
        runtime,
        null,
        edge,
        source,
        target,
        undefined,
        undefined,
        interaction,
        styles,
        view.edges.length
      ),
    nodeLabel(node) {
      const label = createNodeLabel(
        node,
        theme,
        interaction,
        interactionStyles,
        styles
      )
      return label && withOutward(runtime, label)
    },
    edgeLabel: (edge) =>
      createEdgeLabel(edge, theme, interaction, interactionStyles, styles)
  })
}

/** Finds replaced items. Fails if items were added, removed or reordered. */
function collectReplaced<Item extends { readonly key: string }>(
  before: readonly Item[],
  after: readonly Item[],
  places: Set<number>
): boolean {
  if (before === after) return true
  if (before.length !== after.length) return false
  const known = changedPlaces(before, after)
  for (let at = 0; at < (known ?? after).length; at++) {
    const place = known?.[at] ?? at
    if (before[place] === after[place]) continue
    if (before[place].key !== after[place].key) return false
    places.add(place)
    if (!areFewChanges(places.size, after.length)) return false
  }
  return true
}

/** Finds items whose interaction state may differ between two states. */
function collectActive(
  changes: RecordChanges<RenderNode | RenderEdge>,
  strict: boolean,
  places: Set<number>,
  before: readonly (GraphId | null)[],
  after: readonly (GraphId | null)[],
  ...lists: readonly (readonly [readonly GraphId[], readonly GraphId[]])[]
): boolean {
  const ids = new Set<GraphId>()
  before.forEach((old, index) => {
    const next = after[index]
    if (old === next) return
    if (old !== null) ids.add(old)
    if (next !== null) ids.add(next)
  })
  for (const [old, next] of lists) {
    if (
      old.length === next.length &&
      old.every((id, index) => id === next[index])
    )
      continue
    const known = new Set(old)
    for (const id of next) if (!known.delete(id)) ids.add(id)
    for (const id of known) ids.add(id)
  }
  if (ids.size === 0) return true
  if (!areFewChanges(ids.size, changes.base.length)) return false
  const index = recordPlaces(changes)
  for (const id of ids) {
    const place = index.get(String(id))
    if (place !== undefined && changes.base[place].id === id) places.add(place)
    else if (place !== undefined || strict) return false
  }
  return true
}

function hasHighlight(interaction: InteractionRenderState): boolean {
  return (
    interaction.highlightedNodeIds.length > 0 ||
    interaction.highlightedEdgeIds.length > 0
  )
}

/** The base record when the new one says the same, so the change is undone. */
function keepEqual<Item extends object>(base: Item, next: Item): Item {
  return equalFields(base, next, ['style', 'size']) ? base : next
}

const STYLE_FIELDS = [
  'arrow',
  'startMarker',
  'endMarker',
  'strokeDash',
  'backgroundInsets'
]

function equalFields(a: object, b: object, nested: readonly string[]): boolean {
  if (a === b) return true
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => {
      const x = left[key],
        y = right[key]
      return (
        x === y ||
        (nested.includes(key) &&
          typeof x === 'object' &&
          typeof y === 'object' &&
          x !== null &&
          y !== null &&
          equalFields(x, y, STYLE_FIELDS))
      )
    })
  )
}

function projectInteraction<NodeData, EdgeData>(
  interaction: InteractionRenderState,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): InteractionRenderState {
  if (snapshot.view === undefined) {
    return interaction
  }
  if (
    snapshot.mergedEdges ||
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
    const label = createNodeLabel(
      node,
      theme,
      interaction,
      interactionStyles,
      styles
    )
    if (label) labels.push(label)
  }

  for (const edge of edges) {
    const label = createEdgeLabel(
      edge,
      theme,
      interaction,
      interactionStyles,
      styles
    )
    if (label) labels.push(label)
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

export function createNodeLabel<NodeData>(
  node: RenderNode<NodeData>,
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  styles: EvaluatedStyles
): RenderLabel | undefined {
  if (node.label === undefined || !node.style.visible) return undefined
  const style = resolveLabelStyle({
    ownerType: 'node',
    ownerId: node.id,
    theme,
    baseStyle: styles.nodes.get(node.key)?.label,
    attributes: node.attributes,
    interaction,
    interactionStyles
  })
  if (!style.visible) return undefined
  const { fitLabel: fit } = node.style
  return {
    id: `node:${node.key}:label`,
    ownerType: 'node',
    ownerId: node.id,
    ownerKey: node.key,
    text: node.label,
    position: node.position,
    ...(fit && typeof fit === 'object' && isFittedSize(node.size)
      ? { style: fittedLabelStyle(style, fit), scalesWithZoom: true }
      : {
          style: wrapped(style, node.label)
        })
  }
}

const wrappedStyles = new WeakMap<ResolvedLabelStyle, ResolvedLabelStyle>()

/** Lets a name of more than 48 characters continue below, unless its style or text says how. */
function wrapped(style: ResolvedLabelStyle, text: string): ResolvedLabelStyle {
  if (
    text.length <= 48 ||
    style.maxWidth ||
    style.maxLines ||
    (style.placement ?? 'below') !== 'below' ||
    text.includes('\n')
  )
    return style
  let result = wrappedStyles.get(style)
  if (!result) {
    result = { ...style, maxWidth: style.fontSize * 18, maxLines: 3 }
    wrappedStyles.set(style, Object.freeze(result))
  }
  return result
}

export function createEdgeLabel<EdgeData>(
  edge: RenderEdge<EdgeData>,
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  styles: EvaluatedStyles
): RenderLabel | undefined {
  if (edge.label === undefined || !edge.style.visible) return undefined
  const style = resolveLabelStyle({
    ownerType: 'edge',
    ownerId: edge.id,
    theme,
    baseStyle: styles.edges.get(edge.key)?.label,
    attributes: edge.attributes,
    interaction,
    interactionStyles
  })
  if (!style.visible) return undefined
  return {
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
  }
}
