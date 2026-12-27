import type { GraphId } from '@graphspotlight/core'
import type {
  GraphPickFilter,
  GraphRenderer,
  RenderEdge,
  RenderEdgeSource,
  RenderSnapshot,
  RenderViewIdentity
} from './contract.js'
import {
  freezeRenderSnapshot,
  isPreparedRenderSnapshot
} from './immutable-snapshot.js'
import { worldToScreen, type ScreenPoint, type WorldPoint } from './viewport.js'

export interface EdgeBundlingOptions {
  /** Visible or original source edge IDs whose custom painting ignores route geometry. */
  readonly excludedEdgeIds?: readonly GraphId[]
  readonly enabled?: boolean
  /** World-anchored cells measured at the current zoom, in CSS pixels. */
  readonly cellSize?: number
  readonly minLength?: number
  readonly minEdges?: number
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxBuckets?: number
  readonly maxSourceReferences?: number
}
export interface EdgeBundleMember {
  readonly id: GraphId
  readonly key: string
  readonly sourceId: GraphId
  readonly targetId: GraphId
  readonly sourceKey: string
  readonly targetKey: string
  readonly sourceEdges: readonly RenderEdgeSource[]
}
export interface EdgeBundle {
  readonly id: string
  readonly directed: boolean
  readonly corridor: readonly [WorldPoint, WorldPoint]
  readonly edges: readonly EdgeBundleMember[]
  readonly sourceEdges: readonly RenderEdgeSource[]
}
export interface EdgeBundlingReport {
  readonly status: 'disabled' | 'individual' | 'bundled'
  readonly fallbackReason: string | null
  readonly sourceVersion?: number
  readonly view?: RenderViewIdentity
  readonly bundles: readonly EdgeBundle[]
  readonly individualEdgeKeys: readonly string[]
  readonly individualEdgeCount: number
  readonly individualKeysTruncated: boolean
  readonly fallbackCounts: Readonly<Record<string, number>>
  readonly metrics: {
    readonly straightLength: number
    readonly routedLength: number
    readonly estimatedUniqueRoutedLength: number
    readonly sharedCorridorLength: number
    readonly detourRatio: number
  }
}
export interface EdgeBundlingResult<N = unknown, E = unknown> {
  readonly snapshot: RenderSnapshot<N, E>
  readonly report: EdgeBundlingReport
}
export interface EdgeBundlePick {
  readonly bundle: EdgeBundle
  readonly distance: number
}
export interface EdgeBundlingController {
  setEdgeBundling(options: EdgeBundlingOptions): void
  getBundlingReport(): EdgeBundlingReport | null
  /** Shared stems are ambiguous; this returns every represented original edge. */
  pickBundle(
    point: ScreenPoint,
    options?: { readonly tolerance?: number }
  ): EdgeBundlePick | null
}
interface Candidate<E> {
  edge: RenderEdge<E>
  source: WorldPoint
  target: WorldPoint
  reverse: boolean
}

function normalize(
  options: EdgeBundlingOptions
): Readonly<Required<EdgeBundlingOptions>> {
  const excludedIds = options.excludedEdgeIds ?? []
  if (
    !Array.isArray(excludedIds) ||
    excludedIds.length > 50000 ||
    excludedIds.some(
      (id) =>
        (typeof id !== 'string' && typeof id !== 'number') ||
        (typeof id === 'number' && !Number.isFinite(id))
    )
  )
    throw new RangeError(
      'Excluded edge IDs must be a bounded array of finite numbers or strings.'
    )
  const result = {
    excludedEdgeIds: Object.freeze([...excludedIds]),
    enabled: options.enabled ?? false,
    cellSize: options.cellSize ?? 160,
    minLength: options.minLength ?? 96,
    minEdges: options.minEdges ?? 3,
    maxNodes: options.maxNodes ?? 20000,
    maxEdges: options.maxEdges ?? 5000,
    maxBuckets: options.maxBuckets ?? 10000,
    maxSourceReferences: options.maxSourceReferences ?? 200000
  }
  if (
    typeof result.enabled !== 'boolean' ||
    !Number.isFinite(result.cellSize) ||
    result.cellSize < 16 ||
    result.cellSize > 4096 ||
    !Number.isFinite(result.minLength) ||
    result.minLength < 0
  )
    throw new RangeError(
      'Bundling requires a finite cellSize in [16,4096] and nonnegative minLength.'
    )
  for (const [value, limit] of [
    [result.minEdges, 50000],
    [result.maxNodes, 20000],
    [result.maxEdges, 50000],
    [result.maxBuckets, 10000],
    [result.maxSourceReferences, 200000]
  ])
    if (!Number.isSafeInteger(value) || value < 1 || value > limit)
      throw new RangeError(
        'Bundling budgets must be positive integers within hard limits.'
      )
  if (result.minEdges < 2)
    throw new RangeError('Bundling requires at least two edges per corridor.')
  return Object.freeze(result)
}
const point = (x: number, y: number): WorldPoint => Object.freeze({ x, y })
const length = (a: WorldPoint, b: WorldPoint) =>
  Math.hypot(b.x - a.x, b.y - a.y)
