import type {
  GraphBatchMutationResult,
  GraphBatchOperation,
  GraphId,
  GraphStore,
  Point
} from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'

/**
 * Arrange selected source nodes along one world axis.
 *
 * @experimental
 */
export type NodeArrangementRequest = {
  readonly nodeIds: readonly GraphId[]
  /** Other selected nodes to keep in place. IDs outside the selection are ignored. */
  readonly fixedNodeIds?: readonly GraphId[]
  readonly axis: 'x' | 'y'
} & (
  | {
      readonly kind: 'align'
      /** A selected node that stays in place. */
      readonly anchorId: GraphId
      /** Use the left edge on x, the top edge on y, or align centers. */
      readonly align: 'start' | 'center'
    }
  | { readonly kind: 'distribute' }
)

/** @experimental */
export interface NodeArrangementPlan {
  readonly baseVersion: number
  /** Position changes only, in world coordinates. Empty for an already satisfied arrangement. */
  readonly operations: readonly Extract<
    GraphBatchOperation,
    { type: 'update-node-position' }
  >[]
  /** World-space information for an optional host guide. */
  readonly guide: {
    readonly axis: 'x' | 'y'
  } & (
    | { readonly kind: 'align'; readonly coordinate: number }
    | { readonly kind: 'distribute'; readonly gap: number }
  )
}

/** @experimental */
export interface NodeArrangementFailure {
  readonly ok: false
  readonly reason:
    | 'insufficient-selection'
    | 'invalid-anchor'
    | 'missing-geometry'
    | 'overlap'
    | 'fixed-spacing'
    | 'stale'
    | 'busy'
  readonly message: string
}

interface Body {
  readonly id: GraphId
  readonly key: string
  readonly center: Point
  readonly width: number
  readonly height: number
  readonly fixed: boolean
}
type Axis = NodeArrangementRequest['axis']
const halfExtent = (body: Body, axis: Axis) =>
  (axis === 'x' ? body.width : body.height) / 2
const start = (body: Body, axis: Axis) =>
  body.center[axis] - halfExtent(body, axis)
const end = (body: Body, axis: Axis) =>
  body.center[axis] + halfExtent(body, axis)
const compareStarts = (a: Body, b: Body, axis: Axis) =>
  a.center[axis] - b.center[axis] - (halfExtent(a, axis) - halfExtent(b, axis))
const near = (a: number, b: number, scale: number) =>
  Number.isFinite(a - b) &&
  Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(1, scale)
const fail = (
  reason: NodeArrangementFailure['reason'],
  message: string
): NodeArrangementFailure => ({ ok: false, reason, message })

const guards = new WeakMap<NodeArrangementPlan, (store: object) => boolean>()

/** Internal shared validation for store and history commits. */
export function arrangementIsCurrent<N, E>(
  store: GraphStore<N, E>,
  plan: NodeArrangementPlan
): boolean {
  return guards.get(plan)?.(store) ?? false
}

function readGeometry<N, E>(engine: GraphEngine<N, E>) {
  const viewState = engine.getViewState()
  if (viewState.status !== 'current') return null
  const view = viewState.snapshot
  const geometry = engine.createLayoutGeometry()
  return {
    sizes: new Map(geometry.nodes.map((node) => [node.key, node.size])),
    sourceKeys: new Set(
      view.provenance.nodes
        .filter((node) => node.kind === 'source')
        .map((node) => node.visibleKey)
    ),
    version: view.sourceVersion
  }
}

/**
 * Plan one alignment or equal edge-to-edge distribution against current body geometry.
 *
 * @experimental
 */
