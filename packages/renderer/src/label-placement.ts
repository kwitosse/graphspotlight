import { legacyLabelBorderWidth } from './label-box.js'
import { displayDetailAllowsLabel } from './display-detail.js'
import type { GraphId } from '@graphspotlight/core'
import type {
  EdgeLabelPathAnchor,
  RenderLabel,
  RenderSize,
  RenderSnapshot
} from './contract.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import {
  compareLabelWeights,
  createLabelWeights,
  nodeLabelSize,
  SmallNodeNames
} from './label-order.js'
import { nodeOutlineWidth, nodeScreenReach, nodeZoom } from './node-shapes.js'
import { isOutside, outsideLabelFrame } from './outside-labels.js'
import { resolveEdgeMarkerGeometries } from './edge-decorations.js'
import { interactionMembership } from './styles.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type WorldPoint
} from './viewport.js'

export interface LabelPlacementOptions {
  /** Rotate ordinary edge labels at the rendered path's arc-length midpoint. */
  readonly edgeOrientation?: 'horizontal' | 'along-path'
  /** Slide ordinary edge labels along their own routes and allow their label boxes to overlap. */
  readonly edgeLabelPlacement?: 'around-path' | 'on-path'
  /** Keep eligible along-path labels at the midpoint when they overlap each other. */
  readonly pathLabelOverlap?: 'allow'
  /**
   * Node label zoom threshold. Default 0.35 without a mode, 0.65 for explicit
   * automatic/placement modes. Ignored in all mode.
   */
  readonly minZoom?: number
  /**
   * Edge label threshold for automatic/placement policies. Ignored in all mode.
   * By default they show from 1 on. With up to 200 edges, they also show from
   * the limit of the node labels on if their edge is long enough. Edges that stand for several merged ones only
   * follow the node labels.
   */
  readonly edgeMinZoom?: number
  readonly showEdgeLabels?: boolean
  readonly collisionPadding?: number
  readonly placementGap?: number
  readonly maxPlacementChecks?: number
  readonly maxPlacementMs?: number
}
export interface LabelRectangle {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}
/** Bounded renderer-local obstacles, e.g. raised edge crossing arcs. */
export interface LabelPlacementContext {
  readonly obstacles?: readonly LabelRectangle[]
  readonly geometryTolerance?: number
  /** Repair hints only: each candidate still passes current collision checks. */
  readonly preferredCenters?: ReadonlyMap<GraphId, WorldPoint>
  /** Disable screen clipping only for a caller-owned world-space stage. */
  readonly clipToViewport?: boolean
}
/** Symmetric text bounds around a middle-baseline center, in CSS pixels. */
export type LabelBoundsMeasurer = (label: RenderLabel) => RenderSize
export interface RenderLabelPlacement {
  readonly id: GraphId
  readonly ownerType: 'node' | 'edge'
  readonly ownerId: GraphId
  readonly priority: number
  readonly status: 'placed' | 'hidden' | 'zoom' | 'conflict' | 'budget'
  readonly screenCenter: ScreenPoint | null
  readonly worldCenter: WorldPoint | null
  readonly bounds: LabelRectangle | null
  /**
   * Set by the renderer when a blocked artifact `layoutCenter` was replaced by
   * one of the owner's own candidates at the current camera.
   */
  readonly fallback?: 'owner'
  /** Angle in radians of a name with the placement `'outside'`. */
  readonly rotation?: number
}
export interface LabelPlacementReport {
  readonly placements: readonly RenderLabelPlacement[]
  readonly checks: number
  readonly exhausted: 'checks' | 'time' | null
}

/**
 * The zoom from which on a label shows without interaction. The label of a
 * merged edge says how many edges it stands for, which matters most in an
 * overview, so by default it follows the names of the nodes.
 */
export function labelMinZoom(
  label: RenderLabel,
  owner:
    | RenderSnapshot['nodes'][number]
    | RenderSnapshot['edges'][number]
    | undefined,
  nodeMinZoom: number,
  edgeMinZoom: number | undefined,
  edgeCount: number
): number {
  if (label.ownerType === 'node') return nodeMinZoom
  if (edgeMinZoom !== undefined) return edgeMinZoom
  if (isMergedEdge(owner)) return Math.min(1, nodeMinZoom)
  return edgeCount > MAX_EDGES_IN_OVERVIEW
    ? 1
    : Math.min(1, Math.max(EDGE_LABEL_MIN_ZOOM, nodeMinZoom))
}

export function isMergedEdge(
  owner:
    | RenderSnapshot['nodes'][number]
    | RenderSnapshot['edges'][number]
    | undefined
): boolean {
  return (
    owner !== undefined &&
    'provenance' in owner &&
    owner.provenance!.sourceEdges.length > 1
  )
}

/** Below this zoom, ordinary edge labels hide even if they have room. */
const EDGE_LABEL_MIN_ZOOM = 0.35
/**
 * With more edges than this, their labels only show from zoom 1 on. In such a
 * crowd they would say little, and looking for room takes time in every frame.
 */
const MAX_EDGES_IN_OVERVIEW = 200
/** CSS pixels of an edge that stay visible on both sides of its label. */
const EDGE_LABEL_REST = 6

/**
 * Whether an edge is long enough on screen for its label. That way a small graph
 * shows its labels when it is zoomed out to fit, and a crowded one does not.
 */
export function edgeHasLabelRoom(
  geometry: EdgePathGeometry,
  size: RenderSize
): boolean {
  if (geometry.kind === 'loop') return true
  const path = samplePath(geometry)
  let length = 0
  for (let i = 1; i < path.length; i++)
    length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
  const { x, y } = path[path.length - 1]
  const dx = Math.abs(x - path[0].x),
    dy = Math.abs(y - path[0].y)
  const straight = Math.hypot(dx, dy) || 1
  return (
    length >=
    (dx * size.width + dy * size.height) / straight + 2 * EDGE_LABEL_REST
  )
}