const interpolate = (a: WorldPoint, b: WorldPoint, t: number) =>
  point(a.x * (1 - t) + b.x * t, a.y * (1 - t) + b.y * t)
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const sources = (edge: RenderEdge): readonly RenderEdgeSource[] =>
  edge.provenance?.sourceEdges ?? [
    Object.freeze({ id: edge.id, key: edge.key })
  ]

/** Deterministic bounded corridor routing; never changes source edges or merges IDs. */
export function createEdgeBundles<N, E>(
  snapshot: RenderSnapshot<N, E>,
  options: EdgeBundlingOptions = {}
): EdgeBundlingResult<N, E> {
  const config = normalize(options),
    counts: Record<string, number> = {}
  const emptyMetrics = Object.freeze({
    straightLength: 0,
    routedLength: 0,
    estimatedUniqueRoutedLength: 0,
    sharedCorridorLength: 0,
    detourRatio: 1
  })
  const fallback = (
    reason: string | null,
    status: 'disabled' | 'individual' = 'individual'
  ): EdgeBundlingResult<N, E> =>
    Object.freeze({
      snapshot,
      report: Object.freeze({
        status,
        fallbackReason: reason,
        ...(snapshot.sourceVersion === undefined
          ? {}
          : { sourceVersion: snapshot.sourceVersion }),
        ...(snapshot.view ? { view: snapshot.view } : {}),
        bundles: Object.freeze([]),
        individualEdgeKeys: Object.freeze(
          snapshot.edges.length <= 50000
            ? snapshot.edges.map((edge) => edge.key)
            : []
        ),
        individualEdgeCount: snapshot.edges.length,
        individualKeysTruncated: snapshot.edges.length > 50000,
        fallbackCounts: Object.freeze({ ...counts }),
        metrics: emptyMetrics
      })
    })
  if (!config.enabled) return fallback('disabled', 'disabled')
  if (snapshot.nodes.length > config.maxNodes) return fallback('node-budget')
  if (snapshot.edges.length > config.maxEdges) return fallback('edge-budget')
  const zoom = snapshot.viewport.zoom
  if (!Number.isFinite(zoom) || zoom <= 0) return fallback('invalid-geometry')
  const interaction = snapshot.interaction
  const excluded = new Set(config.excludedEdgeIds.map(String))
  if (
    interaction.selectedEdgeIds.length +
      interaction.highlightedEdgeIds.length +
      interaction.selectedNodeIds.length +
      interaction.highlightedNodeIds.length >
    config.maxSourceReferences
  )
    return fallback('focus-budget')
  const focusedEdges = new Set(
    [
      ...interaction.selectedEdgeIds,
      ...interaction.highlightedEdgeIds,
      interaction.hoveredEdgeId,
      interaction.focusedEdgeId
    ]
      .filter((id) => id !== null)
      .map(String)
  )
  const focusedNodes = new Set(
    [
      ...interaction.selectedNodeIds,
      ...interaction.highlightedNodeIds,
      interaction.hoveredNodeId,
      interaction.focusedNodeId,
      interaction.draggingNodeId
    ]
      .filter((id) => id !== null)
      .map(String)
  )
  const buckets = new Map<string, Candidate<E>[]>(),
    individual = new Set<string>()
  const skipped = (edge: RenderEdge, reason: string) => {
    individual.add(edge.key)
    counts[reason] = (counts[reason] ?? 0) + 1
  }
  let references = 0,
    straightLength = 0
  for (const edge of snapshot.edges) {
    references += edge.provenance?.sourceEdges.length ?? 1
    if (references > config.maxSourceReferences)
      return fallback('provenance-budget')
    if (edge.provenance && edge.provenance.sourceEdges.length === 0)
      return fallback('invalid-provenance')
    const a = edge.sourcePoint,
      b = edge.targetPoint
    if (![a.x, a.y, b.x, b.y].every(Number.isFinite))
      return fallback('invalid-geometry')
    if (!Number.isFinite(length(a, b) * zoom))
      return fallback('invalid-geometry')
    if (!edge.style.visible || edge.style.opacity <= 0) {
      skipped(edge, 'hidden')
      continue
    }
    straightLength += length(a, b) * zoom
    if (edge.sourceKey === edge.targetKey) {
      skipped(edge, 'loop')
      continue
    }
    if (edge.route) {
      skipped(edge, 'layout-route')
      continue
    }
    if (
      excluded.size &&
      (excluded.has(String(edge.id)) ||
        sources(edge).some((source) => excluded.has(String(source.id))))
    ) {
      skipped(edge, 'excluded')
      continue
    }
    if (
      focusedEdges.has(String(edge.id)) ||
      focusedNodes.has(String(edge.sourceId)) ||
      focusedNodes.has(String(edge.targetId)) ||
      (focusedEdges.size > 0 &&
        sources(edge).some((source) => focusedEdges.has(String(source.id))))
    ) {
      skipped(edge, 'focus')
      continue
    }
    if (length(a, b) * zoom < config.minLength) {
      skipped(edge, 'short')
      continue
    }
    const cell = (p: WorldPoint) =>
      [
        Math.floor((p.x * zoom) / config.cellSize),
        Math.floor((p.y * zoom) / config.cellSize)
      ] as const
    const sourceCell = cell(a),
      targetCell = cell(b)
    if (![...sourceCell, ...targetCell].every(Number.isSafeInteger))
      return fallback('invalid-geometry')
    const sourceKey = JSON.stringify(sourceCell),
      targetKey = JSON.stringify(targetCell)
    if (sourceKey === targetKey) {
      skipped(edge, 'same-cell')
      continue
    }
    const reverse = !edge.directed && compare(sourceKey, targetKey) > 0
    const key = JSON.stringify([
      edge.directed ? 'directed' : 'undirected',
      ...(reverse ? [targetCell, sourceCell] : [sourceCell, targetCell])
    ])
    let bucket = buckets.get(key)
    if (!bucket) {
      if (buckets.size >= config.maxBuckets) return fallback('bucket-budget')
      bucket = []
      buckets.set(key, bucket)
    }
    bucket.push({
      edge,
      source: reverse ? b : a,
      target: reverse ? a : b,
      reverse
    })
  }
  const routes = new Map<string, readonly WorldPoint[]>(),
    bundles: EdgeBundle[] = []
  let sharedCorridorLength = 0,
    routedLength = straightLength,
    estimatedUniqueRoutedLength = straightLength
  for (const [id, bucket] of [...buckets].sort(([a], [b]) => compare(a, b))) {
    if (bucket.length < config.minEdges) {
      for (const { edge } of bucket) skipped(edge, 'small-group')
      continue
    }
    // Stable summation order makes the route independent of input edge permutation.
    const ordered = [...bucket].sort((a, b) => compare(a.edge.key, b.edge.key))
    let sx = 0,
      sy = 0,
      tx = 0,
      ty = 0
    for (const member of ordered) {
      sx += member.source.x / ordered.length
      sy += member.source.y / ordered.length
      tx += member.target.x / ordered.length
      ty += member.target.y / ordered.length
    }
    const meanSource = point(sx, sy),
      meanTarget = point(tx, ty),
      from = interpolate(meanSource, meanTarget, 0.28),
      to = interpolate(meanSource, meanTarget, 0.72)
    const shared = length(from, to) * zoom
    if (!Number.isFinite(shared) || shared === 0) {
      for (const { edge } of bucket) skipped(edge, 'degenerate')
      continue
    }
    sharedCorridorLength += shared
    const originals = new Map<string, RenderEdgeSource>()
    const members = bucket.map(({ edge, reverse }) => {
      const corridor = reverse ? [to, from] : [from, to]
      const route = Object.freeze([
        edge.sourcePoint,
        ...corridor,
        edge.targetPoint
      ])
      const direct = length(edge.sourcePoint, edge.targetPoint) * zoom
      const routed =
        (length(route[0], route[1]) +
          length(route[1], route[2]) +
          length(route[2], route[3])) *
        zoom
      routedLength += routed - direct
      estimatedUniqueRoutedLength += routed - direct
      routes.set(edge.key, route)
      const sourceEdges = Object.freeze(
        sources(edge).map((source) => Object.freeze({ ...source }))
      )
      for (const source of sourceEdges)
        if (!originals.has(source.key)) originals.set(source.key, source)
      return Object.freeze({
        id: edge.id,
        key: edge.key,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        sourceEdges
      })
    })
    estimatedUniqueRoutedLength -= shared * (bucket.length - 1)
    bundles.push(
      Object.freeze({
        id,
        directed: bucket[0].edge.directed,
        corridor: Object.freeze([from, to]) as readonly [
          WorldPoint,
          WorldPoint
        ],
        edges: Object.freeze(members),
        sourceEdges: Object.freeze([...originals.values()])
      })
    )
  }
  const derived = routes.size
    ? {
        ...snapshot,
        edges: Object.freeze(
          snapshot.edges.map((edge) =>
            routes.has(edge.key)
              ? Object.freeze({ ...edge, route: routes.get(edge.key)! })
              : edge
          )
        )
      }
    : snapshot
  const resultSnapshot =
    derived === snapshot
      ? snapshot
      : isPreparedRenderSnapshot(snapshot)
        ? freezeRenderSnapshot(derived)
        : Object.freeze(derived)
  return Object.freeze({
    snapshot: resultSnapshot,
    report: Object.freeze({
      status: bundles.length ? 'bundled' : 'individual',
      fallbackReason: null,
      ...(snapshot.sourceVersion === undefined
        ? {}
        : { sourceVersion: snapshot.sourceVersion }),
      ...(snapshot.view ? { view: snapshot.view } : {}),
      bundles: Object.freeze(bundles),
      individualEdgeKeys: Object.freeze(
        snapshot.edges
          .filter((edge) => individual.has(edge.key))
          .map((edge) => edge.key)
      ),
      individualEdgeCount: individual.size,
      individualKeysTruncated: false,
      fallbackCounts: Object.freeze(counts),
      metrics: Object.freeze({
        straightLength,
        routedLength,
        estimatedUniqueRoutedLength,
        sharedCorridorLength,
        detourRatio: straightLength > 0 ? routedLength / straightLength : 1
      })
    })
  })
}

