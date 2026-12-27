import type { GraphId, Point } from '@graphspotlight/core'
import type { HierarchyStabilityOptions } from './stable-hierarchy.js'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import {
  compareKeys,
  normalizeStructuralOptions,
  prepareStructuralGraph,
  structuralGap,
  structuralPoint
} from './structural.js'
import { boundsFromGeometryBoxes, freezeLayoutResult } from './utils.js'

export interface DagConstraints {
  readonly layers?: readonly {
    readonly nodeId: GraphId
    readonly layer: number
  }[]
  readonly roots?: readonly GraphId[]
  readonly sinks?: readonly GraphId[]
  readonly order?: readonly {
    readonly before: GraphId
    readonly after: GraphId
  }[]
  readonly edgeSpans?: readonly {
    readonly edgeId: GraphId
    readonly minLayers: number
  }[]
}
export interface ConstrainedDagLayoutOptions {
  readonly stability?: HierarchyStabilityOptions
  readonly direction?: 'TB' | 'BT' | 'LR' | 'RL'
  readonly rankSpacing?: number
  readonly nodeSpacing?: number
  readonly center?: Point
  readonly constraints?: DagConstraints
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxConstraints?: number
  /** Number of available ranks, including rank zero. */
  readonly maxLayers?: number
  readonly fixedNodeKeys?: readonly string[]
  readonly controlledNodeKeys?: readonly string[]
}
export interface ConstrainedDagDiagnostics {
  readonly ranks: readonly {
    readonly layer: number
    readonly nodeKeys: readonly string[]
  }[]
  readonly rootKeys: readonly string[]
  readonly sinkKeys: readonly string[]
  readonly pointNodeKeys: readonly string[]
}

/**
 * Thrown when DAG constraints contradict each other or are not supported.
 * `nodeKeys` and `edgeKeys` name the items involved.
 */
export class DagConstraintError extends Error {
  readonly nodeKeys: readonly string[]
  readonly edgeKeys: readonly string[]
  constructor(
    readonly kind: 'conflict' | 'unsupported',
    message: string,
    nodeKeys: readonly string[] = [],
    edgeKeys: readonly string[] = []
  ) {
    super(message)
    this.name = 'DagConstraintError'
    this.nodeKeys = Object.freeze([...nodeKeys].sort(compareKeys))
    this.edgeKeys = Object.freeze([...edgeKeys].sort(compareKeys))
  }
}
function id(value: GraphId): string {
  if (
    typeof value !== 'string' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  )
    throw new TypeError('DAG IDs must be strings or finite numbers.')
  return String(value)
}
function budget(value: number, hard: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > hard)
    throw new RangeError(`${name} must be an integer from one to ${hard}.`)
  return value
}
/** Deterministic bounded Kahn pass; binary heap avoids quadratic ready queues. */
function ordered(
  keys: readonly string[],
  arcs: ReadonlyMap<string, readonly string[]>,
  compare: (a: string, b: string) => number = compareKeys
): string[] {
  const degree = new Map(keys.map((key) => [key, 0]))
  for (const key of keys)
    for (const next of arcs.get(key) ?? [])
      degree.set(next, degree.get(next)! + 1)
  const heap: string[] = []
  const push = (key: string) => {
    let i = heap.length
    heap.push(key)
    while (i > 0) {
      const p = (i - 1) >>> 1
      if (compare(heap[p], key) <= 0) break
      heap[i] = heap[p]
      i = p
    }
    heap[i] = key
  }
  for (const key of keys) if (degree.get(key) === 0) push(key)
  const result: string[] = []
  while (heap.length) {
    const key = heap[0],
      last = heap.pop()!
    if (heap.length) {
      let i = 0
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        if (
          child + 1 < heap.length &&
          compare(heap[child + 1], heap[child]) < 0
        )
          child++
        if (compare(last, heap[child]) <= 0) break
        heap[i] = heap[child]
        i = child
      }
      heap[i] = last
    }
    result.push(key)
    for (const next of arcs.get(key) ?? []) {
      degree.set(next, degree.get(next)! - 1)
      if (degree.get(next) === 0) push(next)
    }
  }
  return result
}