/** Place measured labels around the current rendered bodies and paths. */
export function placeRenderLabels<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  measure: LabelBoundsMeasurer,
  options: LabelPlacementOptions = {},
  context: LabelPlacementContext = {}
): LabelPlacementReport {
  return placeLabelsWithGeometry(
    snapshot,
    resolveEdgeGeometries(snapshot),
    measure,
    options,
    context
  )
}

export function placeLabelsWithGeometry<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  geometries: ReadonlyMap<string, EdgePathGeometry>,
  measure: LabelBoundsMeasurer,
  options: LabelPlacementOptions = {},
  context: LabelPlacementContext = {},
  centeredBorderWidth = legacyLabelBorderWidth
): LabelPlacementReport {
  const maxChecks = options.maxPlacementChecks ?? 20000
  const routeLabels = options.edgeLabelPlacement === 'on-path'
  const maxMs = options.maxPlacementMs ?? 12
  const gap = options.placementGap ?? 4
  const padding = options.collisionPadding ?? 3
  const tolerance = context.geometryTolerance ?? 0
  const obstacles = context.obstacles ?? []
  if (
    !Number.isFinite(tolerance) ||
    tolerance < 0 ||
    tolerance > 32 ||
    obstacles.length > 10000 ||
    obstacles.some(
      (box) =>
        ![box.left, box.right, box.top, box.bottom].every(Number.isFinite) ||
        box.left > box.right ||
        box.top > box.bottom
    )
  )
    throw new RangeError('Invalid bounded label placement context.')
  if (!Number.isSafeInteger(maxChecks) || maxChecks < 1)
    throw new RangeError('maxPlacementChecks must be a positive safe integer.')
  for (const value of [
    maxMs,
    gap,
    padding,
    options.minZoom ?? 0.65,
    options.edgeMinZoom ?? 1
  ])
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError(
        'Label placement values must be finite and nonnegative.'
      )
  const started = performance.now()
  let checks = 0
  let exhausted: LabelPlacementReport['exhausted'] = null
  const checkBudget = () => {
    if (exhausted) return false
    if (checks >= maxChecks) exhausted = 'checks'
    else if (performance.now() - started >= maxMs) exhausted = 'time'
    return exhausted === null
  }
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  const nodeBoxes = new Map(
    snapshot.nodes
      .filter((node) => node.style.visible && node.style.opacity > 0)
      .map((node) => {
        const point = worldToScreen(snapshot.viewport, node.position)
        const reach = nodeScreenReach(node, snapshot.viewport.zoom)
        return [
          node.key,
          {
            left: point.x - reach.x,
            right: point.x + reach.x,
            top: point.y - reach.y,
            bottom: point.y + reach.y
          }
        ] as const
      })
  )
  const paths = snapshot.edges
    .filter(
      (edge) =>
        edge.style.visible &&
        edge.style.opacity > 0 &&
        edge.style.strokeWidth > 0
    )
    .map((edge) => ({
      key: edge.key,
      geometry: geometries.get(edge.key)!,
      padding:
        edge.style.strokeWidth * 5 +
        tolerance +
        flatteningError(geometries.get(edge.key)!)
    }))
  const markerBoxes = snapshot.edges.flatMap((edge) =>
    resolveEdgeMarkerGeometries(
      edge,
      geometries.get(edge.key)!,
      snapshot.displayDetail?.arrows ?? true
    ).map((marker) => ({
      left: marker.bounds.minX,
      right: marker.bounds.maxX,
      top: marker.bounds.minY,
      bottom: marker.bounds.maxY
    }))
  )
  const samples = new Map<EdgePathGeometry, readonly ScreenPoint[]>()
  const sampled = (geometry: EdgePathGeometry) => {
    let points = samples.get(geometry)
    if (!points) {
      points = samplePath(geometry)
      samples.set(geometry, points)
    }
    return points
  }
  let nearby: LabelObstacles | undefined
  const obstaclesNear = (): LabelObstacles => {
    if (nearby) return nearby
    const boxes = [...nodeBoxes.values(), ...markerBoxes, ...obstacles]
    nearby = new LabelObstacles(
      context.clipToViewport === false
        ? extentOf(
            boxes,
            paths.map((path) => sampled(path.geometry))
          )
        : {
            left: 0,
            top: 0,
            right: snapshot.viewport.width,
            bottom: snapshot.viewport.height
          },
      context.clipToViewport !== false
    )
    for (const box of boxes) nearby.addBox({ box })
    for (const path of paths) {
      // Preparing many curves counts against the time limit, too.
      if (!checkBudget()) break
      nearby.addPath(path, sampled(path.geometry))
    }
    return nearby
  }
  const priorityOf = createLabelPriority(snapshot.interaction)
  const overlappingPathLabels =
    options.pathLabelOverlap === 'allow' && options.showEdgeLabels !== false
      ? new Set(
          snapshot.labels
            .filter(
              (label) =>
                usesEdgeLabelFrame(label, options) &&
                label.style.rotation !== 'along-edge' &&
                label.style.pathLabelOverlap === undefined &&
                label.style.visible &&
                label.text &&
                displayDetailAllowsLabel(snapshot, label) &&
                (snapshot.viewport.zoom >=
                  (options.edgeMinZoom ?? EDGE_LABEL_MIN_ZOOM) ||
                  priorityOf(label) > 0)
            )
            .map((label) => label.ownerKey)
        )
      : undefined
  const placements: RenderLabelPlacement[] = []
  const weigh = createLabelWeights(snapshot.nodes, snapshot.edges)
  const ordered = snapshot.labels
    .map((label, index) => ({
      label,
      index,
      weight: weigh(label),
      priority: priorityOf(label)
    }))
    .sort((a, b) => {
      const byOwner =
        a.label.ownerType === b.label.ownerType
          ? 0
          : a.label.ownerType === 'node'
            ? -1
            : 1
      return (
        (routeLabels ? byOwner : 0) ||
        b.priority - a.priority ||
        compareLabelWeights(a.weight, b.weight) ||
        a.index - b.index
      )
    })
  const { zoom } = snapshot.viewport
  const names =
    options.minZoom === undefined && zoom < 0.65
      ? new SmallNodeNames(snapshot.viewport)
      : undefined
  for (const { label, priority } of ordered) {
    const owner =
      label.ownerType === 'node'
        ? nodes.get(label.ownerKey)
        : edges.get(label.ownerKey)
    const record = (
      status: RenderLabelPlacement['status'],
      center: ScreenPoint | null = null,
      bounds: LabelRectangle | null = null,
      rotation?: number
    ) =>
      placements.push(
        Object.freeze({
          id: label.id,
          ownerType: label.ownerType,
          ownerId: label.ownerId,
          priority,
          status,
          screenCenter: center === null ? null : Object.freeze({ ...center }),
          worldCenter:
            center === null
              ? null
              : Object.freeze(screenToWorld(snapshot.viewport, center)),
          bounds: bounds === null ? null : Object.freeze(bounds),
          ...(rotation === undefined ? {} : { rotation })
        })
      )
    if (
      !displayDetailAllowsLabel(snapshot, label) ||
      !label.style.visible ||
      !label.text ||
      !owner?.style.visible ||
      owner.style.opacity <= 0 ||
      (label.ownerType === 'edge' && options.showEdgeLabels === false)
    ) {
      record('hidden')
      continue
    }
    const node =
      label.ownerType === 'node' ? nodes.get(label.ownerKey) : undefined
    const nodeSize =
      names && node ? nodeLabelSize(node) * nodeZoom(node, zoom) : Infinity
    if (
      priority === 0 &&
      (names && node
        ? !isOutside(label) && !names.allows(nodeSize)
        : zoom <
          labelMinZoom(
            label,
            owner,
            options.minZoom ?? 0.65,
            options.edgeMinZoom,
            snapshot.edges.length
          ))
    ) {
      record('zoom')
      continue
    }
    if (!checkBudget()) {
      record('budget')
      continue
    }
    const measured = measure(label)
    if (
      ![measured.width, measured.height].every(
        (value) => Number.isFinite(value) && value >= 0
      )
    )
      throw new RangeError(
        'Measured label bounds must be finite and nonnegative.'
      )
    const allowCheck = () => {
      if (!checkBudget()) return false
      checks++
      return true
    }
    if (
      priority === 0 &&
      label.ownerType === 'edge' &&
      options.edgeMinZoom === undefined &&
      zoom < 1 &&
      !isMergedEdge(owner) &&
      !edgeHasLabelRoom(geometries.get(label.ownerKey)!, measured)
    ) {
      record('zoom')
      continue
    }
    const frame = edgeLabelFrame(label, options, geometries, allowCheck)
    const allowPathOverlap =
      frame !== undefined &&
      label.style.rotation !== 'along-edge' &&
      label.style.pathLabelOverlap === undefined &&
      overlappingPathLabels?.has(label.ownerKey)
    const allowLegacyOverlap =
      frame !== undefined &&
      label.style.rotation === 'along-edge' &&
      label.style.pathLabelOverlap === 'allow'
    const border = centeredBorderWidth(label.style) ?? 0
    const size = rotatedLabelSize(
      { width: measured.width + border, height: measured.height + border },
      frame?.angle ?? 0
    )
    const edgeGap = () =>
      gap +
      padding +
      edges.get(label.ownerKey)!.style.strokeWidth * 5 +
      tolerance
    const anchored =
      !frame &&
      !label.layoutCenter &&
      label.ownerType === 'edge' &&
      label.pathAnchor !== undefined
    const routeEdge = routeLabels && label.ownerType === 'edge'
    const followRoute =
      routeEdge &&
      label.layoutCenter === undefined &&
      label.screenOffset === undefined &&
      label.pathAnchor === undefined
    const generated = followRoute
      ? routeLabelCandidates(
          sampled(geometries.get(label.ownerKey)!),
          allowCheck,
          frame?.point
        )
      : frame
        ? [frame.point]
        : label.layoutCenter
          ? [worldToScreen(snapshot.viewport, label.layoutCenter)]
          : label.ownerType === 'node'
            ? nodeCandidates(
                nodeBoxes.get(label.ownerKey)!,
                size,
                gap + padding
              )
            : anchored
              ? pathAnchorCandidates(
                  sampled(geometries.get(label.ownerKey)!),
                  size,
                  edgeGap(),
                  label.pathAnchor!,
                  allowCheck,
                  loopCenter(geometries.get(label.ownerKey)!)
                )
              : edgeCandidates(
                  sampled(geometries.get(label.ownerKey)!),
                  size,
                  edgeGap(),
                  allowCheck
                )
    // A name outside comes first, and the places around its node after that.
    let outside: { point: ScreenPoint; angle: number } | undefined
    if (node && isOutside(label)) {
      const { border, offset, angle } = outsideLabelFrame(
        label.outward!,
        node,
        size,
        gap + padding,
        nodeOutlineWidth(node, zoom)
      )
      const { x, y } = worldToScreen(snapshot.viewport, node.position)
      const scale = nodeZoom(node, zoom)
      outside = {
        point: {
          x: x + border.x * scale + offset.x,
          y: y + border.y * scale + offset.y
        },
        angle
      }
    }
    const preferred = context.preferredCenters?.get(label.id)
    if (preferred && ![preferred.x, preferred.y].every(Number.isFinite))
      throw new RangeError('Preferred label centers must be finite.')
    // Path anchors follow current geometry; stale repair hints could sit at the
    // opposite end after reversal or rerouting, so they are not consulted.
    const onPath = anchored
      ? new Set(
          pathAnchorOnPathCandidates(
            sampled(geometries.get(label.ownerKey)!),
            size,
            label.pathAnchor!,
            allowCheck
          )
        )
      : null
    const candidates = outside
      ? [outside.point, ...generated]
      : preferred && !followRoute && !frame && !label.layoutCenter && !anchored
        ? [worldToScreen(snapshot.viewport, preferred), ...generated]
        : onPath
          ? [...generated, ...onPath]
          : generated
    let placed = false
    for (const center of candidates) {
      if (!checkBudget()) break
      const rotation = center === outside?.point ? outside.angle : undefined
      const bounds = labelCollisionBox(
        center,
        measured,
        rotation ?? frame?.angle ?? 0,
        padding + border / 2
      )
      if (
        context.clipToViewport !== false &&
        (bounds.left < 0 ||
          bounds.top < 0 ||
          bounds.right > snapshot.viewport.width ||
          bounds.bottom > snapshot.viewport.height)
      )
        continue
      const near = obstaclesNear()
      const inside =
        label.ownerType === 'node' && label.style.placement === 'inside'
      const avoidsPaths = !followRoute && !inside && !onPath?.has(center)
      const blocked =
        exhausted !== null ||
        near.some(bounds, (item) => {
          if ('box' in item) {
            if (inside && item.box === nodeBoxes.get(label.ownerKey))
              return false
            if (item.label === undefined) {
              // Nodes, markers and supplied obstacles block every label.
            } else if (routeEdge) {
              if (
                item.label !== 'node' &&
                label.style.pathLabelOverlap !== 'avoid'
              )
                return false
            } else if (
              allowLegacyOverlap ||
              (allowPathOverlap && item.label === 'path')
            )
              return false
            return !allowCheck() || labelBoxesOverlap(bounds, item.box)
          }
          const { path, points, from, to } = item
          if (
            !avoidsPaths ||
            (frame && path.geometry === geometries.get(label.ownerKey)) ||
            (allowPathOverlap && overlappingPathLabels?.has(path.key))
          )
            return false
          return pathIntersects(
            points,
            from,
            to,
            bounds,
            path.padding,
            allowCheck
          )
        })
      if (!blocked) {
        record('placed', center, bounds, rotation)
        if (priority === 0 && rotation === undefined) names?.add(nodeSize)
        near.addBox({
          box: bounds,
          label:
            label.ownerType === 'node'
              ? 'node'
              : allowPathOverlap
                ? 'path'
                : 'edge'
        })
        placed = true
        break
      }
    }
    if (!placed) record(exhausted ? 'budget' : 'conflict')
  }
  return Object.freeze({
    placements: Object.freeze(placements),
    checks,
    exhausted
  })
}

