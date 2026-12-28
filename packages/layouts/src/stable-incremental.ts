import type { GraphId, Point } from '@graphspotlight/core'
import type { LayoutAbortReason } from './abort-error.js'
import {
  diagnoseLayout,
  type LayoutDisplacementDiagnostic
} from './diagnostics.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  createIncrementalLayout,
  type IncrementalLayoutOptions
} from './incremental.js'
import {
  boundsFromGeometryBoxes,
  freezeLayoutResult,
  validatePoint
} from './utils.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult,
  LayoutRunContext,
  LayoutViewIdentity
} from './types.js'

export interface StableIncrementalBaseline {
  readonly positions: readonly LayoutNodePosition[]
  readonly view?: LayoutViewIdentity
}
export interface StableIncrementalLimits {
  readonly nodes?: number
  readonly edges?: number
  readonly movableNodes?: number
}
export interface StableIncrementalLayoutOptions extends IncrementalLayoutOptions {
  readonly maxDisplacement?: number
  readonly allowedAxes?: 'xy' | 'x' | 'y' | 'none'
  readonly baseline?: StableIncrementalBaseline
  readonly limits?: StableIncrementalLimits
}
export interface StableIncrementalReport {
  readonly status:
    | 'unrun'
    | 'running'
    | 'completed'
    | 'conflict'
    | 'limited'
    | 'cancelled'
    | 'error'
  readonly reason: string | null
  readonly baselineScope: 'job' | 'retained'
  readonly movableCount: number
  readonly positionedMovableCount: number
  readonly newlyPositionedCount: number
  readonly iterationBudget: number
  /** null means the owned solver did not finish. */
  readonly iterationsCompleted: number | null
  readonly budgetEnded: boolean
  readonly verificationChecks: number
  readonly regionGeometry: 'measured' | 'fallback'
  /** Positioned actually movable nodes only; violations counts moved nodes. */
  readonly displacement: LayoutDisplacementDiagnostic | null
  readonly conflictKeys: readonly string[]
}

/**
 * Thrown when a stable incremental layout cannot meet its limits. `report` says
 * why.
 */
export class StableIncrementalFailure extends Error {
  /** Set when the run was stopped, so `isLayoutAbortError` matches. */
  readonly reason?: LayoutAbortReason
  constructor(
    readonly report: StableIncrementalReport,
    abortReason?: LayoutAbortReason
  ) {
    super(`Stable incremental ${report.status}: ${report.reason}.`)
    if (abortReason) {
      this.name = 'AbortError'
      this.reason = abortReason
    } else this.name = 'StableIncrementalFailure'
  }
}
export const DEFAULT_STABLE_INCREMENTAL_LIMITS = Object.freeze({
  nodes: 2000,
  edges: 6000,
  movableNodes: 256
})
const exact = (a: Point, b: Point) => Object.is(a.x, b.x) && Object.is(a.y, b.y)
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function compareId(a: GraphId, b: GraphId): number {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1
  return typeof a === 'number' ? a - (b as number) : compare(a, b as string)
}
const order = (
  a: { id: GraphId; key: string },
  b: { id: GraphId; key: string }
) => compareId(a.id, b.id) || compare(a.key, b.key)

/** Opt-in bounded composition: no global transform or retained graph/history. */
export class StableIncrementalLayout<
  N = unknown,
  E = unknown
