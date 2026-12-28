import type { GraphBounds, LayoutAdjacency } from '@graphspotlight/core'
import {
  createLayoutAbortError,
  isLayoutAbortError,
  type LayoutAbortReason
} from './abort-error.js'
import {
  applyComponentPacking,
  type ComponentPackingOptions
} from './component-packing.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  applyMeasuredNoOverlap,
  type MeasuredNoOverlapOptions
} from './no-overlap.js'
import type {
  GraphLayout,
  LayoutArtifactUpdate,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutGeometrySnapshot,
  LayoutLabelPlacement,
  LayoutNodePosition,
  LayoutResult,
  LayoutCapabilities,
  LayoutRunContext
} from './types.js'
import { runLayout } from './types.js'
import {
  boundsFromPoints,
  boundsFromGeometryBoxes,
  freezeLayoutResult,
  validatePoint
} from './utils.js'

export type PipelineConstraintKind = 'fixed' | 'movable' | 'regions' | 'ranks'
export interface LayoutPipelineConstraints {
  readonly fixedNodeKeys?: readonly string[]
  readonly controlledNodeKeys?: readonly string[]
  readonly movableNodeKeys?: readonly string[]
  readonly regions?: readonly {
    readonly nodeKeys: readonly string[]
    readonly bounds: GraphBounds
  }[]
  readonly ranks?: readonly {
    readonly before: string
    readonly after: string
    readonly axis: 'x' | 'y'
    readonly minimumDistance: number
  }[]
}
export interface LayoutPipelineContext extends LayoutRunContext {
  readonly candidateRevision: number
  readonly constraints: LayoutPipelineConstraints
  readonly edgeRoutes?: LayoutArtifactUpdate<LayoutEdgeRoute>
}
export interface LayoutPipelineStage<N = unknown, E = unknown> {
  readonly layout: GraphLayout<N, E>
  /** Explicit promise by the position solver; results are still verified. */
  readonly supportsConstraints?: readonly PipelineConstraintKind[]
}
export interface LayoutPipelineOptions<N = unknown, E = unknown> {
  readonly positions: LayoutPipelineStage<N, E>
  readonly repair?: Omit<MeasuredNoOverlapOptions, 'fixedNodeKeys'>
  readonly packing?: Omit<ComponentPackingOptions, 'fixedNodeKeys'>
  readonly routing?: GraphLayout<N, E>
  readonly labels?: GraphLayout<N, E>
  readonly constraints?: LayoutPipelineConstraints
}
export interface LayoutPipelineStageDiagnostic {
  readonly stage: string
  readonly candidateRevision: number
}
export interface LayoutPipelineResult extends LayoutResult {
  readonly pipeline: readonly LayoutPipelineStageDiagnostic[]
}

/**
 * Thrown when a stage of a layout pipeline fails. `stage` names it, `completed`
 * lists the finished stages and `cause` holds the original error.
 */