/** Index interaction membership once before walking or sorting labels. */
export function createLabelPriority(
  interaction: RenderSnapshot['interaction']
) {
  let membership: ReturnType<typeof interactionMembership>
  return (label: RenderLabel): number => {
    const { ownerId, ownerType } = label
    const isNode = ownerType === 'node'
    if (isNode && interaction.draggingNodeId === ownerId) return 5
    membership ??= interactionMembership(interaction) ?? {
      selectedNodeIds: new Set(interaction.selectedNodeIds),
      selectedEdgeIds: new Set(interaction.selectedEdgeIds),
      highlightedNodeIds: new Set(interaction.highlightedNodeIds),
      highlightedEdgeIds: new Set(interaction.highlightedEdgeIds)
    }
    if (
      (isNode ? membership.selectedNodeIds : membership.selectedEdgeIds).has(
        ownerId
      )
    )
      return 4
    if (
      (isNode ? interaction.focusedNodeId : interaction.focusedEdgeId) ===
      ownerId
    )
      return 3
    if (
      (isNode ? interaction.hoveredNodeId : interaction.hoveredEdgeId) ===
      ownerId
    )
      return 2
    if (
      (isNode
        ? membership.highlightedNodeIds
        : membership.highlightedEdgeIds
      ).has(ownerId)
    )
      return 1
    return 0
  }
}
function rectangle(
  center: ScreenPoint,
  size: RenderSize,
  padding = 0
): LabelRectangle {
  return {
    left: center.x - size.width / 2 - padding,
    right: center.x + size.width / 2 + padding,
    top: center.y - size.height / 2 - padding,
    bottom: center.y + size.height / 2 + padding
  }
}
function nodeCandidates(
  box: LabelRectangle,
  size: RenderSize,
  gap: number
): readonly ScreenPoint[] {
  const x = (box.left + box.right) / 2,
    y = (box.top + box.bottom) / 2
  const left = box.left - size.width / 2 - gap,
    right = box.right + size.width / 2 + gap
  const top = box.top - size.height / 2 - gap,
    bottom = box.bottom + size.height / 2 + gap
  return [
    { x, y: bottom },
    { x, y: top },
    { x: right, y },
    { x: left, y },
    { x: right, y: top },
    { x: left, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom }
  ]
}
function edgeCandidates(
  points: readonly ScreenPoint[],
  size: RenderSize,
  gap: number,
  allowCheck: () => boolean
): readonly ScreenPoint[] {
  const cumulative = pathLengths(points, allowCheck)
  if (cumulative === null) return []
  const candidates: ScreenPoint[] = []
  for (const fraction of [0.5, 0.25, 0.75]) {
    const target = cumulative[cumulative.length - 1] * fraction
    let low = 1,
      high = cumulative.length - 1
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (cumulative[middle] < target) low = middle + 1
      else high = middle
    }
    const index = low - 1,
      covered = cumulative[index]
    const a = points[index],
      b = points[index + 1]
    const dx = b.x - a.x,
      dy = b.y - a.y,
      length = Math.hypot(dx, dy)
    const t =
      length > 0 ? Math.max(0, Math.min(1, (target - covered) / length)) : 0.5
    const x = a.x + dx * t,
      y = a.y + dy * t
    const nx = length > 0 ? -dy / length : 0,
      ny = length > 0 ? dx / length : -1
    const offset =
      (Math.abs(nx) * size.width) / 2 + (Math.abs(ny) * size.height) / 2 + gap
    candidates.push(
      { x: x + nx * offset, y: y + ny * offset },
      { x: x - nx * offset, y: y - ny * offset }
    )
  }
  return candidates
}