> implements GraphLayout<N, E> {
  readonly name = 'stable-incremental'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    abortSignal: true
  })
  private readonly options: StableIncrementalLayoutOptions
  private readonly limits: {
    -readonly [K in keyof Required<StableIncrementalLimits>]: number
  }
  private generation = 0
  /** Why the previous run ended early. */
  private stopReason: LayoutAbortReason = 'cancelled'
  private disposed = false
  private active: ReturnType<typeof createIncrementalLayout<N, E>> | null = null
  private report: StableIncrementalReport
  constructor(options: StableIncrementalLayoutOptions = {}) {
    this.limits = { ...DEFAULT_STABLE_INCREMENTAL_LIMITS }
    for (const name of Object.keys(options.limits ?? {})) {
      if (!Object.hasOwn(this.limits, name))
        throw new TypeError(
          `Unknown stable limit ${JSON.stringify(name)}. Allowed: ${Object.keys(this.limits).join(', ')}.`
        )
      const key = name as keyof StableIncrementalLimits,
        value = options.limits![key]!
      if (!Number.isSafeInteger(value) || value < 0 || value > this.limits[key])
        throw new RangeError('Invalid stable limit.')
      this.limits[key] = value
    }
    const keys = (values: readonly string[] | undefined) => {
      if (values === undefined) return undefined
      if (
        !Array.isArray(values) ||
        values.length > this.limits.nodes ||
        values.some((key) => typeof key !== 'string' || key.length > 4096)
      )
        throw new RangeError('Stable key capacity exceeded or invalid key.')
      return Object.freeze([...values])
    }
    const iterations = options.iterations ?? 48
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 256)
      throw new RangeError('Stable iterations must be between 1 and 256.')
    if (
      options.maxDisplacement !== undefined &&
      (!Number.isFinite(options.maxDisplacement) || options.maxDisplacement < 0)
    )
      throw new RangeError('Invalid maximum displacement.')
    if (
      options.allowedAxes !== undefined &&
      !['xy', 'x', 'y', 'none'].includes(options.allowedAxes)
    )
      throw new TypeError('Invalid allowed axes.')
    if ((options.regions?.length ?? 0) > this.limits.nodes)
      throw new RangeError('Stable region capacity exceeded.')
    let regionKeys = 0
    const regions = options.regions?.map((region) => {
      regionKeys += region.nodeKeys.length
      if (regionKeys > this.limits.nodes)
        throw new RangeError('Stable region membership capacity exceeded.')
      return Object.freeze({
        nodeKeys: keys(region.nodeKeys)!,
        bounds: Object.freeze({ ...region.bounds })
      })
    })
    const source = options.baseline
    if (
      source &&
      (!Array.isArray(source.positions) ||
        source.positions.length > this.limits.nodes)
    )
      throw new RangeError('Stable baseline capacity exceeded.')
    if (
      source?.view &&
      (typeof source.view.id !== 'string' ||
        source.view.id.length > 4096 ||
        !Number.isSafeInteger(source.view.version) ||
        source.view.version < 0)
    )
      throw new TypeError('Invalid baseline view stamp.')
    const seen = new Set<string>()
    const baseline =
      source &&
      Object.freeze({
        ...(source.view === undefined
          ? {}
          : { view: Object.freeze({ ...source.view }) }),
        positions: Object.freeze(
          source.positions.map((item) => {
            if (
              (typeof item.id !== 'string' && typeof item.id !== 'number') ||
              (typeof item.id === 'number' && !Number.isFinite(item.id)) ||
              (typeof item.id === 'string' && item.id.length > 4096) ||
              typeof item.key !== 'string' ||
              item.key.length > 4096 ||
              seen.has(item.key)
            )
              throw new TypeError('Invalid or duplicate baseline key.')
            seen.add(item.key)
            validatePoint(item.position, 'Stable baseline')
            return Object.freeze({
              id: item.id,
              key: item.key,
              position: Object.freeze({ ...item.position })
            })
          })
        )
      })
    this.options = Object.freeze({
      stabilityStrength: options.stabilityStrength,
      linkDistance: options.linkDistance,
      collisionRadius: options.collisionRadius,
      maxDisplacement: options.maxDisplacement,
      allowedAxes: options.allowedAxes,
      iterations,
      origin: options.origin && Object.freeze({ ...options.origin }),
      movableNodeKeys: keys(options.movableNodeKeys),
      fixedNodeKeys: keys(options.fixedNodeKeys),
      controlledNodeKeys: keys(options.controlledNodeKeys),
      regions: regions && Object.freeze(regions),
      baseline,
      limits: Object.freeze({ ...this.limits })
    })
    createIncrementalLayout(this.options).dispose()
    this.report = this.emptyReport()
  }
  getReport(): StableIncrementalReport {
    return this.report
  }
  cancel(): void {
    this.generation++
    this.stopReason = 'cancelled'
    this.active?.cancel()
    if (this.report.status === 'running')
      this.report = Object.freeze({
        ...this.report,
        status: 'cancelled',
        reason: 'cancelled-or-superseded'
      })
  }
  dispose(): void {
    this.cancel()
    this.stopReason = 'destroyed'
    this.disposed = true
  }
  private emptyReport(): StableIncrementalReport {
    return Object.freeze({
      status: 'unrun',
      reason: null,
      baselineScope: this.options.baseline ? 'retained' : 'job',
      movableCount: 0,
      positionedMovableCount: 0,
      newlyPositionedCount: 0,
      iterationBudget: this.options.iterations!,
      iterationsCompleted: null,
      budgetEnded: false,
      verificationChecks: 0,
      regionGeometry: 'fallback',
      displacement: null,
      conflictKeys: Object.freeze([])
    })
  }
  async run(
    snapshot: LayoutInput<N, E>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    if (this.disposed) throw new Error('Stable layout disposed.')
    this.active?.cancel()
    const generation = ++this.generation
    this.stopReason = 'superseded'
    let report = {
      ...this.emptyReport(),
      status: 'running'
    } as StableIncrementalReport
    const publish = () => {
      const value = Object.freeze({ ...report })
      if (generation === this.generation) this.report = value
      return value
    }
    const fail = (
      status: 'conflict' | 'limited' | 'cancelled',
      reason: string,
      key?: string
    ): never => {
      report = {
        ...report,
        status,
        reason,
        conflictKeys: Object.freeze(key === undefined ? [] : [key])
      }
      throw new StableIncrementalFailure(
        publish(),
        status !== 'cancelled'
          ? undefined
          : context?.signal?.aborted
            ? 'cancelled'
            : this.stopReason
      )
    }
    const current = () => {
      if (
        generation !== this.generation ||
        this.disposed ||
        context?.signal?.aborted
      )
        fail('cancelled', 'cancelled-or-superseded')
    }
    let owned: ReturnType<typeof createIncrementalLayout<N, E>> | null = null
    const abort = () => owned?.cancel()
    try {
      publish()
      current()
      if (
        snapshot.nodes.length > this.limits.nodes ||
        snapshot.edges.length > this.limits.edges
      )
        fail('limited', 'input-capacity')
      if (
        context?.geometry &&
        context.geometry.nodes.length > this.limits.nodes
      )
        fail('limited', 'geometry-capacity')
      const nodeByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))
      for (const node of snapshot.nodes)
        if (node.key.length > 4096) fail('limited', 'key-capacity')
      for (const edge of snapshot.edges)
        if (edge.key.length > 4096) fail('limited', 'key-capacity')
      const nodes = [...snapshot.nodes].sort(order)
      const edges = [...snapshot.edges].sort((a, b) => {
        const as = nodeByKey.get(a.sourceKey),
          bs = nodeByKey.get(b.sourceKey),
          at = nodeByKey.get(a.targetKey),
          bt = nodeByKey.get(b.targetKey)
        if (!as || !bs || !at || !bt) return order(a, b)
        return order(as, bs) || order(at, bt) || order(a, b)
      })
      const fixed = new Set([
        ...(this.options.fixedNodeKeys ?? []),
        ...(this.options.controlledNodeKeys ?? []),
        ...(context?.fixedNodes?.map(({ key }) => key) ?? [])
      ])
      const explicit =
        this.options.movableNodeKeys === undefined
          ? undefined
          : new Set(this.options.movableNodeKeys)
      const movable = nodes.filter(
        (node) =>
          !fixed.has(node.key) &&
          (explicit?.has(node.key) ??
            (node.position === null || node.needsLayout))
      )
      if (movable.length > this.limits.movableNodes)
        fail('limited', 'movable-capacity')
      const movableKeys = new Set(movable.map((node) => node.key)),
        positioned = movable.filter((node) => node.position !== null)
      report = {
        ...report,
        movableCount: movable.length,
        positionedMovableCount: positioned.length,
        newlyPositionedCount: movable.length - positioned.length,
        regionGeometry:
          context?.geometry?.nodes.length === nodes.length
            ? 'measured'
            : 'fallback'
      }
      const baselineOption = this.options.baseline,
        view = (snapshot as LayoutInput<N, E> & { view?: LayoutViewIdentity })
          .view
      if (
        baselineOption &&
        (baselineOption.view?.id !== view?.id ||
          baselineOption.view?.version !== view?.version)
      )
        fail('conflict', 'baseline-view')
      const baseline = new Map(
        (
          baselineOption?.positions ??
          positioned.map((node) => ({
            id: node.id,
            key: node.key,
            position: node.position!
          }))
        ).map((item) => [item.key, item])
      )
      for (const item of baseline.values())
        if (nodeByKey.get(item.key)?.id !== item.id)
          fail('conflict', 'baseline-identity', item.key)
      for (const node of positioned)
        if (baseline.get(node.key)?.id !== node.id)
          fail('conflict', 'missing-baseline', node.key)
      const geometry =
        context?.geometry &&
        freezeLayoutGeometrySnapshot({ ...context.geometry, labels: [] })
      const measured = new Map(geometry?.nodes.map((node) => [node.key, node]))
      owned = createIncrementalLayout<N, E>(this.options)
      this.active = owned
      context?.signal?.addEventListener('abort', abort, { once: true })
      publish()
      const candidate = await owned.run(
        { ...snapshot, nodes, edges },
        { ...context, geometry }
      )
      current()
      report = {
        ...report,
        iterationsCompleted:
          movable.length === 0 ? 0 : this.options.iterations!,
        budgetEnded: movable.length > 0
      }
      const candidates = new Map(
        candidate.positions.map((node) => [node.key, node])
      )
      const final = nodes.map((node) => {
        const item = candidates.get(node.key)
        if (!movableKeys.has(node.key))
          return { id: node.id, key: node.key, position: { ...node.position! } }
        if (!item || item.id !== node.id)
          fail('conflict', 'candidate-identity', node.key)
        let point = { ...item!.position }
        const anchor =
          node.position === null ? undefined : baseline.get(node.key)!.position
        if (anchor) {
          if (
            this.options.allowedAxes === 'y' ||
            this.options.allowedAxes === 'none'
          )
            point.x = anchor.x
          if (
            this.options.allowedAxes === 'x' ||
            this.options.allowedAxes === 'none'
          )
            point.y = anchor.y
          const dx = point.x - anchor.x,
            dy = point.y - anchor.y,
            distance = Math.hypot(dx, dy),
            bound = this.options.maxDisplacement
          if (bound !== undefined && distance > bound) {
            const interior = Math.max(
              0,
              bound -
                8 *
                  Number.EPSILON *
                  Math.max(1, Math.abs(anchor.x), Math.abs(anchor.y), bound)
            )
            const factor = interior / distance
            point = {
              x: bound === 0 || dx === 0 ? anchor.x : anchor.x + dx * factor,
              y: bound === 0 || dy === 0 ? anchor.y : anchor.y + dy * factor
            }
          }
        }
        return { id: node.id, key: node.key, position: point }
      })
      // Independent final pass verifies all constraints on the same candidate.
      for (const item of final) {
        report = {
          ...report,
          verificationChecks: report.verificationChecks + 1
        }
        const source = nodeByKey.get(item.key)!,
          point = item.position
        validatePoint(point, 'Stable result')
        if (!movableKeys.has(item.key) && !exact(point, source.position!))
          fail('conflict', 'protected-coordinate', item.key)
        const anchor =
          movableKeys.has(item.key) && source.position !== null
            ? baseline.get(item.key)!.position
            : undefined
        if (anchor) {
          if (
            (this.options.allowedAxes === 'y' ||
              this.options.allowedAxes === 'none') &&
            !Object.is(point.x, anchor.x)
          )
            fail('conflict', 'axis-x', item.key)
          if (
            (this.options.allowedAxes === 'x' ||
              this.options.allowedAxes === 'none') &&
            !Object.is(point.y, anchor.y)
          )
            fail('conflict', 'axis-y', item.key)
          if (
            this.options.maxDisplacement !== undefined &&
            Math.hypot(point.x - anchor.x, point.y - anchor.y) >
              this.options.maxDisplacement
          )
            fail('conflict', 'drift', item.key)
        }
        const body = measured.get(item.key),
          width = body?.size.width ?? (this.options.collisionRadius ?? 14) * 2,
          height = body?.size.height ?? (this.options.collisionRadius ?? 14) * 2
        for (const region of this.options.regions ?? [])
          if (region.nodeKeys.includes(item.key)) {
            const box = region.bounds
            if (
              point.x - width / 2 - (body?.padding.left ?? 0) < box.minX ||
              point.x + width / 2 + (body?.padding.right ?? 0) > box.maxX ||
              point.y - height / 2 - (body?.padding.top ?? 0) < box.minY ||
              point.y + height / 2 + (body?.padding.bottom ?? 0) > box.maxY
            )
              fail(
                'conflict',
                'candidate-region-intersection-unresolved',
                item.key
              )
          }
      }
      current()
      const positions = final.filter((node) => movableKeys.has(node.key)),
        diagnosticPositions = positions.filter(
          (node) => nodeByKey.get(node.key)!.position !== null
        )
      const displacement = diagnoseLayout(
        {
          positions: diagnosticPositions,
          baseline: diagnosticPositions.map((node) => baseline.get(node.key)!),
          unchangedKeys: diagnosticPositions.map((node) => node.key),
          expectedProvenance: geometry?.provenance ?? {
            graphVersion: snapshot.version,
            styleRevision: 0,
            metricsRevision: 0
          }
        },
        {
          maxItems: this.limits.movableNodes * 3,
          maxChecks: this.limits.movableNodes * 4
        }
      ).unchanged
      const bounds = boundsFromGeometryBoxes(
        final.map((node) => ({
          ...node,
          size: measured.get(node.key)?.size ?? {
            width: (this.options.collisionRadius ?? 14) * 2,
            height: (this.options.collisionRadius ?? 14) * 2
          },
          padding: measured.get(node.key)?.padding ?? {
            top: 0,
            right: 0,
            bottom: 0,
            left: 0
          }
        }))
      )
      if (
        bounds &&
        Object.values(bounds).some((value) => !Number.isFinite(value))
      )
        throw new RangeError('Stable bounds exceed finite coordinates.')
      report = { ...report, status: 'completed', displacement }
      publish()
      return freezeLayoutResult(positions, bounds, geometry?.provenance)
    } catch (error) {
      if (
        !(error instanceof StableIncrementalFailure) &&
        (generation !== this.generation ||
          this.disposed ||
          context?.signal?.aborted)
      )
        fail('cancelled', 'cancelled-or-superseded')
      if (
        error instanceof Error &&
        [
          ' requires an explicit position',
          'Incremental region cannot contain node',
          ' lies outside its region'
        ].some((text) => error.message.includes(text))
      )
        fail('conflict', 'solver-constraint-conflict')
      if (!(error instanceof StableIncrementalFailure)) {
        report = { ...report, status: 'error', reason: 'algorithm-error' }
        publish()
      }
      throw error
    } finally {
      context?.signal?.removeEventListener('abort', abort)
      owned?.dispose()
      if (this.active === owned) this.active = null
    }
  }
}

/**
 * Creates an incremental layout with reproducible positions and a limit on how
 * far existing nodes move.
 */
export function createStableIncrementalLayout<N = unknown, E = unknown>(
  options: StableIncrementalLayoutOptions = {}
): StableIncrementalLayout<N, E> {
  return new StableIncrementalLayout<N, E>(options)
}
