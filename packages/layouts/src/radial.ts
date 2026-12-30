import type { GraphId, GraphNode } from '@graphspotlight/core'
import type {
  GraphLayout,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import {
  compareSiblings,
  normalizeSiblingOrder,
  type SiblingOrder
} from './sibling-order.js'
import {
  STRUCTURAL_CLEARANCE,
  compareKeys,
  finishStructural,
  normalizeStructuralOptions,
  prepareStructuralGraph,
  structuralGap,
  structuralPoint,
  type StructuralGraph,
  type StructuralLayoutOptions,
  type StructuralOptions
} from './structural.js'
import { withOutward } from './utils.js'
import { placeWedges, type WedgeOptions } from './radial-wedges.js'
import { placeByLinks, turnForNames } from './radial-links.js'

export type RadialTraversal = 'undirected' | 'outgoing' | 'incoming'
export interface RadialLayoutOptions extends StructuralLayoutOptions {
  /**
   * The node in the middle. By default, the one with the most neighbors, or with
   * a direction, the first one that nothing leads to.
   */
  readonly rootId?: GraphId
  readonly traversal?: RadialTraversal
  /**
   * Where the nodes of a ring go. `'links'` puts them close to the nodes they
   * are linked with, so that few edges cross. `'subtree'` keeps the nodes below
   * a node together in one wedge, so that the edges of a tree do not cross.
   * `'even'` spreads them evenly, in the order of `siblingOrder`. By default, a
   * tree uses `'subtree'`, and any other graph uses `'links'`, or `'even'` if
   * you set `siblingOrder`. Parts that are not connected decide for themselves.
   */
  readonly placement?: 'links' | 'even' | 'subtree'
  /**
   * `'id'` (default) sorts the nodes of a ring, or below the same node, by ID,
   * and `p6` stands before `p10`. `'data'` takes the order of `nodes`. With
   * `placement: 'links'`, the edges decide.
   */
  readonly siblingOrder?: SiblingOrder
  readonly ringGap?: number
  /**
   * The angle of the first node on the inner ring. Default 0. With
   * `placement: 'links'`, the default turns the picture so that few edges run
   * through the names below the nodes.
   */
  readonly startAngle?: number
  /** Same mathematical angle convention as CircularLayout. */
  readonly direction?: 'clockwise' | 'counterclockwise'
}
export interface ConcentricLayoutOptions<
  N = unknown,
  E = unknown
> extends StructuralLayoutOptions {
  /** Application-owned pure callback; exact equal values share one ring. */
  readonly metric?: (node: GraphNode<N>, snapshot: LayoutInput<N, E>) => number
  readonly order?: 'ascending' | 'descending'
  readonly ringGap?: number
  readonly startAngle?: number
  readonly direction?: 'clockwise' | 'counterclockwise'
}
export interface RadialRingDiagnostic {
  /** BFS distance only for reachable radial rings; never a metric ring index. */
  readonly distance: number | null
  readonly level: number
  readonly metric: number | null
  readonly radius: number
  readonly nodeKeys: readonly string[]
  readonly unreachable: boolean
}
export interface RadialComponentDiagnostic {
  readonly nodeKeys: readonly string[]
  readonly rootId: GraphId | null
  readonly rootKey: string | null
  readonly center: { readonly x: number; readonly y: number }
  readonly rings: readonly RadialRingDiagnostic[]
}
export interface RadialLayoutDiagnostics {
  readonly components: readonly RadialComponentDiagnostic[]
  readonly fixedNodeKeys: readonly string[]
  readonly pointNodeKeys: readonly string[]
  readonly unreachableNodeKeys: readonly string[]
}
interface RingOptions {
  readonly common: StructuralOptions
  readonly ringGap: number
  readonly startAngle: number
  readonly direction: 'clockwise' | 'counterclockwise'
}
interface Ring {
  level: number
  metric: number | null
  keys: readonly string[]
  unreachable: boolean
}
function normalizeRings(
  options: StructuralLayoutOptions &
    Pick<RadialLayoutOptions, 'ringGap' | 'startAngle' | 'direction'>
): RingOptions {
  const start = options.startAngle ?? 0,
    direction = options.direction ?? 'counterclockwise'
  if (
    !Number.isFinite(start) ||
    !['clockwise', 'counterclockwise'].includes(direction)
  )
    throw new TypeError(
      'Radial angle must be finite and direction must be clockwise or counterclockwise.'
    )
  const tau = Math.PI * 2
  return Object.freeze({
    common: normalizeStructuralOptions(options),
    ringGap: structuralGap(options.ringGap ?? 48, 'Ring gap'),
    startAngle: ((start % tau) + tau) % tau,
    direction
  })
}
function placeRings<N, E>(
  graph: StructuralGraph<N, E>,
  rings: readonly Ring[],
  options: RingOptions,
  positions: Map<string, { x: number; y: number }>
): readonly RadialRingDiagnostic[] {
  let previousRadius = 0,
    previousBody = 0
  return Object.freeze(
    rings.map((ring, index) => {
      let maxBody = 0
      for (const key of ring.keys)
        maxBody = Math.max(maxBody, graph.byKey.get(key)!.radius)
      const circumference = evenRadius(ring.keys.length, maxBody, options)
      const radius =
        index === 0
          ? circumference
          : Math.max(
              circumference,
              previousRadius +
                previousBody +
                maxBody +
                options.ringGap +
                STRUCTURAL_CLEARANCE
            )
      if (!Number.isFinite(radius) || radius > 1_000_000_000)
        throw new RangeError(
          'Radial ring radius exceeds representable geometry.'
        )
      const multiplier = options.direction === 'clockwise' ? -1 : 1
      ring.keys.forEach((key, i) => {
        const angle =
          options.startAngle + (multiplier * 2 * Math.PI * i) / ring.keys.length
        positions.set(
          key,
          structuralPoint(
            options.common.origin.x + Math.cos(angle) * radius,
            options.common.origin.y + Math.sin(angle) * radius
          )
        )
      })
      previousRadius = radius
      previousBody = maxBody
      return freezeRing(ring, radius)
    })
  )
}
/**
 * The angles of the nodes, if their positions come from these rings. Then the
 * picture can stay calm after a small change.
 */
function findPreviousAngles<N, E>(
  graph: StructuralGraph<N, E>,
  rings: readonly RadialRingDiagnostic[],
  multiplier: number
): ReadonlyMap<string, number> | undefined {
  const positionOf = (key: string) => graph.byKey.get(key)!.source.position
  const center = positionOf(rings[0].nodeKeys[0])
  if (!center) return undefined
  const angles = new Map<string, number>()
  let total = 0
  let onRing = 0
  rings.forEach(({ nodeKeys, radius }, level) => {
    if (level === 0) return
    const inner = (rings[level - 1].radius + radius) / 2
    const outer = (radius + (rings[level + 1]?.radius ?? 2 * radius)) / 2
    for (const key of nodeKeys) {
      total++
      const position = positionOf(key)
      if (!position) continue
      const x = position.x - center.x
      const y = position.y - center.y
      const distance = Math.hypot(x, y)
      if (distance > inner && distance < outer) onRing++
      angles.set(key, multiplier * Math.atan2(y, x))
    }
  })
  return angles.size >= total / 2 && onRing >= 0.8 * angles.size
    ? angles
    : undefined
}
/** Rings on which every node is close to those that it is linked with. */
function placeLinked<N, E>(
  graph: StructuralGraph<N, E>,
  rings: readonly Ring[],
  options: RingOptions,
  positions: Map<string, { x: number; y: number }>,
  /** Whether the picture may turn to make room for names. */
  turns: boolean,
  ends: ReadonlySet<string>
): readonly RadialRingDiagnostic[] {
  // The radii do not depend on where the nodes of a ring are.
  const records = placeRings(graph, rings, options, positions)
  const ringOf = new Map(
    rings.flatMap(({ keys }, level) => keys.map((key) => [key, level] as const))
  )
  const links = [...ringOf.keys()].flatMap((key) =>
    graph.weak
      .get(key)!
      .filter((other) => compareKeys(key, other) < 0)
      .map((other) => [key, other] as const)
  )
  const multiplier = options.direction === 'clockwise' ? -1 : 1
  const { angles, isKept } = placeByLinks({
    rings: rings.map(({ keys }) => keys),
    radii: records.map(({ radius }) => radius),
    links,
    body: (key) => graph.byKey.get(key)!.radius,
    nodeGap: options.common.nodeGap + STRUCTURAL_CLEARANCE,
    previous: findPreviousAngles(graph, records, multiplier)
  })
  const { origin } = options.common
  const place = (turn: number) => {
    for (const [key, level] of ringOf) {
      const angle = turn + multiplier * angles.get(key)!
      const { radius } = records[level]
      positions.set(
        key,
        structuralPoint(
          origin.x + Math.cos(angle) * radius,
          origin.y + Math.sin(angle) * radius
        )
      )
    }
  }
  if (turns && isKept) {
    place(0)
    return records
  }
  const first = rings[1]?.keys[0]
  const start =
    options.startAngle -
    (first === undefined ? 0 : multiplier * angles.get(first)!)
  place(start)
  if (turns) {
    const root = rings[0].keys[0]
    // The name of a node at the border goes outside.
    place(
      start +
        turnForNames(positions, links, (key) =>
          key === root ? 4 : ends.has(key) ? 0 : 1
        )
    )
  }
  return records
}
/** The radius at which this many nodes of one size fit on a ring. */
function evenRadius(count: number, body: number, options: RingOptions): number {
  return count > 1
    ? (2 * body + options.common.nodeGap + STRUCTURAL_CLEARANCE) /
        (2 * Math.sin(Math.PI / count))
    : 0
}
function freezeRing(ring: Ring, radius: number): RadialRingDiagnostic {
  return Object.freeze({
    level: ring.level,
    distance: ring.metric === null && !ring.unreachable ? ring.level : null,
    metric: ring.metric,
    radius,
    nodeKeys: Object.freeze([...ring.keys]),
    unreachable: ring.unreachable
  })
}
/** Rings with one wedge for each subtree. Unreachable nodes go around them. */
function placeSubtrees<N, E>(
  graph: StructuralGraph<N, E>,
  tree: Pick<WedgeOptions, 'root' | 'children'>,
  unreachable: readonly string[],
  options: RingOptions,
  positions: Map<string, { x: number; y: number }>
): readonly RadialRingDiagnostic[] {
  const body = (key: string) => graph.byKey.get(key)!.radius
  const ringGap = options.ringGap + STRUCTURAL_CLEARANCE
  const { rings, radii, angles } = placeWedges({
    ...tree,
    body,
    nodeGap: options.common.nodeGap + STRUCTURAL_CLEARANCE,
    ringGap
  })
  const multiplier = options.direction === 'clockwise' ? -1 : 1
  const { origin } = options.common
  const place = (key: string, radius: number, turn: number) => {
    const angle = options.startAngle + multiplier * turn
    positions.set(
      key,
      structuralPoint(
        origin.x + Math.cos(angle) * radius,
        origin.y + Math.sin(angle) * radius
      )
    )
  }
  const records = rings.map((keys, level) => {
    for (const key of keys) place(key, radii[level], angles.get(key) ?? 0)
    return freezeRing(
      { level, keys, metric: null, unreachable: false },
      radii[level]
    )
  })
  if (unreachable.length > 0) {
    const widest = (keys: readonly string[]) =>
      keys.reduce((largest, key) => Math.max(largest, body(key)), 0)
    const outer = widest(unreachable)
    const radius = Math.max(
      evenRadius(unreachable.length, outer, options),
      radii[radii.length - 1] +
        widest(rings[rings.length - 1]) +
        outer +
        ringGap
    )
    unreachable.forEach((key, index) =>
      place(key, radius, (2 * Math.PI * index) / unreachable.length)
    )
    records.push(
      freezeRing(
        {
          level: rings.length,
          keys: unreachable,
          metric: null,
          unreachable: true
        },
        radius
      )
    )
  }
  return Object.freeze(records)
}
/** Whether no edges lead back to nodes that are already connected. */
function isTree<N, E>(
  graph: StructuralGraph<N, E>,
  component: readonly string[]
): boolean {
  const ends = component.reduce(
    (sum, key) => sum + graph.weak.get(key)!.length,
    0
  )
  return ends === 2 * (component.length - 1)
}
function outwardFromCenters(
  result: LayoutResult,
  { components }: RadialLayoutDiagnostics,
  /** The nodes with nothing behind them. */
  ends: ReadonlySet<string>
): LayoutResult {
  const centers = new Map(
    components.flatMap(({ nodeKeys, center }) =>
      nodeKeys.map((key) => [key, center] as const)
    )
  )
  return withOutward(result, (key) =>
    ends.has(key) ? centers.get(key) : undefined
  )
}
function rootKey<N, E>(
  graph: StructuralGraph<N, E>,
  component: readonly string[],
  traversal: RadialTraversal
): string {
  if (traversal === 'undirected') {
    // The node with the most neighbors, so that few rings are needed.
    const degree = (key: string) => graph.weak.get(key)!.length
    return component.reduce((best, key) =>
      degree(key) > degree(best) ? key : best
    )
  }
  const parents = traversal === 'outgoing' ? graph.incoming : graph.outgoing
  return (
    component.find((key) =>
      parents.get(key)!.every((arc) => arc.nodeKey === key)
    ) ?? component[0]
  )
}

/** BFS rings with measured-body clearance and deterministic weak-component packing. */
export class RadialLayout<N = unknown, E = unknown> implements GraphLayout<
  N,
  E
> {
  readonly name = 'radial'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    measuresNodes: true,
    edgeRoutes: false,
    labelPlacements: false
  })
  private readonly rings: RingOptions
  private readonly rootId: GraphId | undefined
  private readonly traversal: RadialTraversal
  private readonly siblingOrder: SiblingOrder
  private readonly placement: RadialLayoutOptions['placement']
  /** The placement of a part that is not a tree. */
  private readonly fallback: 'links' | 'even'
  private readonly turns: boolean
  private diagnostics: RadialLayoutDiagnostics | null = null
  constructor(options: RadialLayoutOptions = {}) {
    this.rings = normalizeRings(options)
    this.rootId = options.rootId
    this.traversal = options.traversal ?? 'undirected'
    if (
      !['undirected', 'outgoing', 'incoming'].includes(this.traversal) ||
      (this.rootId !== undefined &&
        ((typeof this.rootId !== 'string' && typeof this.rootId !== 'number') ||
          (typeof this.rootId === 'number' && !Number.isFinite(this.rootId))))
    )
      throw new TypeError('Invalid radial root or traversal.')
    this.siblingOrder = normalizeSiblingOrder(options.siblingOrder)
    this.placement = options.placement
    this.fallback = options.siblingOrder ? 'even' : 'links'
    this.turns = options.startAngle === undefined
    if (
      this.placement !== undefined &&
      !['links', 'even', 'subtree'].includes(this.placement)
    )
      throw new TypeError(
        'Radial placement must be "links", "even" or "subtree".'
      )
  }
  get configurationKey(): string {
    return JSON.stringify([
      this.rings,
      this.rootId,
      this.traversal,
      this.placement,
      this.siblingOrder,
      this.fallback,
      this.turns
    ])
  }
  getDiagnostics(): RadialLayoutDiagnostics | null {
    return this.diagnostics
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    const graph = prepareStructuralGraph(snapshot, context, this.rings.common)
    const focused =
      this.rootId === undefined
        ? undefined
        : graph.nodes.find(
            (node) => String(node.source.id) === String(this.rootId)
          )?.source.key
    if (this.rootId !== undefined && focused === undefined)
      throw new Error('Radial root ID is not in the active graph.')
    const components = [...graph.components].sort(
      (a, b) =>
        (focused !== undefined
          ? (a.includes(focused) ? -1 : 0) - (b.includes(focused) ? -1 : 0)
          : 0) || compareKeys(a[0], b[0])
    )
    const compare = compareSiblings(snapshot, this.siblingOrder)
    const positions = new Map<string, { x: number; y: number }>(),
      records: Array<Omit<RadialComponentDiagnostic, 'center'>> = [],
      unreachable: string[] = [],
      ends = new Set<string>()
    for (const component of components) {
      const root =
        focused !== undefined && component.includes(focused)
          ? focused
          : rootKey(graph, component, this.traversal)
      const distance = new Map([[root, 0]]),
        children = new Map(component.map((key) => [key, [] as string[]])),
        queue = [root]
      for (let index = 0; index < queue.length; index++) {
        const key = queue[index],
          neighbors =
            this.traversal === 'undirected'
              ? graph.weak.get(key)!
              : (this.traversal === 'outgoing'
                  ? graph.outgoing
                  : graph.incoming
                )
                  .get(key)!
                  .map((arc) => arc.nodeKey)
        for (const neighbor of [...neighbors].sort(compare))
          if (!distance.has(neighbor)) {
            distance.set(neighbor, distance.get(key)! + 1)
            children.get(key)!.push(neighbor)
            queue.push(neighbor)
          }
      }
      for (const [key, below] of children) if (!below.length) ends.add(key)
      const grouped = new Map<number, string[]>()
      const ordered = [...component].sort(compare)
      for (const key of ordered) {
        const level = distance.get(key)
        if (level === undefined) continue
        const ring = grouped.get(level) ?? []
        ring.push(key)
        grouped.set(level, ring)
      }
      const ringList: Ring[] = [...grouped]
        .sort(([a], [b]) => a - b)
        .map(([level, keys]) => ({
          level,
          keys,
          metric: null,
          unreachable: false
        }))
      const missing = ordered.filter((key) => !distance.has(key))
      if (missing.length) {
        unreachable.push(...missing)
        ringList.push({
          level: ringList.length,
          keys: missing,
          metric: null,
          unreachable: true
        })
      }
      const placement =
        this.placement ?? (isTree(graph, component) ? 'subtree' : this.fallback)
      records.push(
        Object.freeze({
          nodeKeys: Object.freeze([...component]),
          rootKey: root,
          rootId: graph.byKey.get(root)!.source.id,
          rings:
            placement === 'subtree'
              ? placeSubtrees(
                  graph,
                  { root, children },
                  missing,
                  this.rings,
                  positions
                )
              : placement === 'links'
                ? placeLinked(
                    graph,
                    ringList,
                    this.rings,
                    positions,
                    this.turns,
                    ends
                  )
                : placeRings(graph, ringList, this.rings, positions)
        })
      )
    }
    const finished = finishStructural(
      graph,
      positions,
      records[0]?.rootKey ?? undefined
    )
    this.diagnostics = Object.freeze({
      components: Object.freeze(
        records.map((record) => {
          const delta = finished.translations.get(record.nodeKeys[0])!
          return Object.freeze({
            ...record,
            center: structuralPoint(
              this.rings.common.origin.x + delta.x,
              this.rings.common.origin.y + delta.y
            )
          })
        })
      ),
      fixedNodeKeys: finished.fixedNodeKeys,
      pointNodeKeys: graph.pointNodeKeys,
      unreachableNodeKeys: Object.freeze(unreachable.sort(compareKeys))
    })
    // Edges to the next ring leave the other nodes where a name would go.
    return outwardFromCenters(finished.result, this.diagnostics, ends)
  }
}