export function pathLengths(points: readonly ScreenPoint[]): number[]
export function pathLengths(
  points: readonly ScreenPoint[],
  allowCheck: () => boolean
): number[] | null
export function pathLengths(
  points: readonly ScreenPoint[],
  allowCheck?: () => boolean
): number[] | null {
  const cumulative = [0]
  for (let index = 1; index < points.length; index++) {
    if (allowCheck && !allowCheck()) return null
    const from = points[index - 1],
      to = points[index]
    cumulative.push(
      cumulative[index - 1] + Math.hypot(to.x - from.x, to.y - from.y)
    )
  }
  return cumulative
}

function routeLabelCandidates(
  points: readonly ScreenPoint[],
  allowCheck: () => boolean,
  exactMidpoint?: ScreenPoint
): readonly ScreenPoint[] {
  const candidates: ScreenPoint[] = exactMidpoint ? [exactMidpoint] : []
  const cumulative = pathLengths(points, allowCheck)
  if (cumulative === null) return candidates
  const total = cumulative[cumulative.length - 1]
  if (total <= 0) return candidates
  // A rotation frame supplies the exact midpoint. Then use the same search
  // as the unrotated case, leaving the ends to nodes and markers.
  const offsets = [8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]
  for (const step of offsets) {
    if (step === 8 && exactMidpoint) continue
    if (!allowCheck()) break
    const { x, y } = pathFrame(points, cumulative, (total * step) / 16)
    candidates.push({ x, y })
  }
  return candidates
}
const DEFAULT_PATH_ANCHOR_DISTANCE = 8
const PATH_ANCHOR_STEP = 12
const PATH_ANCHOR_SLIDES = 4
/** End-anchored centers stay within this share of the path from their end. */
const PATH_ANCHOR_END_LIMIT = 0.4

