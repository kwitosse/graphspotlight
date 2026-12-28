import type { Point } from '@graphspotlight/core'
import type { LayoutAbortReason } from './abort-error.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  createIncrementalLayout,
  type IncrementalLayoutOptions
} from './incremental.js'
import {
  measuredCandidatePairs,
  obstacleBounds,
  rectanglesOverlap,
  resolveMeasuredNodes,
  separateMeasuredPair,
  type MutableMeasuredNode
} from './no-overlap.js'
import { boundsFromGeometryBoxes, freezeLayoutResult } from './utils.js'
import { verifyAffectedPairs } from './local-insertion-verification.js'
import type {
  GraphLayout,
  LayoutGeometryProvenance,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'

export interface LocalInsertionLimits {
  readonly nodes?: number
  readonly edges?: number
  readonly movableNodes?: number
  readonly components?: number
  readonly candidatesPerComponent?: number
  readonly candidates?: number
  readonly repairRounds?: number
  readonly pairChecks?: number
  readonly stationaryPairChecks?: number
}
export interface LocalInsertionOptions extends IncrementalLayoutOptions {
  readonly addedNodeKeys: readonly string[]
  readonly maxLocalDisplacement?: number
  readonly candidateStep?: number
  readonly limits?: LocalInsertionLimits
}
export type LocalInsertionStatus =
  | 'unrun'
  | 'inserted'
  | 'space-created'
  | 'no-op'
  | 'conflict'
  | 'limited'
  | 'cancelled'
  | 'error'
export interface LocalInsertionComponentReport {
  readonly key: string | null
  readonly nodeCount: number
  readonly translation: Point
}
export interface LocalInsertionReport {
  readonly status: LocalInsertionStatus
  readonly reason: string | null
  readonly provenance: LayoutGeometryProvenance | null
  readonly stage: 0 | 1 | 2
  readonly newCount: number
  readonly authoritativeCount: number
  readonly releasedCount: number
  readonly releasedNodeKeys: readonly string[]
  readonly movedOldKeys: readonly string[]
  readonly candidates: number
  readonly repairRounds: number
  readonly pairChecks: number
  readonly affectedVerification: 'unknown' | 'complete'
  readonly affectedOverlaps: number | null
  readonly stationaryPairChecks: number
  readonly stationaryOverlaps: number | null
  readonly blockerPairs: readonly (readonly [string | null, string | null])[]
  readonly examplesTruncated: boolean
  readonly components: readonly LocalInsertionComponentReport[]
}

/**
 * Thrown when a local insertion finds no place, reaches a limit or is cancelled.
 * `report` says why.
 */
export class LocalInsertionFailure extends Error {
  /** Set when the run was stopped, so `isLayoutAbortError` matches. */
  readonly reason?: LayoutAbortReason
  constructor(
    readonly report: LocalInsertionReport,
    abortReason?: LayoutAbortReason
  ) {
    super(
      `Local insertion ${report.status}: ${report.reason ?? 'unspecified'}.`
    )
    if (abortReason) {
      this.name = 'AbortError'
      this.reason = abortReason
    } else this.name = 'LocalInsertionFailure'
  }
}
export const DEFAULT_LOCAL_INSERTION_LIMITS = Object.freeze({
  nodes: 2000,
  edges: 6000,
  movableNodes: 256,
  components: 256,
  candidatesPerComponent: 129,
  candidates: 1024,
  repairRounds: 8,
  pairChecks: 100000,
  stationaryPairChecks: 4096
} as const)
const defaults = DEFAULT_LOCAL_INSERTION_LIMITS
const caps = {
  ...defaults,
  candidatesPerComponent: 257,
  repairRounds: 16
} as const
const emptyReport = (): LocalInsertionReport =>
  Object.freeze({
    status: 'unrun',
    reason: null,
    provenance: null,
    stage: 0,
    newCount: 0,
    authoritativeCount: 0,
    releasedCount: 0,
    releasedNodeKeys: Object.freeze([]),
    movedOldKeys: Object.freeze([]),
    candidates: 0,
    repairRounds: 0,
    pairChecks: 0,
    affectedVerification: 'unknown',
    affectedOverlaps: null,
    stationaryPairChecks: 0,
    stationaryOverlaps: null,
    blockerPairs: Object.freeze([]),
    examplesTruncated: false,
    components: Object.freeze([])
  })
type Limits = { -readonly [K in keyof Required<LocalInsertionLimits>]: number }
type Config = {
  seed: IncrementalLayoutOptions
  added: readonly string[]
  movable: readonly string[] | undefined
  fixed: ReadonlySet<string>
  step: number
  displacement: number
  limits: Limits
}
function keys(
  value: readonly string[] | undefined,
  cap: number
): readonly string[] {
  if (value === undefined) return Object.freeze([])
  if (!Array.isArray(value))
    throw new TypeError('Expected local insertion keys.')
  if (value.length > cap)
    throw new LocalInsertionFailure(
      Object.freeze({
        ...emptyReport(),
        status: 'limited',
        reason: 'key-capacity'
      })
    )
  if (value.some((key) => typeof key !== 'string' || key.length > 4096))
    throw new TypeError(
      'Local insertion keys must be strings of at most 4096 UTF-16 units.'
    )
  return Object.freeze([...new Set(value)])
}
function normalize(input: LocalInsertionOptions): Config {
  if (!input || !Array.isArray(input.addedNodeKeys))
    throw new TypeError('Expected addedNodeKeys.')
  const limits = { ...defaults } as Limits
  if (
    input.limits !== undefined &&
    (!input.limits ||
      typeof input.limits !== 'object' ||
      Array.isArray(input.limits))
  )
    throw new TypeError('Expected insertion limits.')
  for (const key of Object.keys(input.limits ?? {})) {
    if (!Object.hasOwn(defaults, key))
      throw new TypeError(
        `Unknown insertion limit ${JSON.stringify(key)}. Allowed: ${Object.keys(defaults).join(', ')}.`
      )
    const name = key as keyof Limits,
      value = input.limits![name]!
    if (!Number.isSafeInteger(value) || value < 0 || value > caps[name])
      throw new RangeError(`Invalid insertion limit ${key}.`)
    limits[name] = value
  }
  const added = keys(input.addedNodeKeys, limits.movableNodes),
    movable =
      input.movableNodeKeys === undefined
        ? undefined
        : keys(input.movableNodeKeys, limits.movableNodes),
    fixedKeys = keys(input.fixedNodeKeys, limits.nodes),
    controlled = keys(input.controlledNodeKeys, limits.nodes)
  if (new Set([...added, ...(movable ?? [])]).size > limits.movableNodes)
    throw new LocalInsertionFailure(
      Object.freeze({
        ...emptyReport(),
        status: 'limited',
        reason: 'movable-capacity'
      })
    )
  const displacement = input.maxLocalDisplacement ?? 0,
    step = input.candidateStep ?? 32,
    iterations = input.iterations ?? 48
  if (
    !Number.isFinite(displacement) ||
    displacement < 0 ||
    !Number.isFinite(step) ||
    step <= 0 ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 256
  )
    throw new RangeError('Invalid insertion displacement, step or seed ticks.')
  if (
    input.regions !== undefined &&
    (!Array.isArray(input.regions) || input.regions.length > 256)
  )
    throw new TypeError('Expected at most 256 regions.')
  const regions = Object.freeze(
    (input.regions ?? []).map((region) =>
      Object.freeze({
        nodeKeys: keys(region.nodeKeys, 256),
        bounds: Object.freeze({ ...region.bounds })
      })
    )
  )
  const seed = Object.freeze({
    iterations,
    movableNodeKeys: movable,
    fixedNodeKeys: fixedKeys,
    controlledNodeKeys: controlled,
    stabilityStrength: input.stabilityStrength,
    linkDistance: input.linkDistance,
    collisionRadius: input.collisionRadius,
    origin:
      input.origin === undefined
        ? undefined
        : Object.freeze({ ...input.origin }),
    regions
  })
  // Reuse the existing numerical/region validator; no foreign solver is captured.
  createIncrementalLayout(seed).dispose()
  return {
    added,
    movable,
    fixed: new Set([...fixedKeys, ...controlled]),
    displacement,
    step,
    seed,
    limits: Object.freeze(limits)
  }
}
const same = (a: Point, b: Point) => Object.is(a.x, b.x) && Object.is(a.y, b.y)
const clone = (nodes: readonly MutableMeasuredNode[]) =>
  nodes.map((node) => ({ ...node, position: { ...node.position } }))
const displayKey = (key: string) => (key.length <= 4096 ? key : null)

/** Optional measured insertion; successful output alone can enter Engine's apply path. */
export class LocalInsertionLayout<
  N = unknown,
  E = unknown
> implements GraphLayout<N, E> {
  readonly name = 'local-insertion'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'required' as const,
    abortSignal: true
  })
  private readonly config: Config
  private generation = 0
  /** Why the previous run ended early. */
  private stopReason: LayoutAbortReason = 'cancelled'
  private activeRun: number | null = null
  private disposed = false
  private report = emptyReport()
  private activeSeed: ReturnType<typeof createIncrementalLayout<N, E>> | null =
    null
  constructor(options: LocalInsertionOptions) {
    this.config = normalize(options)
  }
  getReport(): LocalInsertionReport {
    return this.report
  }
  cancel(): void {
    this.generation++
    this.stopReason = 'cancelled'
    this.activeSeed?.cancel()
  }
  dispose(): void {
    if (this.disposed) return
    this.cancel()
    this.stopReason = 'destroyed'
    this.disposed = true
  }
  async run(
    snapshot: LayoutInput<N, E>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    if (this.disposed) throw new Error('Local insertion layout is disposed.')
    this.cancel()
    this.stopReason = 'superseded'
    const generation = this.generation,
      { config } = this,
      limits = config.limits
    this.activeRun = generation
    this.report = emptyReport()
    let report = { ...emptyReport() },
      seed: ReturnType<typeof createIncrementalLayout<N, E>> | null = null
    const blockers: Array<readonly [string | null, string | null]> = []
    const publish = () => {
      const frozen = Object.freeze({
        ...report,
        blockerPairs: Object.freeze([...blockers]),
        movedOldKeys: Object.freeze([...report.movedOldKeys]),
        components: Object.freeze([...report.components])
      })
      if (
        (generation === this.generation && !this.disposed) ||
        (report.status === 'cancelled' && this.activeRun === generation)
      )
        this.report = frozen
      return frozen
    }
    const fail = (
      status: 'conflict' | 'limited' | 'cancelled',
      reason: string
    ): never => {
      report = { ...report, status, reason }
      throw new LocalInsertionFailure(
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
    const pause = async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      current()
    }
    const pair = async () => {
      current()
      if (report.pairChecks >= limits.pairChecks) fail('limited', 'pair-budget')
      report.pairChecks++
      if (report.pairChecks % 128 === 0) await pause()
    }
    const record = (a: MutableMeasuredNode, b: MutableMeasuredNode) => {
      if (blockers.length < 32) {
        const left = displayKey(a.key),
          right = displayKey(b.key)
        if (left === null || right === null) report.examplesTruncated = true
        blockers.push(Object.freeze([left, right]))
      } else report.examplesTruncated = true
    }
    try {
      current()
      if (
        snapshot.nodes.length > limits.nodes ||
        snapshot.edges.length > limits.edges
      )
        fail('limited', 'input-capacity')
      if (!context?.geometry) fail('conflict', 'missing-measurement')
      if (context!.geometry!.nodes.length > limits.nodes)
        fail('limited', 'geometry-capacity')
      // This body-only stage does not copy or inspect unrelated label text.
      const geometry = freezeLayoutGeometrySnapshot({
          ...context!.geometry!,
          labels: []
        }),
        nodeByKey = new Map(snapshot.nodes.map((node) => [node.key, node])),
        measured = new Map(geometry.nodes.map((node) => [node.key, node])),
        added = new Set(config.added)
      report.provenance = geometry.provenance
      report.newCount = added.size
      for (const key of added)
        if (!nodeByKey.has(key)) fail('conflict', 'addition-unavailable')
      const newMovable = snapshot.nodes
        .filter(
          (node) =>
            added.has(node.key) &&
            node.position === null &&
            !config.fixed.has(node.key)
        )
        .map((node) => node.key)
      report.authoritativeCount = snapshot.nodes.filter(
        (node) => added.has(node.key) && node.position !== null
      ).length
      for (const node of snapshot.nodes) {
        if (!measured.has(node.key)) fail('conflict', 'missing-measurement')
        if (node.position === null && !newMovable.includes(node.key))
          fail('conflict', 'unpositioned-protected')
      }
      const release = new Set(
          (config.movable ?? []).filter(
            (key) =>
              !added.has(key) && nodeByKey.has(key) && !config.fixed.has(key)
          )
        ),
        old = new Map(
          snapshot.nodes
            .filter((node) => node.position !== null)
            .map((node) => [node.key, node.position!])
        ),
        sourcePositions = snapshot.nodes.map((node) => ({
          id: node.id,
          key: node.key,
          position: node.position ?? { x: 0, y: 0 }
        }))
      report.releasedCount = release.size
      report.releasedNodeKeys = Object.freeze([...release])
      // Validate all geometry identity/provenance before numerical work.
      resolveMeasuredNodes(
        snapshot,
        { positions: sourcePositions, bounds: null },
        geometry
      )
      const regions = new Map<
        string,
        { minX: number; minY: number; maxX: number; maxY: number }
      >()
      for (const region of config.seed.regions ?? [])
        for (const key of region.nodeKeys) {
          if (!nodeByKey.has(key)) continue
          const previous = regions.get(key),
            box = region.bounds
          regions.set(key, {
            minX: Math.max(previous?.minX ?? -Infinity, box.minX),
            minY: Math.max(previous?.minY ?? -Infinity, box.minY),
            maxX: Math.min(previous?.maxX ?? Infinity, box.maxX),
            maxY: Math.min(previous?.maxY ?? Infinity, box.maxY)
          })
        }
      const fits = (node: MutableMeasuredNode) => {
        const bounds = obstacleBounds(node),
          region = regions.get(node.key)
        if (
          region &&
          (bounds.left < region.minX ||
            bounds.right > region.maxX ||
            bounds.top < region.minY ||
            bounds.bottom > region.maxY)
        )
          return false
        const origin = old.get(node.key)
        return (
          !origin ||
          added.has(node.key) ||
          !release.has(node.key) ||
          Math.hypot(node.position.x - origin.x, node.position.y - origin.y) <=
            config.displacement
        )
      }
      for (const node of snapshot.nodes) {
        const region = regions.get(node.key),
          body = measured.get(node.key)!
        if (
          region &&
          (body.size.width + body.padding.left + body.padding.right >
            region.maxX - region.minX ||
            body.size.height + body.padding.top + body.padding.bottom >
              region.maxY - region.minY)
        )
          fail('conflict', 'region-too-small')
        if (node.position && region) {
          const test = { ...body, index: 0, position: node.position }
          if (!fits(test)) fail('conflict', 'fixed-outside-region')
        }
      }
      let seeded: LayoutResult = { positions: [], bounds: null }
      if (newMovable.length) {
        seed = createIncrementalLayout<N, E>({
          ...config.seed,
          movableNodeKeys: newMovable,
          fixedNodeKeys: snapshot.nodes
            .filter((node) => !newMovable.includes(node.key))
            .map((node) => node.key)
        })
        this.activeSeed = seed
        const abort = () => seed?.cancel()
        context?.signal?.addEventListener('abort', abort, { once: true })
        try {
          seeded = await seed.run(snapshot, { ...context, geometry })
          current()
        } finally {
          context?.signal?.removeEventListener('abort', abort)
        }
      }
      const seededByKey = new Map(
        seeded.positions.map((node) => [node.key, node.position])
      )
      const base = resolveMeasuredNodes(
        snapshot,
        {
          positions: sourcePositions.map((node) => ({
            ...node,
            position: old.get(node.key) ?? seededByKey.get(node.key)!
          })),
          bounds: null
        },
        geometry
      )
      const index = new Map(base.map((node) => [node.key, node.index])),
        adjacency = new Map(config.added.map((key) => [key, [] as string[]]))
      for (const edge of snapshot.edges)
        if (added.has(edge.sourceKey) && added.has(edge.targetKey)) {
          adjacency.get(edge.sourceKey)!.push(edge.targetKey)
          adjacency.get(edge.targetKey)!.push(edge.sourceKey)
        }
      const components: number[][] = [],
        visited = new Set<string>()
      for (const node of snapshot.nodes)
        if (added.has(node.key) && !visited.has(node.key)) {
          const queue = [node.key]
          visited.add(node.key)
          for (let i = 0; i < queue.length; i++)
            for (const neighbor of adjacency.get(queue[i])!)
              if (!visited.has(neighbor)) {
                visited.add(neighbor)
                queue.push(neighbor)
              }
          components.push(
            queue.map((key) => index.get(key)!).sort((a, b) => a - b)
          )
        }
      if (components.length > limits.components)
        fail('limited', 'component-capacity')
      // Internal preparation shares the existing exact rectangle translation rule.
      for (const component of components) {
        const fixed = new Set(
          component.filter((i) => old.has(base[i].key)).map((i) => base[i].key)
        )
        let clean = false
        for (let round = 0; round <= limits.repairRounds; round++) {
          let changed = false,
            overlaps = 0
          for (const [first, second] of measuredCandidatePairs(
            component.map((i) => base[i])
          )) {
            await pair()
            if (
              rectanglesOverlap(obstacleBounds(first), obstacleBounds(second))
            ) {
              overlaps++
              record(first, second)
              if (round < limits.repairRounds) {
                changed = separateMeasuredPair(first, second, fixed) || changed
                for (const node of [first, second])
                  if (fixed.has(node.key)) {
                    const point = old.get(node.key)!
                    node.position.x = point.x
                    node.position.y = point.y
                  }
              }
            }
          }
          if (!overlaps) {
            clean = true
            break
          }
          if (!changed) break
          report.repairRounds++
        }
        if (!clean) fail('conflict', 'new-component-overlap')
      }
      const affectedIndexes = (nodes: readonly MutableMeasuredNode[]) =>
        new Set(
          nodes
            .filter(
              (node) =>
                added.has(node.key) ||
                (old.has(node.key) && !same(old.get(node.key)!, node.position))
            )
            .map((node) => node.index)
        )
      // Affected pairs only: never make unrelated old-old overlap drive repair.
      const collisions = async (
        nodes: readonly MutableMeasuredNode[],
        active: ReadonlySet<number>,
        affected: ReadonlySet<number>
      ) => {
        const pairs: Array<readonly [number, number]> = []
        for (const [first, second] of measuredCandidatePairs(
          nodes.filter((node) => active.has(node.index)),
          affected
        )) {
          await pair()
          if (rectanglesOverlap(obstacleBounds(first), obstacleBounds(second)))
            pairs.push([
              Math.min(first.index, second.index),
              Math.max(first.index, second.index)
            ])
        }
        return pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1])
      }
      let winner: MutableMeasuredNode[] | null = null
      for (const stage of [1, 2] as const) {
        if (stage === 2 && (!release.size || config.displacement === 0)) break
        report.stage = stage
        let working = clone(base),
          failed = false
        const active = new Set(
            base
              .filter((node) => !added.has(node.key) || old.has(node.key))
              .map((node) => node.index)
          ),
          winners: LocalInsertionComponentReport[] = []
        for (const component of components) {
          const candidates = component.some((i) => old.has(base[i].key))
            ? Math.min(1, limits.candidatesPerComponent)
            : limits.candidatesPerComponent
          if (!candidates) fail('limited', 'component-candidate-budget')
          let accepted = false
          for (let attempt = 0; attempt < candidates; attempt++) {
            current()
            if (report.candidates >= limits.candidates)
              fail('limited', 'candidate-budget')
            report.candidates++
            if (report.candidates % 8 === 0) await pause()
            const ring = Math.ceil(attempt / 8),
              angle = (((attempt - 1) % 8) * Math.PI) / 4,
              offset =
                attempt === 0
                  ? { x: 0, y: 0 }
                  : {
                      x: Math.cos(angle) * ring * config.step,
                      y: Math.sin(angle) * ring * config.step
                    },
              trial = clone(working),
              trialActive = new Set([...active, ...component])
            for (const i of component)
              trial[i].position =
                attempt === 0
                  ? { ...base[i].position }
                  : {
                      x: base[i].position.x + offset.x,
                      y: base[i].position.y + offset.y
                    }
            if (!component.every((i) => fits(trial[i]))) continue
            const fixed = new Set(
              trial
                .filter((node) => !release.has(node.key) || stage === 1)
                .map((node) => node.key)
            )
            let valid = false
            for (
              let round = 0;
              round <= (stage === 1 ? 0 : limits.repairRounds);
              round++
            ) {
              const overlaps = await collisions(
                trial,
                trialActive,
                affectedIndexes(trial)
              )
              if (!overlaps.length) {
                valid = true
                break
              }
              for (const [a, b] of overlaps) record(trial[a], trial[b])
              if (stage === 1 || round === limits.repairRounds) break
              let moved = false
              for (const [a, b] of overlaps) {
                if (
                  !rectanglesOverlap(
                    obstacleBounds(trial[a]),
                    obstacleBounds(trial[b])
                  )
                )
                  continue
                const first = trial[a],
                  second = trial[b],
                  beforeFirst = { ...first.position },
                  beforeSecond = { ...second.position }
                const restore = (node: MutableMeasuredNode, point: Point) => {
                  node.position.x = point.x
                  node.position.y = point.y
                }
                const restoreFixed = () => {
                  if (fixed.has(first.key)) restore(first, beforeFirst)
                  if (fixed.has(second.key)) restore(second, beforeSecond)
                }
                if (!separateMeasuredPair(first, second, fixed)) {
                  moved = false
                  break
                }
                restoreFixed()
                if (!fits(first) || !fits(second)) {
                  restore(first, beforeFirst)
                  restore(second, beforeSecond)
                  // One other-axis attempt, paid before moving from the same budget.
                  await pair()
                  const alternative = separateMeasuredPair(
                    first,
                    second,
                    fixed,
                    'alternate'
                  )
                  restoreFixed()
                  if (!alternative || !fits(first) || !fits(second)) {
                    restore(first, beforeFirst)
                    restore(second, beforeSecond)
                    moved = false
                    break
                  }
                }
                moved = true
              }
              report.repairRounds++
              if (!moved) break
            }
            if (
              valid &&
              trial.every((node) => !trialActive.has(node.index) || fits(node))
            ) {
              working = trial
              component.forEach((i) => active.add(i))
              accepted = true
              const key = displayKey(base[component[0]].key)
              if (key === null) report.examplesTruncated = true
              winners.push(
                Object.freeze({
                  key,
                  nodeCount: component.length,
                  translation: Object.freeze(offset)
                })
              )
              break
            }
          }
          if (!accepted) {
            failed = true
            break
          }
        }
        if (!failed) {
          winner = working
          report.components = Object.freeze(winners)
          break
        }
      }
      if (!winner) fail('conflict', 'candidates-exhausted')
      // Independent final pass: rebuild boxes from final positions, not search pairs.
      const final = clone(winner!),
        affected = affectedIndexes(final)
      const verification = await verifyAffectedPairs(final, affected, pair)
      report.affectedOverlaps = verification.count
      report.affectedVerification = 'complete'
      if (verification.count) {
        for (const [a, b] of verification.examples) record(final[a], final[b])
        fail('conflict', 'verification-overlap')
      }
      for (const node of final) {
        if (!fits(node)) fail('conflict', 'verification-region-or-displacement')
        if (
          old.has(node.key) &&
          !release.has(node.key) &&
          !same(old.get(node.key)!, node.position)
        )
          fail('conflict', 'verification-immutable')
      }
      report.affectedVerification = 'complete'
      // Separate bounded baseline diagnostic; unknown never means zero conflicts.
      const stationary = final.filter((node) => !affected.has(node.index))
      let stationaryOverlaps = 0,
        complete = true
      for (const [first, second] of measuredCandidatePairs(stationary)) {
        if (report.stationaryPairChecks >= limits.stationaryPairChecks) {
          complete = false
          break
        }
        report.stationaryPairChecks++
        if (report.stationaryPairChecks % 128 === 0) await pause()
        if (rectanglesOverlap(obstacleBounds(first), obstacleBounds(second)))
          stationaryOverlaps++
      }
      report.stationaryOverlaps = complete ? stationaryOverlaps : null
      const movedOld = final.filter(
          (node) => !added.has(node.key) && affected.has(node.index)
        ),
        positions = final.filter(
          (node) =>
            !old.has(node.key) || !same(old.get(node.key)!, node.position)
        ),
        bounds = boundsFromGeometryBoxes(final)
      if (
        bounds &&
        Object.values(bounds).some((value) => !Number.isFinite(value))
      )
        throw new RangeError('Insertion bounds exceed finite coordinates.')
      report.movedOldKeys = Object.freeze(movedOld.map((node) => node.key))
      report.status = movedOld.length
        ? 'space-created'
        : positions.length
          ? 'inserted'
          : 'no-op'
      current()
      publish()
      return freezeLayoutResult(positions, bounds, geometry.provenance)
    } catch (error) {
      if (
        !(error instanceof LocalInsertionFailure) &&
        (generation !== this.generation ||
          this.disposed ||
          context?.signal?.aborted)
      )
        fail('cancelled', 'cancelled-or-superseded')
      if (!(error instanceof LocalInsertionFailure)) {
        report = { ...report, status: 'error', reason: 'algorithm-error' }
        publish()
      }
      throw error
    } finally {
      seed?.dispose()
      if (this.activeSeed === seed) this.activeSeed = null
      if (this.activeRun === generation) this.activeRun = null
    }
  }
}

/**
 * Creates a layout that places new nodes in free space around the existing
 * ones. It needs measured node sizes, and moves an existing node only if you
 * allow it.
 */
export function createLocalInsertionLayout<N = unknown, E = unknown>(
  options: LocalInsertionOptions
): LocalInsertionLayout<N, E> {
  return new LocalInsertionLayout<N, E>(options)
}
