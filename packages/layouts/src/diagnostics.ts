import type { GraphBounds, GraphId } from '@graphspotlight/core'
import {
  freezeLayoutGeometryProvenance,
  freezeLayoutGeometrySnapshot
} from './geometry.js'
import { obstacleBounds, rectanglesOverlap } from './no-overlap.js'
import { clearSegment, ownNodes, type RoutingBudget } from './routing-grid.js'
import { boundsFromGeometryBoxes, validatePoint } from './utils.js'
import type {
  LayoutEdgeRoute,
  LayoutGeometryProvenance,
  LayoutGeometrySnapshot,
  LayoutLabelPlacement,
  LayoutNodePosition
} from './types.js'

export interface LayoutDiagnosticsOptions {
  readonly maxItems?: number
  readonly maxChecks?: number
  readonly maxExamples?: number
}
export interface LayoutDiagnosticsInput {
  /** Caller assurance: complete positions for the intended diagnostic scope. */
  readonly positions: readonly LayoutNodePosition[]
  readonly expectedProvenance: LayoutGeometryProvenance
  readonly baseline?: readonly LayoutNodePosition[]
  readonly hardPinKeys?: readonly string[]
  readonly unchangedKeys?: readonly string[]
  readonly geometry?: LayoutGeometrySnapshot
  readonly routes?: {
    readonly provenance: LayoutGeometryProvenance
    readonly items: readonly {
      readonly route: LayoutEdgeRoute
      readonly sourceKey: string
      readonly targetKey: string
    }[]
  }
  readonly labels?: {
    readonly provenance: LayoutGeometryProvenance
    readonly items: readonly LayoutLabelPlacement[]
  }
}
export type LayoutDiagnosticStatus =
  'satisfied' | 'conflicting' | 'unsupported' | 'unknown'
export interface LayoutDiagnosticExample {
  readonly ids: readonly GraphId[]
  readonly labelId?: string
}
export interface LayoutDiagnosticRule {
  readonly status: LayoutDiagnosticStatus
  readonly complete: boolean
  readonly reason?: string
  readonly checked: number
  readonly observedViolations: number
  readonly violations: number | null
  readonly examples: readonly LayoutDiagnosticExample[]
  readonly examplesTruncated: boolean
}
export interface LayoutDisplacementDiagnostic extends LayoutDiagnosticRule {
  readonly max: number | null
  readonly median: number | null
  readonly observedMax: number | null
  readonly observedMedian: number | null
}
export interface LayoutDiagnosticsReport {
  readonly provenance: LayoutGeometryProvenance
  readonly checks: number
  readonly workLimitReached: boolean
  readonly pins: LayoutDisplacementDiagnostic
  readonly unchanged: LayoutDisplacementDiagnostic
  readonly bounds: LayoutDiagnosticRule & { readonly value: GraphBounds | null }
  readonly overlaps: LayoutDiagnosticRule & {
    readonly area: number | null
    readonly observedArea: number
  }
  readonly edgeBody: LayoutDiagnosticRule
  readonly labelCoverage: LayoutDiagnosticRule & {
    readonly ratio: number | null
    readonly observedPlaced: number
  }
}