/** Reject malformed path anchors with a renderer RangeError. */
export function validatePathAnchor(anchor: EdgeLabelPathAnchor): void {
  if (
    (anchor.position !== 'source' &&
      anchor.position !== 'center' &&
      anchor.position !== 'target') ||
    (anchor.side !== undefined &&
      anchor.side !== 'left' &&
      anchor.side !== 'right' &&
      anchor.side !== 'auto') ||
    (anchor.distance !== undefined &&
      (!Number.isFinite(anchor.distance) ||
        anchor.distance < 0 ||
        anchor.distance > 100000))
  )
    throw new RangeError(
      'Edge label path anchors need source/center/target, left/right/auto and a finite nonnegative distance.'
    )
}

/**
 * Ordered candidate centers for a path-anchored edge label, measured on the
 * sampled rendered path in screen CSS pixels.
 *
 * - `source`/`target`: the label block's near edge sits `distance` pixels from
 *   that visible end. The center never passes 40% of the path from its own end,
 *   so source and target labels stay on their own halves on short paths,
 *   reversed and self-loop edges. Collision fallbacks slide toward the middle
 *   (up to 45%), then back toward the own end; see also
 *   {@link pathAnchorOnPathCandidates}. Beyond that the placer reports
 *   `conflict`.
 * - `center`: the path midpoint, then alternating slides within the middle.
 * - `side`: `left`/`right` relative to the source-to-target direction; `auto`
 *   tries left first, then right; self-loops try the outer side first.
 */
export function pathAnchorCandidates(
  points: readonly ScreenPoint[],
  size: RenderSize,
  gap: number,
  anchor: EdgeLabelPathAnchor,
  allowCheck: () => boolean = () => true,
  /** `auto` tries the side away from this point first, e.g. a loop center. */
  inside?: ScreenPoint
): readonly ScreenPoint[] {
  const measured = pathAnchorOffsets(points, size, anchor, allowCheck)
  if (measured === null) return []
  const { cumulative, offsets } = measured
  const side = anchor.side ?? 'auto'
  const candidates: ScreenPoint[] = []
  for (const offset of offsets) {
    if (!allowCheck()) break
    const frame = pathFrame(points, cumulative, offset)
    // Screen y grows downward: left of travel (tx, ty) is (ty, -tx).
    const leftX = frame.ty,
      leftY = -frame.tx
    const distance =
      (Math.abs(leftX) * size.width) / 2 +
      (Math.abs(leftY) * size.height) / 2 +
      gap
    const left = {
      x: frame.x + leftX * distance,
      y: frame.y + leftY * distance
    }
    const right = {
      x: frame.x - leftX * distance,
      y: frame.y - leftY * distance
    }
    if (side === 'right') candidates.push(right)
    else if (side === 'left') candidates.push(left)
    else if (
      inside !== undefined &&
      Math.hypot(right.x - inside.x, right.y - inside.y) >
        Math.hypot(left.x - inside.x, left.y - inside.y)
    )
      candidates.push(right, left)
    else candidates.push(left, right)
  }
  return candidates
}

/**
 * Last-resort centers for a path-anchored label: directly on its own path at
 * the same own-half positions as {@link pathAnchorCandidates}. The placer lets
 * these cross edge strokes (the label then sits on its own line, e.g. inside a
 * tight parallel bundle or on a small self-loop) but still rejects overlaps
 * with nodes, markers, obstacles and other labels.
 */
export function pathAnchorOnPathCandidates(
  points: readonly ScreenPoint[],
  size: RenderSize,
  anchor: EdgeLabelPathAnchor,
  allowCheck: () => boolean = () => true
): readonly ScreenPoint[] {
  const measured = pathAnchorOffsets(points, size, anchor, allowCheck)
  if (measured === null) return []
  const candidates: ScreenPoint[] = []
  for (const offset of measured.offsets) {
    if (!allowCheck()) break
    const frame = pathFrame(points, measured.cumulative, offset)
    candidates.push({ x: frame.x, y: frame.y })
  }
  return candidates
}

