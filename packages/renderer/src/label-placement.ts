import { displayDetailAllowsLabel } from './display-detail.js'
import type { GraphId } from '@graphora/core'
import type { RenderLabel, RenderSize, RenderSnapshot } from './contract.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import { nodeExtent } from './node-shapes.js'
import { resolveEdgeMarkerGeometries } from './edge-decorations.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type WorldPoint
} from './viewport.js'

export interface LabelPlacementOptions {
  readonly minZoom?: number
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
}
export interface LabelPlacementReport {
  readonly placements: readonly RenderLabelPlacement[]
  readonly checks: number
  readonly exhausted: 'checks' | 'time' | null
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
  context: LabelPlacementContext = {}
): LabelPlacementReport {
  const maxChecks = options.maxPlacementChecks ?? 10000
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
        const size = nodeExtent(node)
        const stroke =
          (node.style.strokeWidth *
            (node.style.shape === 'diamond' ? Math.SQRT2 : 1)) /
          2
        return [
          node.key,
          {
            left: point.x - size.x * snapshot.viewport.zoom - stroke,
            right: point.x + size.x * snapshot.viewport.zoom + stroke,
            top: point.y - size.y * snapshot.viewport.zoom - stroke,
            bottom: point.y + size.y * snapshot.viewport.zoom + stroke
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
      geometry: geometries.get(edge.key)!,
      padding: edge.style.strokeWidth * 5 + tolerance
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
  const occupied: LabelRectangle[] = []
  const placements: RenderLabelPlacement[] = []
  const ordered = snapshot.labels
    .map((label, index) => ({
      label,
      index,
      priority: labelPriority(label, snapshot.interaction)
    }))
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        (a.label.ownerType === b.label.ownerType
          ? 0
          : a.label.ownerType === 'node'
            ? -1
            : 1) ||
        a.index - b.index
    )
  for (const { label, priority } of ordered) {
    const owner =
      label.ownerType === 'node'
        ? nodes.get(label.ownerKey)
        : edges.get(label.ownerKey)
    const record = (
      status: RenderLabelPlacement['status'],
      center: ScreenPoint | null = null,
      bounds: LabelRectangle | null = null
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
          bounds: bounds === null ? null : Object.freeze(bounds)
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
    if (
      priority === 0 &&
      snapshot.viewport.zoom <
        (label.ownerType === 'node'
          ? (options.minZoom ?? 0.65)
          : (options.edgeMinZoom ?? 1))
    ) {
      record('zoom')
      continue
    }
    if (!checkBudget()) {
      record('budget')
      continue
    }
    const size = measure(label)
    if (
      ![size.width, size.height].every(
        (value) => Number.isFinite(value) && value >= 0
      )
    )
      throw new RangeError(
        'Measured label bounds must be finite and nonnegative.'
      )
    const generated = label.layoutCenter
      ? [worldToScreen(snapshot.viewport, label.layoutCenter)]
      : label.ownerType === 'node'
        ? nodeCandidates(nodeBoxes.get(label.ownerKey)!, size, gap + padding)
        : edgeCandidates(
            sampled(geometries.get(label.ownerKey)!),
            size,
            gap +
              padding +
              edges.get(label.ownerKey)!.style.strokeWidth * 5 +
              tolerance,
            () => {
              if (!checkBudget()) return false
              checks++
              return true
            }
          )
    const preferred = context.preferredCenters?.get(label.id)
    if (preferred && ![preferred.x, preferred.y].every(Number.isFinite))
      throw new RangeError('Preferred label centers must be finite.')
    const candidates =
      preferred && !label.layoutCenter
        ? [worldToScreen(snapshot.viewport, preferred), ...generated]
        : generated
    let placed = false
    for (const center of candidates) {
      if (!checkBudget()) break
      const bounds = rectangle(center, size, padding)
      if (
        context.clipToViewport !== false &&
        (bounds.left < 0 ||
          bounds.top < 0 ||
          bounds.right > snapshot.viewport.width ||
          bounds.bottom > snapshot.viewport.height)
      )
        continue
      let blocked = false
      for (const group of [
        nodeBoxes.values(),
        markerBoxes,
        obstacles,
        occupied
      ]) {
        for (const box of group) {
          if (!checkBudget()) {
            blocked = true
            break
          }
          checks++
          if (overlaps(bounds, box)) {
            blocked = true
            break
          }
        }
        if (blocked) break
      }
      if (blocked) continue
      for (const path of paths) {
        if (!checkBudget()) {
          blocked = true
          break
        }
        if (
          pathIntersects(
            path.geometry,
            sampled(path.geometry),
            bounds,
            path.padding,
            () => {
              if (!checkBudget()) return false
              checks++
              return true
            }
          )
        ) {
          blocked = true
          break
        }
      }
      if (!blocked) {
        record('placed', center, bounds)
        occupied.push(bounds)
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

export function labelPriority(
  label: RenderLabel,
  interaction: RenderSnapshot['interaction']
): number {
  if (
    label.ownerType === 'node' &&
    interaction.draggingNodeId === label.ownerId
  )
    return 5
  if (
    (label.ownerType === 'node'
      ? interaction.selectedNodeIds
      : interaction.selectedEdgeIds
    ).includes(label.ownerId)
  )
    return 4
  if (
    (label.ownerType === 'node'
      ? interaction.focusedNodeId
      : interaction.focusedEdgeId) === label.ownerId
  )
    return 3
  if (
    (label.ownerType === 'node'
      ? interaction.hoveredNodeId
      : interaction.hoveredEdgeId) === label.ownerId
  )
    return 2
  if (
    (label.ownerType === 'node'
      ? interaction.highlightedNodeIds
      : interaction.highlightedEdgeIds
    )?.includes(label.ownerId)
  )
    return 1
  return 0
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
  const cumulative = [0]
  for (let index = 1; index < points.length; index++) {
    if (!allowCheck()) return []
    cumulative.push(
      cumulative[index - 1] +
        Math.hypot(
          points[index].x - points[index - 1].x,
          points[index].y - points[index - 1].y
        )
    )
  }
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
function overlaps(a: LabelRectangle, b: LabelRectangle): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  )
}
function samplePath(geometry: EdgePathGeometry): readonly ScreenPoint[] {
  if (geometry.kind === 'polyline') return geometry.points
  if (geometry.kind === 'line') return [geometry.source, geometry.target]
  return Array.from({ length: 33 }, (_, index) => {
    const t = index / 32
    if (geometry.kind === 'loop') {
      const sweep = geometry.counterclockwise
        ? -(
            (geometry.startAngle - geometry.endAngle + Math.PI * 2) %
            (Math.PI * 2)
          )
        : (geometry.endAngle - geometry.startAngle + Math.PI * 2) %
          (Math.PI * 2)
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
function pathIntersects(
  geometry: EdgePathGeometry,
  points: readonly ScreenPoint[],
  bounds: LabelRectangle,
  stroke: number,
  allowCheck: () => boolean
): boolean {
  const error =
    geometry.kind === 'quadratic'
      ? Math.hypot(
          geometry.source.x - 2 * geometry.control.x + geometry.target.x,
          geometry.source.y - 2 * geometry.control.y + geometry.target.y
        ) /
        (4 * 32 ** 2)
      : geometry.kind === 'loop'
        ? geometry.radius * (1 - Math.cos(Math.PI / 32))
        : 0
  const padding = stroke + error
  const expanded = {
    left: bounds.left - padding,
    right: bounds.right + padding,
    top: bounds.top - padding,
    bottom: bounds.bottom + padding
  }
  for (let i = 1; i < points.length; i++) {
    if (!allowCheck() || segmentIntersects(points[i - 1], points[i], expanded))
      return true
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