/** Pure opt-in diagnostics; never invokes a layout or mutates source state. */
export function diagnoseLayout(
  input: LayoutDiagnosticsInput,
  options: LayoutDiagnosticsOptions = {}
): LayoutDiagnosticsReport {
  const maxItems = limit(options.maxItems ?? 4096),
    maxChecks = limit(options.maxChecks ?? 100000),
    maxExamples = limit(options.maxExamples ?? 32)
  let items = 0
  const admit = (array: readonly unknown[] | undefined) => {
    if (array === undefined) return
    if (!Array.isArray(array))
      throw new TypeError('Diagnostic collections must be arrays.')
    items += array.length
    if (!Number.isSafeInteger(items) || items > maxItems)
      throw new RangeError('Diagnostic input exceeds maxItems.')
  }
  for (const array of [
    input.positions,
    input.baseline,
    input.hardPinKeys,
    input.unchangedKeys,
    input.geometry?.nodes,
    input.geometry?.labels,
    input.routes?.items,
    input.labels?.items
  ])
    admit(array)
  for (const item of input.routes?.items ?? []) admit(item.route.points)
  const provenance = freezeLayoutGeometryProvenance(input.expectedProvenance)
  const positions = indexPositions(input.positions),
    baseline =
      input.baseline === undefined ? undefined : indexPositions(input.baseline)
  const geometry =
    input.geometry === undefined
      ? undefined
      : freezeLayoutGeometrySnapshot(input.geometry)
  const compatible = (value: LayoutGeometryProvenance) =>
    sameProvenance(freezeLayoutGeometryProvenance(value), provenance)
  const geometryOK =
    geometry !== undefined &&
    compatible(geometry.provenance) &&
    geometry.nodes.length === positions.size &&
    geometry.nodes.every((node) => positions.get(node.key)?.id === node.id)
  const measured = geometryOK
    ? geometry!.nodes.map((node, index) => ({
        ...node,
        index,
        position: positions.get(node.key)!.position
      }))
    : undefined
  const boxes = measured?.map((node) => {
    const box = obstacleBounds(node)
    finite(
      box.left,
      box.top,
      box.right,
      box.bottom,
      box.right - box.left,
      box.bottom - box.top
    )
    const half = { x: node.size.width / 2, y: node.size.height / 2 }
    return { ...box, key: node.key, center: node.position, half }
  })
  let checks = 0,
    workLimitReached = false
  const take = () => {
    if (checks >= maxChecks) {
      workLimitReached = true
      return false
    }
    checks++
    return true
  }
  const rule = () => ({
    checked: 0,
    observedViolations: 0,
    examples: [] as LayoutDiagnosticExample[]
  })
  type MutableRule = ReturnType<typeof rule>
  const conflict = (
    value: MutableRule,
    ids: readonly GraphId[],
    labelId?: string
  ) => {
    value.observedViolations++
    if (value.examples.length < maxExamples)
      value.examples.push(
        Object.freeze({
          ids: Object.freeze([...ids]),
          ...(labelId === undefined ? {} : { labelId })
        })
      )
  }
  const finish = (
    value: MutableRule,
    complete: boolean,
    reason?: string
  ): LayoutDiagnosticRule =>
    Object.freeze({
      status:
        reason !== undefined
          ? 'unsupported'
          : value.observedViolations > 0
            ? 'conflicting'
            : complete
              ? 'satisfied'
              : 'unknown',
      complete,
      ...(reason === undefined ? {} : { reason }),
      checked: value.checked,
      observedViolations: value.observedViolations,
      violations: complete ? value.observedViolations : null,
      examples: Object.freeze(value.examples),
      examplesTruncated: value.observedViolations > value.examples.length
    })
  const displacement = (
    keys: readonly string[] | undefined
  ): LayoutDisplacementDiagnostic => {
    const value = rule(),
      distances: number[] = []
    let complete = true,
      reason: string | undefined
    if (keys === undefined || baseline === undefined) {
      complete = false
      reason = 'Explicit key scope and baseline required.'
    } else {
      if (
        new Set(keys).size !== keys.length ||
        keys.some((key) => typeof key !== 'string')
      )
        throw new TypeError('Diagnostic scopes require unique string keys.')
      if (
        keys.some(
          (key) =>
            !positions.has(key) ||
            baseline.get(key)?.id !== positions.get(key)?.id
        )
      ) {
        complete = false
        reason = 'Missing or mismatched baseline identity.'
      } else
        for (const key of keys) {
          if (!take()) {
            complete = false
            break
          }
          value.checked++
          const current = positions.get(key)!,
            previous = baseline.get(key)!
          const distance = Math.hypot(
            current.position.x - previous.position.x,
            current.position.y - previous.position.y
          )
          finite(distance)
          distances.push(distance)
          if (distance > 0) conflict(value, [current.id])
        }
    }
    distances.sort((a, b) => a - b)
    const observedMax =
        distances.length === 0 ? null : distances[distances.length - 1],
      middle = Math.floor(distances.length / 2)
    const observedMedian =
      distances.length === 0
        ? null
        : distances.length % 2
          ? distances[middle]
          : distances[middle - 1] / 2 + distances[middle] / 2
    return Object.freeze({
      ...finish(value, complete, reason),
      max: complete ? (observedMax ?? 0) : null,
      median: complete ? (observedMedian ?? 0) : null,
      observedMax,
      observedMedian
    })
  }
  const pins = displacement(input.hardPinKeys),
    unchanged = displacement(input.unchangedKeys)
  const boundsRule = rule()
  let boundsComplete = measured !== undefined
  if (measured)
    for (let i = 0; i < measured.length; i++) {
      if (!take()) {
        boundsComplete = false
        break
      }
      boundsRule.checked++
    }
  const boundsValue = boundsComplete ? boundsFromGeometryBoxes(measured!) : null
  if (boundsValue) finite(...Object.values(boundsValue))
  const bounds = Object.freeze({
    ...finish(
      boundsRule,
      boundsComplete,
      measured ? undefined : 'Complete current body measurements required.'
    ),
    value: boundsValue
  })
  const overlapRule = rule()
  let overlapComplete = boxes !== undefined,
    observedArea = 0
  if (boxes)
    outer: for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) {
        if (!take()) {
          overlapComplete = false
          break outer
        }
        overlapRule.checked++
        if (rectanglesOverlap(boxes[a], boxes[b])) {
          observedArea +=
            (Math.min(boxes[a].right, boxes[b].right) -
              Math.max(boxes[a].left, boxes[b].left)) *
            (Math.min(boxes[a].bottom, boxes[b].bottom) -
              Math.max(boxes[a].top, boxes[b].top))
          finite(observedArea)
          conflict(overlapRule, [measured![a].id, measured![b].id])
        }
      }
  const overlaps = Object.freeze({
    ...finish(
      overlapRule,
      overlapComplete,
      boxes ? undefined : 'Complete current body measurements required.'
    ),
    area: overlapComplete ? observedArea : null,
    observedArea
  })
  const edgeRule = rule()
  let edgeComplete = false,
    edgeReason: string | undefined
  const routes = input.routes
  if (!boxes || !routes || !compatible(routes.provenance))
    edgeReason = 'Current bodies and route provenance required.'
  else {
    const seen = new Set<string>(),
      ids = new Set<GraphId>()
    for (const { route, sourceKey, targetKey } of routes.items) {
      if (
        seen.has(route.key) ||
        ids.has(route.id) ||
        typeof route.key !== 'string'
      )
        throw new TypeError('Routes require unique IDs and string keys.')
      seen.add(route.key)
      ids.add(route.id)
      validateId(route.id)
      const source = positions.get(sourceKey),
        target = positions.get(targetKey)
      for (const point of route.points)
        validatePoint(point, 'Diagnostic route point')
      if (
        route.kind !== 'polyline' ||
        route.points.length < 2 ||
        !source ||
        !target ||
        !samePoint(route.points[0], source.position) ||
        !samePoint(route.points[route.points.length - 1], target.position) ||
        route.points
          .slice(1)
          .some(
            (point, i) =>
              (point.x !== route.points[i].x &&
                point.y !== route.points[i].y) ||
              samePoint(point, route.points[i])
          )
      )
        edgeReason =
          'Only current center-anchored nondegenerate orthogonal polylines supported.'
    }
    if (edgeReason === undefined) {
      edgeComplete = true
      const budget: RoutingBudget = {
        checks: 0,
        visited: 0,
        maxChecks: Number.MAX_SAFE_INTEGER,
        maxVisited: 0,
        maxGridPoints: 0,
        checkpoint: async () => {}
      }
      const nodesByKey = new Map(boxes.map((box) => [box.key, box]))
      outer: for (const { route, sourceKey, targetKey } of routes.items)
        for (let i = 1; i < route.points.length; i++)
          for (const box of boxes) {
            if (!take()) {
              edgeComplete = false
              break outer
            }
            edgeRule.checked++
            const skip = ownNodes(
              route.points,
              i,
              nodesByKey.get(sourceKey)!,
              nodesByKey.get(targetKey)!
            )
            if (
              !clearSegment(
                route.points[i - 1],
                route.points[i],
                [box],
                budget,
                skip
              )
            )
              conflict(edgeRule, [route.id, positions.get(box.key)!.id])
          }
    }
  }
  const edgeBody = finish(edgeRule, edgeComplete, edgeReason),
    labelRule = rule()
  let labelComplete = false,
    labelReason: string | undefined,
    observedPlaced = 0
  if (!geometryOK || !input.labels || !compatible(input.labels.provenance))
    labelReason = 'Current measured labels and placement provenance required.'
  else {
    const placements = new Map<string, LayoutLabelPlacement>()
    for (const label of input.labels.items) {
      if (typeof label.id !== 'string' || placements.has(label.id))
        throw new TypeError('Placements require unique string IDs.')
      validatePoint(label.center, 'Diagnostic label center')
      placements.set(label.id, label)
    }
    labelComplete = true
    for (const label of geometry!.labels) {
      if (!take()) {
        labelComplete = false
        break
      }
      labelRule.checked++
      const placement = placements.get(label.id)
      if (
        placement &&
        placement.ownerType === label.ownerType &&
        placement.ownerId === label.ownerId &&
        placement.ownerKey === label.ownerKey
      )
        observedPlaced++
      else conflict(labelRule, [label.ownerId], label.id)
    }
  }
  const labelCoverage = Object.freeze({
    ...finish(labelRule, labelComplete, labelReason),
    ratio: labelComplete
      ? geometry!.labels.length === 0
        ? 1
        : observedPlaced / geometry!.labels.length
      : null,
    observedPlaced
  })
  return Object.freeze({
    provenance,
    checks,
    workLimitReached,
    pins,
    unchanged,
    bounds,
    overlaps,
    edgeBody,
    labelCoverage
  })
}
function limit(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError('Diagnostic limits must be nonnegative safe integers.')
  return value
}
function indexPositions(
  items: readonly LayoutNodePosition[]
): Map<string, LayoutNodePosition> {
  const map = new Map<string, LayoutNodePosition>(),
    ids = new Set<GraphId>()
  for (const item of items) {
    validateId(item.id)
    if (typeof item.key !== 'string' || map.has(item.key) || ids.has(item.id))
      throw new TypeError('Positions require unique IDs and string keys.')
    validatePoint(item.position, 'Diagnostic position')
    map.set(item.key, item)
    ids.add(item.id)
  }
  return map
}
function validateId(id: GraphId): void {
  if (
    typeof id !== 'string' &&
    (typeof id !== 'number' || !Number.isFinite(id))
  )
    throw new TypeError('Diagnostic ID must be a string or finite number.')
}
function finite(...values: number[]): void {
  if (values.some((value) => !Number.isFinite(value)))
    throw new RangeError('Diagnostic arithmetic overflow.')
}
function samePoint(
  a: { x: number; y: number },
  b: { x: number; y: number }
): boolean {
  return a.x === b.x && a.y === b.y
}
function sameProvenance(
  a: LayoutGeometryProvenance,
  b: LayoutGeometryProvenance
): boolean {
  return (
    a.graphVersion === b.graphVersion &&
    a.styleRevision === b.styleRevision &&
    a.metricsRevision === b.metricsRevision &&
    a.view?.id === b.view?.id &&
    a.view?.version === b.view?.version
  )
}