export function planNodeArrangement<N, E>(
  engine: GraphEngine<N, E>,
  request: NodeArrangementRequest
):
  | { readonly ok: true; readonly plan: NodeArrangementPlan }
  | NodeArrangementFailure {
  const { axis, kind } = request
  const baseVersion = engine.store.getVersion()
  const keys = new Set(request.nodeIds.map(String))
  if (keys.size < (kind === 'align' ? 2 : 3))
    return fail(
      'insufficient-selection',
      kind === 'align'
        ? 'Select at least two nodes.'
        : 'Select at least three nodes.'
    )

  const anchor = kind === 'align' ? String(request.anchorId) : undefined
  if (anchor !== undefined && !keys.has(anchor))
    return fail('invalid-anchor', 'The alignment anchor must be selected.')

  const fixed = new Set(request.fixedNodeIds?.map(String))
  const isFixed = (key: string, id: GraphId) =>
    key === anchor || fixed.has(key) || !engine.canDragNode(id)
  const geometry = readGeometry(engine)
  if (
    geometry?.version !== baseVersion ||
    engine.store.getVersion() !== baseVersion
  )
    return fail(
      'stale',
      'The source graph changed while reading node geometry.'
    )

  const bodies: Body[] = []
  for (const key of keys) {
    const node = engine.store.getNode(key)
    const size = geometry.sizes.get(key)
    if (
      !node?.position ||
      !geometry.sourceKeys.has(key) ||
      !size ||
      size.width <= 0 ||
      size.height <= 0
    )
      return fail(
        'missing-geometry',
        `Node ${key} needs a visible source position and positive body dimensions.`
      )

    const body: Body = {
      id: node.id,
      key,
      center: node.position,
      width: size.width,
      height: size.height,
      fixed: isFixed(key, node.id)
    }
    if (
      ![
        start(body, 'x'),
        end(body, 'x'),
        start(body, 'y'),
        end(body, 'y')
      ].every(Number.isFinite)
    )
      return fail(
        'missing-geometry',
        `Node ${key} has non-finite world bounds.`
      )
    bodies.push(body)
  }

  const centers = new Map<string, number>()
  let guide: NodeArrangementPlan['guide']
  if (kind === 'align') {
    const reference = bodies.find((body) => body.key === anchor)!
    const origin = reference.center[axis]
    const referenceHalf = halfExtent(reference, axis)
    const coordinate =
      request.align === 'center' ? origin : origin - referenceHalf
    for (const body of bodies) {
      if (body.fixed) continue
      const half = halfExtent(body, axis)
      const offset = request.align === 'center' ? 0 : half - referenceHalf
      const target = origin + offset
      if (
        body.center[axis] !== target &&
        !near(body.center[axis] - origin, offset, Math.max(half, referenceHalf))
      )
        centers.set(body.key, target)
    }
    if (alignmentOverlaps(bodies, axis, centers))
      return fail(
        'overlap',
        'Alignment would leave a moved node overlapping another selected node.'
      )
    guide = { kind, axis, coordinate }
  } else {
    bodies.sort((left, right) => {
      const difference = compareStarts(left, right, axis)
      return difference || (left.key < right.key ? -1 : 1)
    })
    const first = bodies[0]
    const last = bodies[bodies.length - 1]
    const inner = bodies.slice(1, -1)
    const origin = first.center[axis]
    const endpointSpace = halfExtent(first, axis) + halfExtent(last, axis)
    const available = last.center[axis] - origin - endpointSpace
    const occupied = inner.reduce(
      (total, body) => total + 2 * halfExtent(body, axis),
      0
    )
    const gap = near(
      available,
      occupied,
      Math.max(Math.abs(available), occupied)
    )
      ? 0
      : (available - occupied) / (bodies.length - 1)
    if (!Number.isFinite(gap))
      return fail(
        'missing-geometry',
        'The selection exceeds the finite world range.'
      )
    if (gap < 0)
      return fail(
        'overlap',
        'The selected bodies do not fit between the two endpoints.'
      )

    // Keep the gaps and offsets local until writing a world center.
    let cursor = halfExtent(first, axis)
    for (const body of inner) {
      const half = halfExtent(body, axis)
      const offset = cursor + gap + half
      const target = origin + offset
      if (
        body.center[axis] !== target &&
        !near(body.center[axis] - origin, offset, Math.max(gap, half))
      ) {
        if (body.fixed)
          return fail(
            'fixed-spacing',
            'A fixed interior node prevents equal spacing.'
          )
        centers.set(body.key, target)
      }
      cursor = offset + half
    }
    guide = { kind, axis, gap }
  }

  const operations: NodeArrangementPlan['operations'][number][] = []
  for (const body of bodies) {
    const coordinate = centers.get(body.key)
    if (coordinate === undefined) continue
    if (
      !Number.isFinite(coordinate + halfExtent(body, axis)) ||
      !Number.isFinite(coordinate - halfExtent(body, axis))
    )
      return fail(
        'missing-geometry',
        'The arrangement exceeds the finite world range.'
      )
    operations.push(
      Object.freeze({
        type: 'update-node-position',
        id: body.id,
        position: Object.freeze({ ...body.center, [axis]: coordinate })
      })
    )
  }
  const plan: NodeArrangementPlan = Object.freeze({
    baseVersion,
    operations: Object.freeze(operations),
    guide: Object.freeze(guide)
  })
  guards.set(plan, (store) => {
    if (
      store !== engine.store ||
      engine.store.getVersion() !== baseVersion ||
      engine.getDiagnostics().runtime.destroyed
    )
      return false
    const current = readGeometry(engine)
    return (
      current?.version === baseVersion &&
      engine.store.getVersion() === baseVersion &&
      bodies.every((body) => {
        const size = current.sizes.get(body.key)
        return (
          current.sourceKeys.has(body.key) &&
          size?.width === body.width &&
          size.height === body.height &&
          body.fixed === isFixed(body.key, body.id)
        )
      })
    )
  })
  return { ok: true, plan }
}