export class LayoutPipelineFailure extends Error {
  /** Set when the pipeline was stopped, so `isLayoutAbortError` matches. */
  readonly reason?: LayoutAbortReason
  constructor(
    readonly stage: string,
    readonly completed: readonly LayoutPipelineStageDiagnostic[],
    cause: unknown
  ) {
    super(
      `Layout pipeline ${stage}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause }
    )
    if (cause instanceof Error && cause.name === 'AbortError') {
      this.name = 'AbortError'
      this.reason = isLayoutAbortError(cause) ? cause.reason : 'cancelled'
    } else this.name = 'LayoutPipelineFailure'
  }
}

/** Pure opt-in composition; only its final result may be applied by the Engine. */
export class LayoutPipeline<N = unknown, E = unknown> implements GraphLayout<
  N,
  E
> {
  readonly name = 'pipeline'
  // Spelled out, because the inferred `groups?: true | undefined` is an error
  // in apps with `exactOptionalPropertyTypes`.
  readonly capabilities: Readonly<{
    abortSignal: true
    nodeGeometry: NonNullable<LayoutCapabilities['nodeGeometry']>
    edgeRoutes: boolean
    edgeRoutesByDefault?: true
    labelPlacements: boolean
    groups?: true
    labelRoom?: true
    previousPositions?: true
    measuresNodes?: true | 'sized'
  }>
  private readonly options: LayoutPipelineOptions<N, E>
  constructor(options: LayoutPipelineOptions<N, E>) {
    // Capture configuration so application mutation cannot change an active job.
    this.options = Object.freeze({
      ...options,
      positions: Object.freeze({
        ...options.positions,
        supportsConstraints:
          options.positions.supportsConstraints &&
          Object.freeze([...options.positions.supportsConstraints])
      }),
      constraints: copyConstraints(options.constraints),
      repair: options.repair && Object.freeze({ ...options.repair }),
      packing:
        options.packing &&
        Object.freeze({
          ...options.packing,
          origin:
            options.packing.origin &&
            Object.freeze({ ...options.packing.origin })
        })
    })
    this.capabilities = Object.freeze({
      abortSignal: true,
      nodeGeometry:
        options.repair || options.packing || options.routing || options.labels
          ? ('required' as const)
          : (options.positions.layout.capabilities?.nodeGeometry ??
            ('optional' as const)),
      edgeRoutes: !!options.routing,
      ...(options.routing && { edgeRoutesByDefault: true as const }),
      labelPlacements: !!options.labels,
      ...(options.positions.layout.capabilities?.groups && {
        groups: true as const
      }),
      ...(options.positions.layout.capabilities?.labelRoom && {
        labelRoom: true as const
      }),
      ...(options.positions.layout.capabilities?.previousPositions && {
        previousPositions: true as const
      }),
      ...(options.positions.layout.capabilities?.measuresNodes && {
        measuresNodes: options.positions.layout.capabilities.measuresNodes
      })
    })
  }
  async run(
    input: LayoutInput<N, E>,
    context: LayoutRunContext = {}
  ): Promise<LayoutPipelineResult> {
    const completed: LayoutPipelineStageDiagnostic[] = []
    let stage = 'preflight'
    let revision = 0
    try {
      context = Object.freeze({
        ...context,
        output: context.output && Object.freeze({ ...context.output })
      })
      input = snapshotWithPositions(
        input,
        input.nodes
          .filter((n) => n.position !== null)
          .map((n) => ({ id: n.id, key: n.key, position: n.position! })),
        false
      )
      const check = () => {
        if (context.signal?.aborted)
          throw createLayoutAbortError('Cancelled.', 'cancelled')
      }
      check()
      const options = this.options
      const constraints = options.constraints!
      const fixed = preflight(input, options, constraints, context)
      const geometry =
        context.geometry && freezeLayoutGeometrySnapshot(context.geometry)
      if (geometry) validateGeometryOwners(input, geometry)
      if (
        geometry &&
        (geometry.provenance.graphVersion !== input.version ||
          geometry.provenance.view?.id !== input.view?.id ||
          geometry.provenance.view?.version !== input.view?.version)
      )
        throw new Error('Geometry does not match input graph/view.')
      let candidate = snapshotWithPositions(
        input,
        input.nodes
          .filter((n) => n.position !== null)
          .map((n) => ({ id: n.id, key: n.key, position: n.position! })),
        false,
        geometry
      )
      let routes: LayoutArtifactUpdate<LayoutEdgeRoute> | undefined
      let labels: LayoutArtifactUpdate<LayoutLabelPlacement> | undefined
      const stageContext = (
        output: LayoutRunContext['output']
      ): LayoutPipelineContext =>
        Object.freeze({
          geometry,
          ...(context.groups && { groups: context.groups }),
          ...(context.labelSizes && { labelSizes: context.labelSizes }),
          ...(context.previousPositions && {
            previousPositions: context.previousPositions
          }),
          ...(context.closedGroups && { closedGroups: context.closedGroups }),
          signal: context.signal,
          output,
          candidateRevision: revision,
          constraints,
          edgeRoutes: routes
        })
      const acceptPositions = (result: LayoutResult) => {
        validateBounds(result.bounds)
        validateProvenance(result, geometry?.provenance)
        if (
          result.edgeRoutes !== undefined ||
          result.labelPlacements !== undefined
        )
          throw new Error('Position stages cannot emit artifacts.')
        const positions = resolvePositions(candidate, result.positions)
        verifyConstraints(input, positions, constraints, fixed)
        candidate = snapshotWithPositions(input, positions, true, geometry)
        revision++
        routes = undefined
        labels = undefined
      }
      const done = () =>
        completed.push(Object.freeze({ stage, candidateRevision: revision }))
      stage = 'positions'
      const positioned = await runLayout(
        options.positions.layout,
        candidate,
        stageContext({ edgeRoutes: 'ignore', labelPlacements: 'ignore' })
      )
      check()
      acceptPositions(positioned)
      done()
      if (options.repair) {
        stage = 'repair'
        check()
        const repaired = applyMeasuredNoOverlap(
          candidate,
          positionsResult(candidate),
          geometry!,
          { ...options.repair, fixedNodeKeys: [...fixed] }
        )
        if (repaired.diagnostics.status !== 'separated')
          throw new Error(repaired.diagnostics.status)
        acceptPositions(repaired.result)
        done()
      }
      if (options.packing) {
        stage = 'packing'
        check()
        const packed = applyComponentPacking(
          candidate,
          positionsResult(candidate),
          geometry!,
          { ...options.packing, fixedNodeKeys: [...fixed] }
        )
        if (packed.diagnostics.status !== 'packed')
          throw new Error(packed.diagnostics.status)
        acceptPositions(packed.result)
        done()
      }
      if (options.routing && context.output?.edgeRoutes !== 'ignore') {
        stage = 'routing'
        check()
        const result = await options.routing.run(
          snapshotWithPositions(
            input,
            positionsResult(candidate).positions,
            true,
            geometry
          ),
          stageContext({ edgeRoutes: 'required', labelPlacements: 'ignore' })
        )
        check()
        validateBounds(result.bounds)
        validateProvenance(result, geometry?.provenance)
        if (result.positions.length || result.labelPlacements !== undefined)
          throw new Error('Routing must only update routes.')
        routes = validateRoutes(candidate, result.edgeRoutes)
        labels = undefined
        revision++
        done()
      }
      if (options.labels && context.output?.labelPlacements !== 'ignore') {
        stage = 'labels'
        check()
        const result = await options.labels.run(
          snapshotWithPositions(
            input,
            positionsResult(candidate).positions,
            true,
            geometry
          ),
          stageContext({ edgeRoutes: 'ignore', labelPlacements: 'required' })
        )
        check()
        validateBounds(result.bounds)
        validateProvenance(result, geometry?.provenance)
        if (result.positions.length || result.edgeRoutes !== undefined)
          throw new Error('Labels must only update placements.')
        labels = validateLabels(geometry!, result.labelPlacements)
        done()
      }
      check()
      return Object.freeze({
        ...freezeLayoutResult(
          positionsResult(candidate).positions,
          candidate.bounds,
          geometry?.provenance
        ),
        ...(routes && { edgeRoutes: routes }),
        ...(labels && { labelPlacements: labels }),
        pipeline: Object.freeze([...completed])
      })
    } catch (error) {
      throw new LayoutPipelineFailure(
        stage,
        Object.freeze([...completed]),
        error
      )
    }
  }
}

/**
 * Creates a layout that runs several stages, such as positioning, repair and
 * edge routing, and returns one final result.
 */
export function createLayoutPipeline<N = unknown, E = unknown>(
  options: LayoutPipelineOptions<N, E>
): LayoutPipeline<N, E> {
  return new LayoutPipeline(options)
}

function copyConstraints(
  c: LayoutPipelineConstraints = {}
): LayoutPipelineConstraints {
  return Object.freeze({
    fixedNodeKeys: c.fixedNodeKeys && Object.freeze([...c.fixedNodeKeys]),
    controlledNodeKeys:
      c.controlledNodeKeys && Object.freeze([...c.controlledNodeKeys]),
    movableNodeKeys: c.movableNodeKeys && Object.freeze([...c.movableNodeKeys]),
    regions:
      c.regions &&
      Object.freeze(
        c.regions.map((r) =>
          Object.freeze({
            nodeKeys: Object.freeze([...r.nodeKeys]),
            bounds: Object.freeze({ ...r.bounds })
          })
        )
      ),
    ranks: c.ranks && Object.freeze(c.ranks.map((r) => Object.freeze({ ...r })))
  })
}
function preflight<N, E>(
  input: LayoutInput<N, E>,
  o: LayoutPipelineOptions<N, E>,
  c: LayoutPipelineConstraints,
  context: LayoutRunContext
): Set<string> {
  const active = new Set(input.nodes.map((n) => n.key))
  const keys = (items: readonly string[] = []) => {
    const seen = new Set<string>()
    for (const key of items) {
      if (!active.has(key) || seen.has(key))
        throw new Error('Constraint keys must be unique and active.')
      seen.add(key)
    }
  }
  keys(c.fixedNodeKeys)
  keys(c.controlledNodeKeys)
  keys(c.movableNodeKeys)
  const kinds: PipelineConstraintKind[] = []
  if (c.fixedNodeKeys?.length || c.controlledNodeKeys?.length)
    kinds.push('fixed')
  if (c.movableNodeKeys) kinds.push('movable')
  if (c.regions?.length) kinds.push('regions')
  if (c.ranks?.length) kinds.push('ranks')
  for (const kind of kinds)
    if (!o.positions.supportsConstraints?.includes(kind))
      throw new Error(`Position stage does not support ${kind} constraints.`)
  if ((o.repair || o.packing) && (c.regions?.length || c.ranks?.length))
    throw new Error('Repair/packing do not support region/rank constraints.')
  for (const r of c.regions ?? []) {
    keys(r.nodeKeys)
    validatePoint({ x: r.bounds.minX, y: r.bounds.minY }, 'Region')
    validatePoint({ x: r.bounds.maxX, y: r.bounds.maxY }, 'Region')
    if (r.bounds.minX > r.bounds.maxX || r.bounds.minY > r.bounds.maxY)
      throw new Error('Invalid region.')
  }
  for (const r of c.ranks ?? [])
    if (
      !active.has(r.before) ||
      !active.has(r.after) ||
      !['x', 'y'].includes(r.axis) ||
      !Number.isFinite(r.minimumDistance) ||
      r.minimumDistance < 0
    )
      throw new Error('Invalid rank constraint.')
  const fixed = new Set([
    ...(c.fixedNodeKeys ?? []),
    ...(c.controlledNodeKeys ?? [])
  ])
  if (c.movableNodeKeys)
    for (const n of input.nodes)
      if (!c.movableNodeKeys.includes(n.key)) fixed.add(n.key)
  for (const n of input.nodes)
    if (fixed.has(n.key) && n.position === null)
      throw new Error('Fixed nodes require existing positions.')
  if (
    (o.repair ||
      o.packing ||
      o.routing ||
      o.labels ||
      o.positions.layout.capabilities?.nodeGeometry === 'required') &&
    !context.geometry
  )
    throw new Error('Pipeline requires geometry.')
  if (
    (o.repair || o.packing) &&
    context.geometry?.nodes.length !== input.nodes.length
  )
    throw new Error('Measured postprocessing requires complete geometry.')
  if (o.routing && !o.routing.capabilities?.edgeRoutes)
    throw new Error('Routing stage must declare route support.')
  if (o.labels && !o.labels.capabilities?.labelPlacements)
    throw new Error('Label stage must declare label support.')
  if (context.output?.edgeRoutes === 'required' && !o.routing)
    throw new Error('Required routing stage missing.')
  if (context.output?.labelPlacements === 'required' && !o.labels)
    throw new Error('Required label stage missing.')
  return fixed
}
function resolvePositions<N, E>(
  input: LayoutInput<N, E>,
  patch: readonly LayoutNodePosition[]
): readonly LayoutNodePosition[] {
  const map = new Map(input.nodes.map((n) => [n.key, n.position]))
  const nodes = new Map(input.nodes.map((n) => [n.key, n]))
  const seen = new Set<string>()
  for (const p of patch) {
    if (nodes.get(p.key)?.id !== p.id || !nodes.has(p.key) || seen.has(p.key))
      throw new Error('Invalid or duplicate position identity.')
    validatePoint(p.position, 'Candidate position')
    seen.add(p.key)
    map.set(p.key, Object.freeze({ ...p.position }))
  }
  return input.nodes.map((n) => {
    const p = map.get(n.key)
    if (!p) throw new Error('Candidate missing active position.')
    validatePoint(p, 'Candidate position')
    return Object.freeze({
      id: n.id,
      key: n.key,
      position: Object.freeze({ ...p })
    })
  })
}
function snapshotWithPositions<N, E>(
  input: LayoutInput<N, E>,
  positions: readonly LayoutNodePosition[],
  complete: boolean,
  geometry?: LayoutGeometrySnapshot
): LayoutInput<N, E> {
  const map = new Map(positions.map((p) => [p.key, p.position]))
  const measured = new Map(geometry?.nodes.map((n) => [n.key, n]))
  const bounds = geometry
    ? boundsFromGeometryBoxes(
        positions.map((p) => ({
          position: p.position,
          size: measured.get(p.key)?.size ?? { width: 0, height: 0 },
          padding: measured.get(p.key)?.padding ?? {
            left: 0,
            right: 0,
            top: 0,
            bottom: 0
          }
        }))
      )
    : boundsFromPoints(positions.map((p) => p.position))
  if (bounds && !Number.isFinite(bounds.width + bounds.height))
    throw new Error('Candidate bounds overflow.')
  return Object.freeze({
    ...input,
    ...(input.view && { view: Object.freeze({ ...input.view }) }),
    ...('adjacency' in input && { adjacency: copyAdjacency(input.adjacency) }),
    edges: Object.freeze(
      input.edges.map((e) =>
        Object.freeze({ ...e, attributes: Object.freeze({ ...e.attributes }) })
      )
    ),
    nodes: Object.freeze(
      input.nodes.map((n) =>
        Object.freeze({
          ...n,
          attributes: Object.freeze({ ...n.attributes }),
          position: map.has(n.key)
            ? Object.freeze({ ...map.get(n.key)! })
            : null,
          needsLayout: complete ? false : n.needsLayout
        })
      )
    ),
    bounds
  })
}
function positionsResult<N, E>(input: LayoutInput<N, E>): LayoutResult {
  return {
    positions: input.nodes.map((n) => ({
      id: n.id,
      key: n.key,
      position: n.position!
    })),
    bounds: input.bounds
  }
}
function verifyConstraints<N, E>(
  input: LayoutInput<N, E>,
  positions: readonly LayoutNodePosition[],
  c: LayoutPipelineConstraints,
  fixed: Set<string>
): void {
  const map = new Map(positions.map((p) => [p.key, p.position]))
  for (const n of input.nodes)
    if (
      fixed.has(n.key) &&
      (!Object.is(n.position?.x, map.get(n.key)!.x) ||
        !Object.is(n.position?.y, map.get(n.key)!.y))
    )
      throw new Error(`Fixed/controlled node moved: ${n.key}`)
  for (const r of c.regions ?? [])
    for (const key of r.nodeKeys) {
      const p = map.get(key)!
      if (
        p.x < r.bounds.minX ||
        p.x > r.bounds.maxX ||
        p.y < r.bounds.minY ||
        p.y > r.bounds.maxY
      )
        throw new Error(`Region violated: ${key}`)
    }
  for (const r of c.ranks ?? [])
    if (
      map.get(r.after)![r.axis] - map.get(r.before)![r.axis] <
      r.minimumDistance
    )
      throw new Error('Rank constraint violated.')
}
function validateProvenance(
  result: LayoutResult,
  expected: LayoutResult['provenance']
): void {
  const p = result.provenance
  if (
    p &&
    (!expected ||
      p.graphVersion !== expected.graphVersion ||
      p.view?.id !== expected.view?.id ||
      p.view?.version !== expected.view?.version ||
      p.styleRevision !== expected.styleRevision ||
      p.metricsRevision !== expected.metricsRevision)
  )
    throw new Error('Stage provenance mismatch.')
}
function validateRoutes<N, E>(
  input: LayoutInput<N, E>,
  update: LayoutResult['edgeRoutes']
): LayoutArtifactUpdate<LayoutEdgeRoute> {
  if (!update) throw new Error('Route stage omitted required update.')
  if (update.mode === 'clear') return Object.freeze({ mode: 'clear' })
  if (update.mode !== 'replace') throw new Error('Invalid route update.')
  const edges = new Map(input.edges.map((e) => [e.key, e]))
  const nodes = new Map(input.nodes.map((n) => [n.key, n.position!]))
  const seen = new Set<string>()
  const items = update.items.map((r) => {
    const e = edges.get(r.key)
    if (
      !e ||
      e.id !== r.id ||
      seen.has(r.key) ||
      r.kind !== 'polyline' ||
      r.points.length < 2
    )
      throw new Error('Invalid route identity/shape.')
    seen.add(r.key)
    const points = r.points.map((p) => {
      validatePoint(p, 'Route')
      return Object.freeze({ ...p })
    })
    let length = 0
    for (let i = 1; i < points.length; i++)
      length += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y
      )
    if (!Number.isFinite(length))
      throw new Error('Route length must remain finite.')
    const first = points[0],
      last = points[points.length - 1],
      source = nodes.get(e.sourceKey)!,
      target = nodes.get(e.targetKey)!
    if (
      first.x !== source.x ||
      first.y !== source.y ||
      last.x !== target.x ||
      last.y !== target.y ||
      (e.sourceKey === e.targetKey &&
        points.every((p) => p.x === first.x && p.y === first.y))
    )
      throw new Error('Route endpoints do not match candidate.')
    return Object.freeze({ ...r, points: Object.freeze(points) })
  })
  return Object.freeze({ mode: 'replace', items: Object.freeze(items) })
}
function validateLabels(
  geometry: NonNullable<LayoutRunContext['geometry']>,
  update: LayoutResult['labelPlacements']
): LayoutArtifactUpdate<LayoutLabelPlacement> {
  if (!update) throw new Error('Label stage omitted required update.')
  if (update.mode === 'clear') return Object.freeze({ mode: 'clear' })
  if (update.mode !== 'replace') throw new Error('Invalid label update.')
  const measured = new Map(geometry.labels.map((l) => [l.id, l]))
  const seen = new Set<string>()
  const items = update.items.map((l) => {
    const m = measured.get(l.id)
    if (
      !m ||
      seen.has(l.id) ||
      m.ownerId !== l.ownerId ||
      m.ownerKey !== l.ownerKey ||
      m.ownerType !== l.ownerType
    )
      throw new Error('Invalid label ownership.')
    seen.add(l.id)
    validatePoint(l.center, 'Label')
    return Object.freeze({ ...l, center: Object.freeze({ ...l.center }) })
  })
  return Object.freeze({ mode: 'replace', items: Object.freeze(items) })
}

function validateBounds(bounds: GraphBounds | null): void {
  if (bounds === null) return
  if (
    !bounds ||
    ![
      bounds.minX,
      bounds.minY,
      bounds.maxX,
      bounds.maxY,
      bounds.width,
      bounds.height
    ].every(Number.isFinite) ||
    bounds.minX > bounds.maxX ||
    bounds.minY > bounds.maxY ||
    bounds.width !== bounds.maxX - bounds.minX ||
    bounds.height !== bounds.maxY - bounds.minY
  )
    throw new Error('Invalid stage bounds.')
}
function validateGeometryOwners<N, E>(
  input: LayoutInput<N, E>,
  geometry: NonNullable<LayoutRunContext['geometry']>
): void {
  const nodes = new Map(input.nodes.map((n) => [n.key, n]))
  const edges = new Map(input.edges.map((e) => [e.key, e]))
  for (const n of geometry.nodes)
    if (nodes.get(n.key)?.id !== n.id || !nodes.has(n.key))
      throw new Error('Geometry references unknown node.')
  for (const l of geometry.labels) {
    const owner =
      l.ownerType === 'node' ? nodes.get(l.ownerKey) : edges.get(l.ownerKey)
    if (!owner || owner.id !== l.ownerId)
      throw new Error('Geometry references unknown label owner.')
  }
}

/** Same cloneable ReadonlyMap convention as public Core snapshots. */
function copyAdjacency(adjacency: LayoutAdjacency): LayoutAdjacency {
  const copy = (map: ReadonlyMap<string, readonly string[]>) =>
    Object.freeze(
      new Map(
        [...map].map(([key, values]) => [key, Object.freeze([...values])])
      )
    )
  return Object.freeze({
    outgoing: copy(adjacency.outgoing),
    incoming: copy(adjacency.incoming),
    incident: copy(adjacency.incident)
  })
}