function pathAnchorOffsets(
  points: readonly ScreenPoint[],
  size: RenderSize,
  anchor: EdgeLabelPathAnchor,
  allowCheck: () => boolean
): { cumulative: readonly number[]; offsets: readonly number[] } | null {
  validatePathAnchor(anchor)
  const cumulative = pathLengths(points, allowCheck)
  if (cumulative === null) return null
  const total = cumulative[cumulative.length - 1]
  const along = (frame: PathFrame) =>
    (Math.abs(frame.tx) * size.width) / 2 +
    (Math.abs(frame.ty) * size.height) / 2
  const offsets: number[] = []
  if (anchor.position === 'center') {
    const limit = total * 0.1
    offsets.push(total / 2)
    // No division here: a minifier can call the constant `of`, and Vite 5 then
    // reads `of / 2` as the start of a regular expression and stops the build.
    for (let k = 1; k * 2 <= PATH_ANCHOR_SLIDES; k++) {
      const delta = k * PATH_ANCHOR_STEP
      if (delta > limit) break
      offsets.push(total / 2 - delta, total / 2 + delta)
    }
  } else {
    const fromSource = anchor.position === 'source'
    const end = pathFrame(points, cumulative, fromSource ? 0 : total)
    const distance = anchor.distance ?? DEFAULT_PATH_ANCHOR_DISTANCE
    const preferred = Math.min(
      distance + along(end),
      total * PATH_ANCHOR_END_LIMIT
    )
    const fallbackLimit = total * 0.45
    const own = [preferred]
    for (let k = 1; k <= PATH_ANCHOR_SLIDES; k++) {
      const value = preferred + k * PATH_ANCHOR_STEP
      if (value > fallbackLimit) break
      own.push(value)
    }
    // Then back toward the own end, e.g. when the preferred spot was clamped
    // on a short path or a small self-loop.
    for (let k = 1; k <= PATH_ANCHOR_SLIDES; k++) {
      const value = preferred - k * PATH_ANCHOR_STEP
      if (value < PATH_ANCHOR_STEP / 2) break
      own.push(value)
    }
    for (const value of own) offsets.push(fromSource ? value : total - value)
  }
  return { cumulative, offsets }
}

export function loopCenter(
  geometry: EdgePathGeometry
): ScreenPoint | undefined {
  return geometry.kind === 'loop' ? geometry.center : undefined
}
interface PathFrame {
  /** Fraction of the sampled parameter interval, including within-segment interpolation. */
  readonly parameter: number
  readonly x: number
  readonly y: number
  /** Unit tangent in source-to-target direction; (1, 0) for degenerate paths. */
  readonly tx: number
  readonly ty: number
}
export function pathFrame(
  points: readonly ScreenPoint[],
  cumulative: readonly number[],
  target: number
): PathFrame {
  if (points.length < 2) {
    const point = points[0] ?? { x: 0, y: 0 }
    return { x: point.x, y: point.y, tx: 1, ty: 0, parameter: 0 }
  }
  let low = 1,
    high = cumulative.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (cumulative[middle] < target) low = middle + 1
    else high = middle
  }
  // Repeated points share one location; borrow the nearest real tangent.
  const zero = (index: number) => cumulative[index + 1] === cumulative[index]
  let next = low - 1
  while (next < cumulative.length - 2 && zero(next)) next++
  if (zero(next)) {
    next = low - 1
    while (next > 0 && zero(next)) next--
  }
  const a = points[next],
    b = points[next + 1]
  const dx = b.x - a.x,
    dy = b.y - a.y,
    length = Math.hypot(dx, dy)
  if (length === 0) return { x: a.x, y: a.y, tx: 1, ty: 0, parameter: 0 }
  const t = Math.max(0, Math.min(1, (target - cumulative[next]) / length))
  return {
    x: a.x + dx * t,
    y: a.y + dy * t,
    parameter: (next + t) / (points.length - 1),
    tx: dx / length,
    ty: dy / length
  }
}
export function rotatedLabelSize(size: RenderSize, angle: number): RenderSize {
  if (!angle) return size
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle))
  return {
    width: c * size.width + s * size.height,
    height: s * size.width + c * size.height
  }
}

function usesEdgeLabelFrame(
  label: RenderLabel,
  options: LabelPlacementOptions
) {
  if (label.ownerType !== 'edge') return false
  if (label.style.rotation !== undefined)
    return label.style.rotation === 'along-edge'
  return (
    options.edgeOrientation === 'along-path' &&
    !label.pathAnchor &&
    !label.screenOffset &&
    !label.layoutCenter
  )
}

export function edgeLabelFrame(
  label: RenderLabel,
  options: LabelPlacementOptions,
  geometries: ReadonlyMap<string, EdgePathGeometry>,
  allowCheck?: () => boolean
) {
  if (!usesEdgeLabelFrame(label, options)) return undefined
  const geometry = geometries.get(label.ownerKey)
  if (!geometry) return undefined
  const legacy = label.style.rotation === 'along-edge'
  if (legacy && geometry.kind === 'loop') {
    const sweep = loopSweep(geometry)
    const theta = geometry.startAngle + sweep / 2
    return {
      point: {
        x: geometry.center.x + geometry.radius * Math.cos(theta),
        y: geometry.center.y + geometry.radius * Math.sin(theta)
      },
      angle:
        geometry.radius > 0 && sweep !== 0
          ? midpointUprightAngle(-Math.sin(theta), Math.cos(theta))
          : 0
    }
  }
  if (legacy && geometry.kind === 'line') {
    const { source, target } = geometry
    return {
      point: { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 },
      angle: midpointUprightAngle(target.x - source.x, target.y - source.y)
    }
  }
  const points =
    legacy && geometry.kind === 'quadratic'
      ? sampleCurvedPath(geometry, 64)
      : samplePath(geometry)
  const cumulative = [0]
  for (let i = 1; i < points.length; i++) {
    if (allowCheck && !allowCheck()) return undefined
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
    )
  }
  const frame = pathFrame(
    points,
    cumulative,
    cumulative[cumulative.length - 1] / 2
  )
  let { x, y, tx, ty } = frame
  if (geometry.kind === 'loop') {
    tx = geometry.center.y - y
    ty = x - geometry.center.x
  } else if (
    geometry.kind === 'quadratic' &&
    (!legacy || cumulative[cumulative.length - 1] > 0)
  ) {
    // Sample lengths locate the half-length parameter; evaluate the original
    // Bézier there so the tangent does not depend on which chord ended first.
    const t = frame.parameter
    const { source, control, target } = geometry
    const ax = source.x + t * (control.x - source.x)
    const ay = source.y + t * (control.y - source.y)
    const bx = control.x + t * (target.x - control.x)
    const by = control.y + t * (target.y - control.y)
    x = ax + t * (bx - ax)
    y = ay + t * (by - ay)
    tx = bx - ax
    ty = by - ay
  }
  if (legacy) return { point: { x, y }, angle: midpointUprightAngle(tx, ty) }
  let angle = Math.atan2(ty, tx)
  if (angle > Math.PI / 2) angle -= Math.PI
  if (angle <= -Math.PI / 2) angle += Math.PI
  return { point: { x, y }, angle }
}

