import type { GraphId, Point } from '@graphspotlight/core'
import {
  type GraphRegionLimits,
  type ResolvedGraphRegionLimits,
  type GraphRegionCaptureData,
  type GraphRegionNode,
  type GraphRegionSelection,
  type GraphRegionProposal,
  type ViewportState
} from '@graphspotlight/renderer'
import { resolveGraphRegionLimits } from '@graphspotlight/renderer/internal'
import type { LassoState, LassoMode } from './lasso.js'
import type { SelectionState, SelectionStateUpdate } from './selection.js'

export type RegionNodeMatch = 'center' | 'touching' | 'contained'
export type RegionSelectionOperation = 'replace' | 'add' | 'subtract' | 'toggle'
export interface RegionSelectionPolicy {
  readonly shape?: LassoMode
  readonly activation?: 'shift' | 'background'
  readonly operation?: RegionSelectionOperation
  /** Match centers (default), touching rendered node bounds, or enclosed bounds. */
  readonly nodeMatch?: RegionNodeMatch
  /** Use custom visual bounds where the renderer supplies them; defaults to measured body. */
  readonly nodeBounds?: 'body' | 'visual'
  /** Allow activation over a node or edge. Defaults to false. */
  readonly startOnElement?: boolean
  readonly nodes?: boolean
  readonly edges?: 'none' | 'both-endpoints'
  readonly limits?: GraphRegionLimits
}
export interface ResolvedRegionSelectionPolicy {
  readonly shape: LassoMode
  readonly activation: 'shift' | 'background'
  readonly operation: RegionSelectionOperation
  readonly nodeMatch: RegionNodeMatch
  readonly nodeBounds: 'body' | 'visual'
  readonly startOnElement: boolean
  readonly nodes: boolean
  readonly edges: 'none' | 'both-endpoints'
  readonly limits: ResolvedGraphRegionLimits
}
export interface RegionSelectionHits {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly checks: number
}
export interface GraphRegionEvent {
  readonly regionId: number
  readonly phase:
    | 'started'
    | 'updated'
    | 'rejected'
    | 'cancelled'
    | 'proposed'
    | 'applied'
    | 'unchanged'
    | 'accepted'
    | 'invalidated'
  readonly state?: LassoState
  readonly viewport?: ViewportState
  readonly reason?: string
  readonly selection?: GraphRegionSelection
  readonly proposal?: GraphRegionProposal
  readonly proposalSent?: boolean
  readonly nodeHits?: number
  readonly edgeHits?: number
  readonly checks?: number
  readonly selectionOutcome?: 'none' | 'proposed' | 'applied' | 'unknown'
}
export class RegionSelectionError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'RegionSelectionError'
  }
}
export function resolveRegionSelectionPolicy(
  input: RegionSelectionPolicy = {}
): ResolvedRegionSelectionPolicy {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
    Reflect.ownKeys(input).some(
      (key) =>
        typeof key !== 'string' ||
        ![
          'shape',
          'activation',
          'operation',
          'nodes',
          'nodeMatch',
          'nodeBounds',
          'startOnElement',
          'edges',
          'limits'
        ].includes(key)
    ) ||
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (field) => !('value' in field) || !field.enumerable
    )
  )
    throw new TypeError('Invalid region policy.')
  const shape = input.shape ?? 'rectangle',
    activation = input.activation ?? 'shift',
    operation = input.operation ?? 'replace',
    nodeMatch = input.nodeMatch ?? 'center',
    nodeBounds = input.nodeBounds ?? 'body',
    startOnElement = input.startOnElement ?? false,
    nodes = input.nodes ?? true,
    edges = input.edges ?? 'none'
  if (
    !['rectangle', 'polygon'].includes(shape) ||
    !['shift', 'background'].includes(activation) ||
    !['replace', 'add', 'subtract', 'toggle'].includes(operation) ||
    typeof nodes !== 'boolean' ||
    !['center', 'touching', 'contained'].includes(nodeMatch) ||
    !['body', 'visual'].includes(nodeBounds) ||
    typeof startOnElement !== 'boolean' ||
    !['none', 'both-endpoints'].includes(edges) ||
    (!nodes && edges === 'none')
  )
    throw new TypeError('Invalid region policy values.')
  return Object.freeze({
    shape,
    activation,
    operation,
    nodeMatch,
    nodeBounds,
    startOnElement,
    nodes,
    edges,
    limits: resolveGraphRegionLimits(input.limits)
  })
}
export function regionPolicyKey(policy: ResolvedRegionSelectionPolicy): string {
  return JSON.stringify(policy)
}
const EPSILON = 1e-7
function key(id: GraphId): string {
  if (
    typeof id !== 'string' &&
    (typeof id !== 'number' || !Number.isFinite(id))
  )
    throw new RegionSelectionError('id', 'Invalid region owner ID.')
  return String(id)
}
/** Complete center/endpoint query in bounded CSS coordinates, independent of renderer ink. */
export function queryRegionSelection(
  state: LassoState,
  data: GraphRegionCaptureData,
  input: RegionSelectionPolicy = {}
): RegionSelectionHits {
  const resolved = resolveRegionSelectionPolicy(input),
    policy = { ...resolved, shape: input.shape ?? state.mode },
    limits = policy.limits,
    points = state.screenPoints,
    width = data.viewport.width,
    height = data.viewport.height
  if (policy.shape !== state.mode)
    throw new RegionSelectionError('geometry', 'Region shape/state mismatch.')
  if (
    data.nodes.length > limits.maxNodes ||
    data.edges.length > limits.maxEdges ||
    points.length > limits.maxPoints ||
    data.selection.selectedNodeIds.length +
      data.selection.selectedEdgeIds.length >
      limits.maxSelectionIds
  )
    throw new RegionSelectionError(
      'input-budget',
      'Region input budget exceeded.'
    )
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > limits.maxSurfaceDimension ||
    height > limits.maxSurfaceDimension ||
    points.some(
      (point) =>
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        (data.includesOffscreen
          ? Math.abs(point.x) > limits.maxSurfaceDimension ||
            Math.abs(point.y) > limits.maxSurfaceDimension
          : point.x < 0 || point.x > width || point.y < 0 || point.y > height)
    )
  )
    throw new RegionSelectionError(
      'geometry',
      'Invalid region screen geometry.'
    )
  if (points.length < 2)
    throw new RegionSelectionError(
      'degenerate',
      'Region needs distinct points.'
    )
  let checks = 0
  const tick = (count = 1) => {
    checks += count
    if (checks > limits.maxChecks)
      throw new RegionSelectionError(
        'check-budget',
        'Region predicate budget exceeded.'
      )
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const point of points) {
    tick()
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  const segment = (
    point: Readonly<Point>,
    a: Readonly<Point>,
    b: Readonly<Point>
  ) => {
    tick()
    const dx = b.x - a.x,
      dy = b.y - a.y,
      length = Math.hypot(dx, dy)
    if (length <= EPSILON)
      return Math.hypot(point.x - a.x, point.y - a.y) <= EPSILON
    return (
      Math.abs(dx * (point.y - a.y) - dy * (point.x - a.x)) <=
        EPSILON * length &&
      point.x >= Math.min(a.x, b.x) - EPSILON &&
      point.x <= Math.max(a.x, b.x) + EPSILON &&
      point.y >= Math.min(a.y, b.y) - EPSILON &&
      point.y <= Math.max(a.y, b.y) + EPSILON
    )
  }
  if (policy.shape === 'polygon') {
    const first = points[0]
    let second: Readonly<Point> | undefined,
      noncollinear = false
    for (const point of points) {
      tick()
      if (!second) {
        if (Math.hypot(point.x - first.x, point.y - first.y) > EPSILON)
          second = point
      } else {
        const dx = second.x - first.x,
          dy = second.y - first.y
        if (
          Math.abs(dx * (point.y - first.y) - dy * (point.x - first.x)) >
          EPSILON * Math.hypot(dx, dy)
        ) {
          noncollinear = true
          break
        }
      }
    }
    if (!noncollinear)
      throw new RegionSelectionError(
        'degenerate',
        'Polygon needs three noncollinear points.'
      )
  } else if (maxX - minX <= EPSILON || maxY - minY <= EPSILON)
    throw new RegionSelectionError(
      'degenerate',
      'Rectangle needs nonzero area.'
    )
  const contains = (point: Readonly<Point>) => {
    tick()
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new RegionSelectionError(
        'geometry',
        'Invalid region candidate center.'
      )
    if (
      !data.includesOffscreen &&
      (point.x < 0 || point.y < 0 || point.x > width || point.y > height)
    )
      return false
    if (
      point.x < minX - EPSILON ||
      point.x > maxX + EPSILON ||
      point.y < minY - EPSILON ||
      point.y > maxY + EPSILON
    )
      return false
    if (policy.shape === 'rectangle') return true
    let inside = false
    for (
      let index = 0, previous = points.length - 1;
      index < points.length;
      previous = index++
    ) {
      const a = points[previous],
        b = points[index]
      if (segment(point, a, b)) return true
      tick()
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside
    }
    return inside
  }
  const matches = (node: GraphRegionNode) => {
    const box = node.bounds
    if (policy.nodeMatch === 'center' || box === undefined)
      return contains(node.point)
    tick()
    if (
      ![box.minX, box.maxX, box.minY, box.maxY].every(Number.isFinite) ||
      box.minX > box.maxX ||
      box.minY > box.maxY
    )
      throw new RegionSelectionError(
        'geometry',
        'Invalid region candidate bounds.'
      )
    if (
      box.minX > maxX + EPSILON ||
      box.maxX < minX - EPSILON ||
      box.minY > maxY + EPSILON ||
      box.maxY < minY - EPSILON
    )
      return false
    const enclosed = policy.nodeMatch === 'contained'
    if (policy.shape === 'rectangle')
      return (
        !enclosed ||
        (box.minX >= minX - EPSILON &&
          box.maxX <= maxX + EPSILON &&
          box.minY >= minY - EPSILON &&
          box.maxY <= maxY + EPSILON)
      )
    const corners = [
      { x: box.minX, y: box.minY },
      { x: box.maxX, y: box.minY },
      { x: box.maxX, y: box.maxY },
      { x: box.minX, y: box.maxY }
    ]
    if (enclosed ? !corners.every(contains) : corners.some(contains))
      return !enclosed
    for (
      let index = 0, previous = points.length - 1;
      index < points.length;
      previous = index++
    ) {
      tick()
      const a = points[previous],
        b = points[index]
      // Clip each polygon edge to the box. A boundary segment in the
      // interior rules out full enclosure even for a concave region.
      let enter = 0,
        exit = 1
      for (const [begin, end, low, high] of [
        [a.x, b.x, box.minX, box.maxX],
        [a.y, b.y, box.minY, box.maxY]
      ]) {
        const delta = end - begin
        if (Math.abs(delta) <= EPSILON) {
          if (begin < low - EPSILON || begin > high + EPSILON) enter = Infinity
        } else {
          const t1 = (low - begin) / delta,
            t2 = (high - begin) / delta
          enter = Math.max(enter, Math.min(t1, t2))
          exit = Math.min(exit, Math.max(t1, t2))
        }
      }
      if (enter > exit + EPSILON) continue
      if (!enclosed) return true
      const t = (enter + exit) / 2
      const x = a.x + (b.x - a.x) * t,
        y = a.y + (b.y - a.y) * t
      if (
        x > box.minX + EPSILON &&
        x < box.maxX - EPSILON &&
        y > box.minY + EPSILON &&
        y < box.maxY - EPSILON
      )
        return false
    }
    return enclosed
  }
  const hitKeys = new Set<string>(),
    nodeKeys = new Set<string>(),
    edgeKeys = new Set<string>(),
    nodeIds: GraphId[] = [],
    edgeIds: GraphId[] = []
  for (const node of data.nodes) {
    tick()
    if (nodeKeys.has(node.key) || key(node.id) !== node.key)
      throw new RegionSelectionError(
        'id',
        'Duplicate or mismatched region node.'
      )
    nodeKeys.add(node.key)
    if (matches(node)) {
      hitKeys.add(node.key)
      if (policy.nodes) nodeIds.push(node.id)
    }
  }
  if (policy.edges === 'both-endpoints')
    for (const edge of data.edges) {
      tick(2)
      if (
        edgeKeys.has(edge.key) ||
        key(edge.id) !== edge.key ||
        !nodeKeys.has(edge.sourceKey) ||
        !nodeKeys.has(edge.targetKey)
      )
        throw new RegionSelectionError('id', 'Invalid region edge ownership.')
      edgeKeys.add(edge.key)
      if (hitKeys.has(edge.sourceKey) && hitKeys.has(edge.targetKey))
        edgeIds.push(edge.id)
    }
  return Object.freeze({
    nodeIds: Object.freeze(nodeIds),
    edgeIds: Object.freeze(edgeIds),
    checks
  })
}
/** Normalize aliases for this new API; legacy selection helpers retain their older modes. */
export function applyRegionSelection(
  selection: SelectionState,
  hits: Pick<RegionSelectionHits, 'nodeIds' | 'edgeIds'>,
  input: RegionSelectionPolicy = {}
): SelectionStateUpdate {
  const policy = resolveRegionSelectionPolicy(input),
    cap = policy.limits.maxSelectionIds
  if (
    selection.selectedNodeIds.length + selection.selectedEdgeIds.length > cap ||
    hits.nodeIds.length > policy.limits.maxNodes ||
    hits.edgeIds.length > policy.limits.maxEdges
  )
    throw new RegionSelectionError(
      'selection-budget',
      'Region selection input budget exceeded.'
    )
  const combine = (
    previous: readonly GraphId[],
    incoming: readonly GraphId[],
    enabled: boolean
  ) => {
    if (!enabled) return [...previous]
    const old = new Map<string, GraphId>(),
      next = new Map<string, GraphId>()
    for (const id of previous) if (!old.has(key(id))) old.set(key(id), id)
    for (const id of incoming) if (!next.has(key(id))) next.set(key(id), id)
    if (policy.operation === 'replace')
      return [...next].map(([id, value]) => old.get(id) ?? value)
    for (const [id, value] of next)
      if (policy.operation === 'subtract') old.delete(id)
      else if (policy.operation === 'toggle' && old.has(id)) old.delete(id)
      else if (!old.has(id)) old.set(id, value)
    return [...old.values()]
  }
  const nodes = combine(selection.selectedNodeIds, hits.nodeIds, policy.nodes),
    edges = combine(
      selection.selectedEdgeIds,
      hits.edgeIds,
      policy.edges !== 'none'
    )
  if (nodes.length + edges.length > cap)
    throw new RegionSelectionError(
      'result-budget',
      'Complete region result exceeds the selection budget.'
    )
  const same = (a: readonly GraphId[], b: readonly GraphId[]) =>
    a.length === b.length && a.every((id, index) => id === b[index])
  const changed =
      !same(nodes, selection.selectedNodeIds) ||
      !same(edges, selection.selectedEdgeIds),
    state = Object.freeze({
      selectedNodeIds: Object.freeze(nodes),
      selectedEdgeIds: Object.freeze(edges)
    })
  return Object.freeze({ state, previousState: selection, changed })
}