const adaptedRenderers = new WeakSet<object>()
/** Proxy preserves renderer-specific public methods and their original receiver. */
export function createEdgeBundlingRenderer<
  T extends GraphRenderer<N, E>,
  N = unknown,
  E = unknown
>(renderer: T, options: EdgeBundlingOptions = {}): T & EdgeBundlingController {
  if (adaptedRenderers.has(renderer))
    throw new Error('A renderer can have only one edge bundling adapter.')
  let config = normalize(options),
    cached: {
      input: RenderSnapshot<N, E>
      result: EdgeBundlingResult<N, E>
    } | null = null,
    last: {
      input: RenderSnapshot<N, E>
      result: EdgeBundlingResult<N, E>
      presentation: readonly unknown[]
    } | null = null
  let handler: (() => void) | null = null,
    mounted = false,
    destroyed = false
  const assertActive = () => {
    if (destroyed) throw new Error('Edge bundling renderer has been destroyed.')
  }
  const evaluate = (snapshot: RenderSnapshot<N, E>) => {
    if (cached?.input === snapshot && isPreparedRenderSnapshot(snapshot))
      return cached.result
    const result = createEdgeBundles(snapshot, config)
    cached = isPreparedRenderSnapshot(snapshot)
      ? { input: snapshot, result }
      : null
    return result
  }
  const render = (
    snapshot: RenderSnapshot<N, E>,
    ...presentation: unknown[]
  ) => {
    assertActive()
    const result = evaluate(snapshot)
    Reflect.apply(renderer.render, renderer, [result.snapshot, ...presentation])
    last = { input: snapshot, result, presentation }
  }
  const clear = () => {
    cached = null
    last = null
  }
  const invalidate = () => {
    if (destroyed || !mounted) return
    if (handler) handler()
    else if (last) render(last.input, ...last.presentation)
  }
  const overrides: Record<string, unknown> = {
    mount: (container: HTMLElement) => {
      assertActive()
      renderer.mount(container)
      mounted = true
    },
    unmount: () => {
      if (destroyed) return
      mounted = false
      clear()
      renderer.unmount()
    },
    destroy: () => {
      if (destroyed) return
      destroyed = true
      mounted = false
      clear()
      handler = null
      renderer.setInvalidationHandler?.(null)
      if (renderer.destroy) renderer.destroy()
      else renderer.unmount()
    },
    render,
    pick: (
      point: ScreenPoint,
      snapshot?: RenderSnapshot<N, E>,
      skip?: GraphPickFilter
    ) => {
      assertActive()
      const seen = snapshot
        ? evaluate(snapshot).snapshot
        : last?.result.snapshot
      return skip
        ? renderer.pick(point, seen, skip)
        : renderer.pick(point, seen)
    },
    setInvalidationHandler: (next: (() => void) | null) => {
      if (next !== null) assertActive()
      if (destroyed) return
      handler = next
      renderer.setInvalidationHandler?.(invalidate)
    },
    setEdgeBundling: (next: EdgeBundlingOptions) => {
      assertActive()
      config = normalize(next)
      cached = null
      invalidate()
    },
    getBundlingReport: () => last?.result.report ?? null,
    pickBundle: (
      point: ScreenPoint,
      pickOptions: { readonly tolerance?: number } = {}
    ) => {
      assertActive()
      const tolerance = pickOptions.tolerance ?? 6
      if (
        !Number.isFinite(tolerance) ||
        tolerance < 0 ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y)
      )
        throw new RangeError(
          'Bundle picking requires finite coordinates and nonnegative tolerance.'
        )
      if (!last) return null
      let picked: EdgeBundlePick | null = null
      for (const bundle of last.result.report.bundles) {
        const [a, b] = bundle.corridor.map((p) =>
          worldToScreen(last!.result.snapshot.viewport, p)
        )
        const dx = b.x - a.x,
          dy = b.y - a.y,
          t = Math.max(
            0,
            Math.min(
              1,
              ((point.x - a.x) * dx + (point.y - a.y) * dy) /
                (dx * dx + dy * dy || 1)
            )
          ),
          distance = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
        if (distance <= tolerance && (!picked || distance < picked.distance))
          picked = Object.freeze({ bundle, distance })
      }
      return picked
    }
  }
  renderer.setInvalidationHandler?.(invalidate)
  adaptedRenderers.add(renderer)
  const bound = new Map<PropertyKey, { original: unknown; value: unknown }>()
  const facade = Object.create(Object.getPrototypeOf(renderer)) as T
  const adapter = new Proxy(facade, {
    has(_target, key) {
      return (
        (typeof key === 'string' && Object.hasOwn(overrides, key)) ||
        Reflect.has(renderer, key)
      )
    },
    set(_target, key, value) {
      if (typeof key === 'string' && Object.hasOwn(overrides, key)) {
        overrides[key] = value
        return true
      }
      return Reflect.set(renderer, key, value, renderer)
    },
    get(_target, key) {
      if (typeof key === 'string' && Object.hasOwn(overrides, key))
        return overrides[key]
      const value = Reflect.get(renderer, key, renderer)
      if (key === 'constructor') return value
      if (typeof value !== 'function') return value
      if (bound.get(key)?.original !== value)
        bound.set(key, { original: value, value: value.bind(renderer) })
      return bound.get(key)!.value
    }
  }) as T & EdgeBundlingController
  adaptedRenderers.add(adapter)
  return adapter
}