function midpointUprightAngle(x: number, y: number) {
  if (x === 0 && y === 0) return 0
  // Vertical labels read top to bottom in either edge direction.
  if (Math.abs(x) <= 1e-12 * Math.abs(y)) return Math.PI / 2
  return x < 0 ? Math.atan2(-y, -x) : Math.atan2(y, x)
}

// Keep orientation on accepted bounds during owner-fallback placement without
// changing the public rectangle or its serialized form.
const axes = Symbol('label axes')
interface CollisionBox extends LabelRectangle {
  readonly [axes]?: {
    readonly c: number
    readonly s: number
    readonly w: number
    readonly h: number
    readonly center: ScreenPoint
  }
}
export function labelCollisionBox(
  center: ScreenPoint,
  size: RenderSize,
  angle: number,
  padding: number
): CollisionBox {
  if (!angle) return rectangle(center, size, padding)
  const padded = {
    width: size.width + 2 * padding,
    height: size.height + 2 * padding
  }
  return {
    ...rectangle(center, rotatedLabelSize(padded, angle)),
    [axes]: {
      c: Math.cos(angle),
      s: Math.sin(angle),
      w: padded.width / 2,
      h: padded.height / 2,
      center
    }
  }
}
export function labelBoxesOverlap(a: CollisionBox, b: CollisionBox): boolean {
  if (
    a.left >= b.right ||
    a.right <= b.left ||
    a.top >= b.bottom ||
    a.bottom <= b.top
  )
    return false
  if (!a[axes] && !b[axes]) return true
  const frame = (box: CollisionBox) =>
    box[axes] ?? {
      c: 1,
      s: 0,
      w: (box.right - box.left) / 2,
      h: (box.bottom - box.top) / 2,
      center: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    }
  const first = frame(a),
    second = frame(b)
  const dx = second.center.x - first.center.x,
    dy = second.center.y - first.center.y
  const overlapsAxis = (x: number, y: number) => {
    const radius = (f: typeof first) =>
      f.w * Math.abs(f.c * x + f.s * y) + f.h * Math.abs(-f.s * x + f.c * y)
    const reach = radius(first) + radius(second)
    const distance = Math.abs(dx * x + dy * y)
    // An edge contact is clear, as in the horizontal fast path. Allow only
    // screen-coordinate rounding noise when projecting rotated rectangles.
    const tolerance =
      8 *
      Number.EPSILON *
      Math.max(
        1,
        reach,
        Math.abs(first.center.x),
        Math.abs(first.center.y),
        Math.abs(second.center.x),
        Math.abs(second.center.y)
      )
    return distance < reach - tolerance
  }
  return (
    overlapsAxis(first.c, first.s) &&
    overlapsAxis(-first.s, first.c) &&
    overlapsAxis(second.c, second.s) &&
    overlapsAxis(-second.s, second.c)
  )
}
export function samplePath(geometry: EdgePathGeometry): readonly ScreenPoint[] {
  if (geometry.kind === 'polyline') return geometry.points
  if (geometry.kind === 'line') return [geometry.source, geometry.target]
  return sampleCurvedPath(geometry, 32)
}
type CurvedPath = Extract<EdgePathGeometry, { kind: 'loop' | 'quadratic' }>
function loopSweep(geometry: Extract<CurvedPath, { kind: 'loop' }>) {
  const full = Math.PI * 2
  return geometry.counterclockwise
    ? -((geometry.startAngle - geometry.endAngle + full) % full)
    : (geometry.endAngle - geometry.startAngle + full) % full
}
function sampleCurvedPath(
  geometry: CurvedPath,
  subdivisions: number
): readonly ScreenPoint[] {
  return Array.from({ length: subdivisions + 1 }, (_, index) => {
    const t = index / subdivisions
    if (geometry.kind === 'loop') {
      const sweep = loopSweep(geometry)
      const angle = geometry.startAngle + sweep * t
      return {
        x: geometry.center.x + Math.cos(angle) * geometry.radius,
        y: geometry.center.y + Math.sin(angle) * geometry.radius
      }
    }
    return {
      x:
        (1 - t) ** 2 * geometry.source.x +
        2 * (1 - t) * t * geometry.control.x +
        t ** 2 * geometry.target.x,
      y:
        (1 - t) ** 2 * geometry.source.y +
        2 * (1 - t) * t * geometry.control.y +
        t ** 2 * geometry.target.y
    }
  })
}
/** Largest distance between a curve and its sampled line. */
function flatteningError(geometry: EdgePathGeometry): number {
  return geometry.kind === 'quadratic'
    ? Math.hypot(
        geometry.source.x - 2 * geometry.control.x + geometry.target.x,
        geometry.source.y - 2 * geometry.control.y + geometry.target.y
      ) /
        (4 * 32 ** 2)
    : geometry.kind === 'loop'
      ? geometry.radius * (1 - Math.cos(Math.PI / 32))
      : 0
}

interface LabelPath {
  readonly key: string
  readonly geometry: EdgePathGeometry
  readonly padding: number
}
interface BoxObstacle {
  readonly box: CollisionBox
  /** Set for a label that is already placed. */
  readonly label?: 'node' | 'edge' | 'path'
}
/** Some neighboring segments of a path. */
interface PathObstacle {
  readonly path: LabelPath
  readonly points: readonly ScreenPoint[]
  readonly from: number
  readonly to: number
}
type LabelObstacle = BoxObstacle | PathObstacle

const OBSTACLE_CELL = 96
const MAX_OBSTACLE_CELLS = 48
/** Curves have many short segments, so several share one entry. */
const CURVE_PIECE = 4

/** A grid over everything a label must avoid. */
class LabelObstacles {
  private readonly cells = new Map<number, LabelObstacle[]>()
  private readonly size: number
  private readonly columns: number
  private readonly rows: number