/** Equal metric values form concentric rings; no graph-distance interpretation. */
export class ConcentricLayout<N = unknown, E = unknown> implements GraphLayout<
  N,
  E
> {
  readonly name = 'concentric'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    measuresNodes: true,
    edgeRoutes: false,
    labelPlacements: false
  })
  private readonly rings: RingOptions
  private readonly metric: ConcentricLayoutOptions<N, E>['metric']
  private readonly order: 'ascending' | 'descending'
  private diagnostics: RadialLayoutDiagnostics | null = null
  constructor(options: ConcentricLayoutOptions<N, E> = {}) {
    this.rings = normalizeRings(options)
    this.metric = options.metric
    this.order = options.order ?? 'descending'
    if (
      (this.metric !== undefined && typeof this.metric !== 'function') ||
      !['ascending', 'descending'].includes(this.order)
    )
      throw new TypeError(
        'Concentric metric must be a pure function and order ascending or descending.'
      )
  }
  get configurationKey(): string | undefined {
    return this.metric ? undefined : JSON.stringify([this.rings, this.order])
  }
  getDiagnostics(): RadialLayoutDiagnostics | null {
    return this.diagnostics
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    const graph = prepareStructuralGraph(snapshot, context, this.rings.common),
      metrics = new Map<string, number>()
    for (const node of graph.nodes) {
      const metric = this.metric
        ? this.metric(node.source, snapshot)
        : graph.weak.get(node.source.key)!.length
      if (!Number.isFinite(metric))
        throw new TypeError('Concentric metric values must be finite.')
      metrics.set(node.source.key, metric)
    }
    const positions = new Map<string, { x: number; y: number }>(),
      records: Array<Omit<RadialComponentDiagnostic, 'center'>> = []
    for (const component of graph.components) {
      const groups = new Map<number, string[]>()
      for (const key of component) {
        const metric = metrics.get(key)!,
          ring = groups.get(metric) ?? []
        ring.push(key)
        groups.set(metric, ring)
      }
      const rings = [...groups]
        .sort(([a], [b]) => (this.order === 'descending' ? b - a : a - b))
        .map(([metric, keys], level) => ({
          level,
          metric,
          keys,
          unreachable: false
        }))
      records.push(
        Object.freeze({
          nodeKeys: Object.freeze([...component]),
          rootKey: null,
          rootId: null,
          rings: placeRings(graph, rings, this.rings, positions)
        })
      )
    }
    const finished = finishStructural(
      graph,
      positions,
      graph.components[0]?.[0]
    )
    this.diagnostics = Object.freeze({
      components: Object.freeze(
        records.map((record) => {
          const delta = finished.translations.get(record.nodeKeys[0])!
          return Object.freeze({
            ...record,
            center: structuralPoint(
              this.rings.common.origin.x + delta.x,
              this.rings.common.origin.y + delta.y
            )
          })
        })
      ),
      fixedNodeKeys: finished.fixedNodeKeys,
      pointNodeKeys: graph.pointNodeKeys,
      unreachableNodeKeys: Object.freeze([])
    })
    const ends = new Set(
      records.flatMap(({ rings }) => rings.at(-1)?.nodeKeys ?? [])
    )
    return outwardFromCenters(finished.result, this.diagnostics, ends)
  }
}

/**
 * Creates a layout that places nodes on rings around a root, by their distance
 * from it.
 */
export function createRadialLayout<N = unknown, E = unknown>(
  options: RadialLayoutOptions = {}
): RadialLayout<N, E> {
  return new RadialLayout<N, E>(options)
}

/**
 * Creates a layout that places nodes on rings around a common center, by the
 * value of `metric`.
 */
export function createConcentricLayout<N = unknown, E = unknown>(
  options: ConcentricLayoutOptions<N, E> = {}
): ConcentricLayout<N, E> {
  return new ConcentricLayout<N, E>(options)
}