/** Exact business ranks and measured row packing; no crossing optimization. */
export class ConstrainedDagLayout<
  N = unknown,
  E = unknown
> implements GraphLayout<N, E> {
  readonly name = 'constrained-dag'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    measuresNodes: true,
    edgeRoutes: false,
    labelPlacements: false
  })
  private readonly common
  private readonly direction
  private readonly rankSpacing
  private readonly maxLayers
  private readonly constraints
  private readonly stability
  private diagnostics: ConstrainedDagDiagnostics | null = null
  constructor(options: ConstrainedDagLayoutOptions = {}) {
    this.direction = options.direction ?? 'TB'
    if (!['TB', 'BT', 'LR', 'RL'].includes(this.direction))
      throw new TypeError('Invalid DAG direction.')
    this.rankSpacing = structuralGap(
      options.rankSpacing ?? 80,
      'DAG rank spacing'
    )
    if (this.rankSpacing === 0)
      throw new RangeError('DAG rank spacing must be positive.')
    this.maxLayers = budget(options.maxLayers ?? 1024, 10000, 'DAG maxLayers')
    const maxConstraints = budget(
      options.maxConstraints ?? 50000,
      200000,
      'DAG maxConstraints'
    )
    this.common = normalizeStructuralOptions({
      origin: options.center,
      nodeGap: options.nodeSpacing ?? 50,
      maxNodes: options.maxNodes,
      maxEdges: options.maxEdges
    })
    if (
      (options.fixedNodeKeys?.length ?? 0) ||
      (options.controlledNodeKeys?.length ?? 0)
    )
      throw new DagConstraintError(
        'unsupported',
        'Constrained DAG layout does not support coordinate pins.'
      )
    const input = options.constraints ?? {}
    const allowed = new Set(['layers', 'roots', 'sinks', 'order', 'edgeSpans'])
    let count = 0
    for (const key of Reflect.ownKeys(input)) {
      if (typeof key !== 'string' || !allowed.has(key))
        throw new DagConstraintError(
          'unsupported',
          `Unsupported DAG constraint family: ${String(key)}.`
        )
    }
    // Read each family once: a getter must not swap a small validated array
    // for an unbounded array between counting and compilation.
    const constraints: DagConstraints = {
      layers: input.layers,
      roots: input.roots,
      sinks: input.sinks,
      order: input.order,
      edgeSpans: input.edgeSpans
    }
    // Count all consumed families, including non-enumerable/inherited fields,
    // before copying or compiling their contents.
    for (const key of allowed) {
      const value = constraints[key as keyof DagConstraints]
      if (value === undefined) continue
      if (!Array.isArray(value))
        throw new TypeError(`DAG ${key} must be an array.`)
      count += value.length
    }
    if (count > maxConstraints)
      throw new RangeError('DAG constraint budget exceeded.')
    const stability = options.stability
    if (stability) {
      const baseline = stability.baseline
      const entries = baseline.nodes
      if (!Array.isArray(entries) || entries.length > this.common.maxNodes)
        throw new RangeError('Hierarchy baseline node budget exceeded.')
      count += entries.length
      if (count > maxConstraints)
        throw new RangeError('DAG constraint budget exceeded.')
      const rankPolicy = stability.rankPolicy ?? 'prefer'
      if (rankPolicy !== 'prefer' && rankPolicy !== 'exact')
        throw new TypeError('Invalid hierarchy rank policy.')
      const baselineView = baseline.view
      const view = baselineView && {
        id: baselineView.id,
        version: baselineView.version
      }
      if (
        view &&
        (typeof view.id !== 'string' ||
          !Number.isSafeInteger(view.version) ||
          view.version < 0)
      )
        throw new TypeError('Invalid hierarchy baseline view.')
      const seen = new Set<string>()
      this.stability = Object.freeze({
        rankPolicy,
        view: view && Object.freeze(view),
        nodes: Object.freeze(
          entries.map((entry) => {
            const nodeId = id(entry.id)
            if (typeof entry.key !== 'string' || seen.has(entry.key))
              throw new TypeError(
                'Invalid or duplicate hierarchy baseline key.'
              )
            seen.add(entry.key)
            return Object.freeze({
              id: nodeId,
              key: entry.key,
              layer:
                budget(
                  entry.layer + 1,
                  this.maxLayers,
                  'Hierarchy layer plus one'
                ) - 1
            })
          })
        )
      })
    }
    this.constraints = Object.freeze({
      layers: Object.freeze(
        (constraints.layers ?? []).map((c) =>
          Object.freeze({
            key: id(c.nodeId),
            layer: budget(c.layer + 1, this.maxLayers, 'DAG layer plus one') - 1
          })
        )
      ),
      roots: Object.freeze((constraints.roots ?? []).map(id)),
      sinks: Object.freeze((constraints.sinks ?? []).map(id)),
      order: Object.freeze(
        (constraints.order ?? []).map((c) =>
          Object.freeze({ before: id(c.before), after: id(c.after) })
        )
      ),
      edgeSpans: Object.freeze(
        (constraints.edgeSpans ?? []).map((c) =>
          Object.freeze({
            key: id(c.edgeId),
            span: budget(c.minLayers, this.maxLayers, 'DAG minimum span')
          })
        )
      )
    })
  }
  get configurationKey(): string | undefined {
    return this.stability
      ? undefined
      : JSON.stringify([
          this.common,
          this.direction,
          this.rankSpacing,
          this.maxLayers,
          this.constraints
        ])
  }
  getDiagnostics(): ConstrainedDagDiagnostics | null {
    return this.diagnostics
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    if (
      context?.output?.edgeRoutes === 'required' ||
      context?.output?.labelPlacements === 'required'
    )
      throw new DagConstraintError(
        'unsupported',
        'Constrained DAG layout returns positions only.'
      )
    const graph = prepareStructuralGraph(snapshot, context, this.common)
    const nodes = new Map(
      graph.nodes.map((n) => [id(n.source.id), n.source.key])
    )
    if (this.stability) {
      const view = 'view' in snapshot ? snapshot.view : undefined
      if (
        this.stability.view?.id !== view?.id ||
        this.stability.view?.version !== view?.version
      )
        throw new DagConstraintError(
          'conflict',
          'Hierarchy baseline view mismatch.'
        )
      for (const entry of this.stability.nodes)
        if (nodes.get(entry.id) !== entry.key)
          throw new DagConstraintError(
            'conflict',
            'Hierarchy baseline identity mismatch.',
            [entry.key]
          )
    }
    const edges = new Map(snapshot.edges.map((e) => [id(e.id), e]))
    const nodeKey = (value: string) => {
      const key = nodes.get(value)
      if (key === undefined)
        throw new DagConstraintError(
          'conflict',
          `DAG constraint references unknown active node ${JSON.stringify(value)}.`
        )
      return key
    }
    const keys = graph.nodes.map((n) => n.source.key)
    const arcs = new Map(keys.map((key) => [key, [] as string[]]))
    const spans = new Map<string, number>()
    for (const c of this.constraints.edgeSpans) {
      const edge = edges.get(c.key)
      if (!edge)
        throw new DagConstraintError(
          'conflict',
          `DAG constraint references unknown active edge ${JSON.stringify(c.key)}.`
        )
      spans.set(edge.key, Math.max(spans.get(edge.key) ?? 1, c.span))
    }
    for (const edge of snapshot.edges) {
      if (!edge.directed)
        throw new DagConstraintError(
          'unsupported',
          'DAG layout requires directed edges.',
          [],
          [edge.key]
        )
      if (edge.sourceKey === edge.targetKey)
        throw new DagConstraintError(
          'conflict',
          'DAG layout rejects self-loops.',
          [edge.sourceKey],
          [edge.key]
        )
      arcs.get(edge.sourceKey)!.push(edge.targetKey)
    }
    const topological = ordered(keys, arcs)
    if (topological.length !== keys.length) {
      const visited = new Set(topological),
        blocked = keys.filter((key) => !visited.has(key))
      throw new DagConstraintError(
        'conflict',
        'DAG contains a directed cycle (reported keys include blocked descendants).',
        blocked,
        snapshot.edges
          .filter((e) => !visited.has(e.sourceKey) && !visited.has(e.targetKey))
          .map((e) => e.key)
      )
    }
    const anchors = new Map<string, number>()
    const anchor = (key: string, layer: number) => {
      if (anchors.has(key) && anchors.get(key) !== layer)
        throw new DagConstraintError(
          'conflict',
          'Incompatible exact DAG layers.',
          [key]
        )
      anchors.set(key, layer)
    }
    for (const c of this.constraints.layers) anchor(nodeKey(c.key), c.layer)
    const roots = [...new Set(this.constraints.roots.map(nodeKey))].sort(
      compareKeys
    )
    const sinks = [...new Set(this.constraints.sinks.map(nodeKey))].sort(
      compareKeys
    )
    for (const key of roots) {
      if (graph.incoming.get(key)!.length)
        throw new DagConstraintError(
          'conflict',
          'Explicit DAG root has incoming edges.',
          [key]
        )
      anchor(key, 0)
    }
    for (const key of sinks)
      if (graph.outgoing.get(key)!.length)
        throw new DagConstraintError(
          'conflict',
          'Explicit DAG sink has outgoing edges.',
          [key]
        )
    const hints = new Map(
      this.stability?.nodes.map((entry) => [entry.key, entry.layer])
    )
    if (this.stability?.rankPolicy === 'exact')
      for (const [key, layer] of hints) anchor(key, layer)
    // Only the opt-in path needs reverse feasibility bounds for soft hints.
    const upper = new Map<string, number>()
    if (this.stability)
      for (let index = topological.length - 1; index >= 0; index--) {
        const key = topological[index]
        let maximum = anchors.get(key) ?? this.maxLayers - 1
        for (const arc of graph.outgoing.get(key)!)
          maximum = Math.min(
            maximum,
            upper.get(arc.nodeKey)! - (spans.get(arc.edgeKey) ?? 1)
          )
        upper.set(key, maximum)
      }
    const ranks = new Map<string, number>()
    for (const key of topological) {
      let minimum = 0
      for (const arc of graph.incoming.get(key)!)
        minimum = Math.max(
          minimum,
          ranks.get(arc.nodeKey)! + (spans.get(arc.edgeKey) ?? 1)
        )
      const preferred = hints.get(key)
      const rank =
        anchors.get(key) ??
        (preferred === undefined
          ? minimum
          : Math.max(minimum, Math.min(preferred, upper.get(key)!)))
      if (rank < minimum)
        throw new DagConstraintError(
          'conflict',
          'Exact DAG layer violates an incoming minimum span.',
          [key],
          graph.incoming.get(key)!.map((arc) => arc.edgeKey)
        )
      if (rank >= this.maxLayers)
        throw new RangeError('DAG ranks exceed maxLayers.')
      ranks.set(key, rank)
    }
    let lastRank = 0
    for (const rank of ranks.values()) lastRank = Math.max(lastRank, rank)
    for (const key of sinks) {
      if (anchors.has(key) && anchors.get(key) !== lastRank)
        throw new DagConstraintError(
          'conflict',
          'Exact DAG sink layer is not the final global rank.',
          [key]
        )
      ranks.set(key, lastRank)
    }
    const orderArcs = new Map(keys.map((key) => [key, [] as string[]]))
    for (const c of this.constraints.order) {
      const before = nodeKey(c.before),
        after = nodeKey(c.after)
      if (
        !anchors.has(before) ||
        !anchors.has(after) ||
        anchors.get(before) !== anchors.get(after)
      )
        throw new DagConstraintError(
          'unsupported',
          'DAG order requires equal explicit layers/roots for both nodes.',
          [before, after]
        )
      orderArcs.get(before)!.push(after)
    }
    const priorOrder = new Map(
      this.stability?.nodes.map((entry, index) => [entry.key, index])
    )
    const rowOrder = ordered(
      keys,
      orderArcs,
      (a, b) =>
        (priorOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (priorOrder.get(b) ?? Number.MAX_SAFE_INTEGER) || compareKeys(a, b)
    )
    if (rowOrder.length !== keys.length) {
      const visited = new Set(rowOrder)
      throw new DagConstraintError(
        'conflict',
        'Cyclic DAG within-layer order.',
        keys.filter((key) => !visited.has(key))
      )
    }
    const rows = new Map<number, string[]>()
    for (const key of rowOrder) {
      const rank = ranks.get(key)!
      if (!rows.has(rank)) rows.set(rank, [])
      rows.get(rank)!.push(key)
    }
    const horizontal = this.direction === 'LR' || this.direction === 'RL'
    const reverse = this.direction === 'BT' || this.direction === 'RL'
    const candidates = new Map<string, Point>()
    let flowStart = 0,
      priorRank = -1
    const rankDiagnostics: { layer: number; nodeKeys: readonly string[] }[] = []
    for (const [rank, members] of [...rows].sort((a, b) => a[0] - b[0])) {
      if (priorRank >= 0) flowStart += this.rankSpacing * (rank - priorRank)
      let depth = 0,
        width = 0
      const boxes = members.map((key) => {
        const g = graph.byKey.get(key)!.geometry
        const crossBefore = horizontal
          ? g.size.height / 2 + g.padding.top
          : g.size.width / 2 + g.padding.left
        const crossAfter = horizontal
          ? g.size.height / 2 + g.padding.bottom
          : g.size.width / 2 + g.padding.right
        const flowBefore = horizontal
          ? g.size.width / 2 + g.padding.left
          : g.size.height / 2 + g.padding.top
        const flowAfter = horizontal
          ? g.size.width / 2 + g.padding.right
          : g.size.height / 2 + g.padding.bottom
        depth = Math.max(depth, flowBefore + flowAfter)
        width += crossBefore + crossAfter
        return { key, crossBefore, crossAfter, flowBefore, flowAfter }
      })
      width += Math.max(0, members.length - 1) * this.common.nodeGap
      let cross = -width / 2
      for (const box of boxes) {
        // Reflect placement intervals, not asymmetric bodies or their center semantics.
        const flow = reverse
          ? -flowStart - box.flowAfter
          : flowStart + box.flowBefore
        candidates.set(
          box.key,
          horizontal
            ? structuralPoint(flow, cross + box.crossBefore)
            : structuralPoint(cross + box.crossBefore, flow)
        )
        cross += box.crossBefore + box.crossAfter + this.common.nodeGap
      }
      flowStart += depth
      structuralPoint(flowStart, width)
      priorRank = rank
      rankDiagnostics.push(
        Object.freeze({ layer: rank, nodeKeys: Object.freeze([...members]) })
      )
    }
    const boxes = graph.nodes.map((n) => ({
      position: candidates.get(n.source.key)!,
      size: n.geometry.size,
      padding: n.geometry.padding
    }))
    const bounds = boundsFromGeometryBoxes(boxes)
    const offset = {
      x:
        this.common.origin.x - (bounds ? bounds.minX / 2 + bounds.maxX / 2 : 0),
      y: this.common.origin.y - (bounds ? bounds.minY / 2 + bounds.maxY / 2 : 0)
    }
    const positions = graph.nodes.map((n) => ({
      id: n.source.id,
      key: n.source.key,
      position: structuralPoint(
        candidates.get(n.source.key)!.x + offset.x,
        candidates.get(n.source.key)!.y + offset.y
      )
    }))
    const finalBounds = boundsFromGeometryBoxes(
      graph.nodes.map((n, i) => ({
        position: positions[i].position,
        size: n.geometry.size,
        padding: n.geometry.padding
      }))
    )
    if (finalBounds) {
      structuralPoint(finalBounds.minX, finalBounds.minY)
      structuralPoint(finalBounds.maxX, finalBounds.maxY)
    }
    const result = freezeLayoutResult(
      positions,
      finalBounds,
      graph.measured ? graph.geometry.provenance : undefined
    )
    this.diagnostics = Object.freeze({
      ranks: Object.freeze(rankDiagnostics),
      rootKeys: Object.freeze(roots),
      sinkKeys: Object.freeze(sinks),
      pointNodeKeys: graph.pointNodeKeys
    })
    return result
  }
}

/**
 * Creates a layered layout for directed graphs without cycles that keeps your
 * rank and order constraints.
 */
export function createConstrainedDagLayout<N = unknown, E = unknown>(
  options: ConstrainedDagLayoutOptions = {}
): ConstrainedDagLayout<N, E> {
  return new ConstrainedDagLayout<N, E>(options)
}