  constructor(
    private readonly area: LabelRectangle,
    /** Leaves out everything beyond the area. Otherwise its outer cells grow. */
    private readonly clip: boolean
  ) {
    const width = area.right - area.left,
      height = area.bottom - area.top
    this.size = Math.max(
      OBSTACLE_CELL,
      Math.max(width, height) / MAX_OBSTACLE_CELLS
    )
    this.columns = Math.max(1, Math.ceil(width / this.size))
    this.rows = Math.max(1, Math.ceil(height / this.size))
  }

  addBox(item: BoxObstacle): void {
    this.add(item, item.box)
  }

  addPath(path: LabelPath, points: readonly ScreenPoint[]): void {
    const { padding, geometry } = path
    const straight = geometry.kind === 'line' || geometry.kind === 'polyline'
    const count = straight ? 1 : CURVE_PIECE
    for (let from = 1; from < points.length; from += count) {
      const to = Math.min(points.length - 1, from + count - 1)
      const item: PathObstacle = { path, points, from, to }
      const box = {
        left: Infinity,
        top: Infinity,
        right: -Infinity,
        bottom: -Infinity
      }
      for (let index = from - 1; index <= to; index++) {
        const { x, y } = points[index]
        box.left = Math.min(box.left, x - padding)
        box.right = Math.max(box.right, x + padding)
        box.top = Math.min(box.top, y - padding)
        box.bottom = Math.max(box.bottom, y + padding)
      }
      const a = points[from - 1],
        b = points[from]
      if (!straight || a.y === b.y) {
        this.add(item, box)
        continue
      }
      // A long diagonal line touches few cells of its bounding box.
      const slope = (b.x - a.x) / (b.y - a.y)
      const [first, last] = this.rowRange(box)
      for (let row = first; row <= last; row++) {
        const top = this.area.top + row * this.size - padding
        const clamp = (y: number) =>
          Math.max(Math.min(a.y, b.y), Math.min(Math.max(a.y, b.y), y))
        const x1 = a.x + (clamp(top) - a.y) * slope
        const x2 = a.x + (clamp(top + this.size + 2 * padding) - a.y) * slope
        this.addRow(
          item,
          row,
          Math.min(x1, x2) - padding,
          Math.max(x1, x2) + padding
        )
      }
    }
  }

  /** Whether any obstacle near the box matches. An obstacle can repeat. */
  some(
    box: LabelRectangle,
    matches: (item: LabelObstacle) => boolean
  ): boolean {
    const seen = new Set<LabelObstacle>()
    const [first, last] = this.rowRange(box)
    const [left, right] = this.columnRange(box.left, box.right)
    for (let row = first; row <= last; row++)
      for (let column = left; column <= right; column++)
        for (const item of this.cells.get(row * this.columns + column) ?? [])
          if (!seen.has(item)) {
            seen.add(item)
            if (matches(item)) return true
          }
    return false
  }

  private add(item: LabelObstacle, box: LabelRectangle): void {
    const [first, last] = this.rowRange(box)
    for (let row = first; row <= last; row++)
      this.addRow(item, row, box.left, box.right)
  }

  private addRow(
    item: LabelObstacle,
    row: number,
    left: number,
    right: number
  ): void {
    const [first, last] = this.columnRange(left, right)
    for (let column = first; column <= last; column++) {
      const key = row * this.columns + column
      const cell = this.cells.get(key)
      if (cell) cell.push(item)
      else this.cells.set(key, [item])
    }
  }

  private rowRange({ top, bottom }: LabelRectangle) {
    return this.range(top - this.area.top, bottom - this.area.top, this.rows)
  }

  private columnRange(left: number, right: number) {
    return this.range(
      left - this.area.left,
      right - this.area.left,
      this.columns
    )
  }

  private range(start: number, end: number, count: number) {
    const first = Math.floor(start / this.size),
      last = Math.floor(end / this.size)
    return this.clip
      ? ([Math.max(0, first), Math.min(count - 1, last)] as const)
      : ([
          Math.max(0, Math.min(count - 1, first)),
          Math.max(0, Math.min(count - 1, last))
        ] as const)
  }
}

function extentOf(
  boxes: readonly LabelRectangle[],
  paths: readonly (readonly ScreenPoint[])[]
): LabelRectangle {
  let left = 0,
    top = 0,
    right = 0,
    bottom = 0
  const include = (x: number, y: number) => {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  for (const box of boxes) {
    include(box.left, box.top)
    include(box.right, box.bottom)
  }
  for (const points of paths) for (const { x, y } of points) include(x, y)
  return { left, top, right, bottom }
}

function pathIntersects(
  points: readonly ScreenPoint[],
  from: number,
  to: number,
  bounds: CollisionBox,
  padding: number,
  allowCheck: () => boolean
): boolean {
  const orientation = bounds[axes]
  const local = (p: ScreenPoint) => {
    if (!orientation) return p
    const dx = p.x - orientation.center.x,
      dy = p.y - orientation.center.y
    return {
      x: dx * orientation.c + dy * orientation.s,
      y: -dx * orientation.s + dy * orientation.c
    }
  }
  const box = orientation
    ? {
        left: -orientation.w,
        right: orientation.w,
        top: -orientation.h,
        bottom: orientation.h
      }
    : bounds
  const expanded = {
    left: box.left - padding,
    right: box.right + padding,
    top: box.top - padding,
    bottom: box.bottom + padding
  }
  let previous = local(points[from - 1])
  for (let i = from; i <= to; i++) {
    if (!allowCheck()) return true
    const next = local(points[i])
    if (segmentIntersects(previous, next, expanded)) return true
    previous = next
  }
  return false
}
function segmentIntersects(
  a: ScreenPoint,
  b: ScreenPoint,
  box: LabelRectangle
): boolean {
  let low = 0,
    high = 1
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, box.left, box.right],
    [a.y, b.y - a.y, box.top, box.bottom]
  ]) {
    if (delta === 0) {
      if (start < min || start > max) return false
      continue
    }
    const first = (min - start) / delta,
      second = (max - start) / delta
    low = Math.max(low, Math.min(first, second))
    high = Math.min(high, Math.max(first, second))
    if (low > high) return false
  }
  return true
}