/** Compare the projected intervals in local units, including roundoff at contact. */
const positiveOverlap = (centerDelta: number, totalHalfExtent: number) =>
  totalHalfExtent - Math.abs(centerDelta) > 4 * Number.EPSILON * totalHalfExtent

function alignmentOverlaps(
  bodies: readonly Body[],
  axis: Axis,
  centers: ReadonlyMap<string, number>
): boolean {
  if (centers.size === 0) return false
  const other = axis === 'x' ? 'y' : 'x'
  const ordered = [...bodies].sort((a, b) => compareStarts(a, b, other))
  for (const [index, a] of ordered.entries()) {
    const movedA = centers.get(a.key)
    const centerA = movedA ?? a.center[axis]
    const halfA = halfExtent(a, axis)
    const otherHalfA = halfExtent(a, other)
    for (let next = index + 1; next < ordered.length; next++) {
      const b = ordered[next]
      const delta = b.center[other] - a.center[other]
      const combined = otherHalfA + halfExtent(b, other)
      if (delta >= combined) break
      const movedB = centers.get(b.key)
      if (movedA === undefined && movedB === undefined) continue
      const centerB = movedB ?? b.center[axis]
      if (
        positiveOverlap(delta, combined) &&
        positiveOverlap(centerB - centerA, halfA + halfExtent(b, axis))
      )
        return true
    }
  }
  return false
}

/**
 * Commit a current plan as one atomic batch without recording history.
 *
 * @experimental
 */
export function commitNodeArrangement<N, E>(
  store: GraphStore<N, E>,
  plan: NodeArrangementPlan
):
  | { readonly ok: true; readonly result: GraphBatchMutationResult }
  | NodeArrangementFailure {
  if (!arrangementIsCurrent(store, plan))
    return fail(
      'stale',
      'The source graph, measured geometry or node pins changed after planning.'
    )
  return {
    ok: true,
    result: store.applyBatch(plan.operations, {
      id: `graphora-editing:${plan.guide.kind}-nodes`
    })
  }
}
