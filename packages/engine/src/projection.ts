import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'

import { compareEdgeKeys as compare } from './edge-aggregation.js'
import { readLimits } from './plain-config.js'

/**
 * Connects visible nodes that are linked through hidden ones. Name the nodes
 * and edges that may take part, or leave a list out to allow all of them.
 */
export interface GraphViewProjection {
  readonly id: string
  /** The nodes that can be connected. Without it, every visible node. */
  readonly terminalNodeIds?: readonly GraphId[]
  /**
   * The hidden nodes that a connection can go through. Without it, every hidden
   * node except those outside the time of a timeline or outside a neighborhood.
   */
  readonly viaNodeIds?: readonly GraphId[]
  /**
   * The edges that a connection can use, also when a filter hides them. Without
   * it, every edge that no edge filter hides.
   */
  readonly edgeIds?: readonly GraphId[]
  readonly maxHops?: number
  readonly maxFanout?: number
  readonly maxVisits?: number
  readonly maxOutputEdges?: number
  readonly maxWitnessItems?: number
}
type ListName = 'terminalNodeIds' | 'viaNodeIds' | 'edgeIds'
export type NormalizedProjection = Readonly<
  Required<Omit<GraphViewProjection, ListName>> &
    Pick<GraphViewProjection, ListName>
>
/** For `viewProjection`: connects what was linked through hidden nodes. */
const HIDDEN_NODE_BRIDGES: GraphViewProjection = Object.freeze({
  id: 'hidden-nodes',
  maxFanout: 1024,
  maxOutputEdges: 5000,
  maxWitnessItems: 100000
})
/**
 * The usual case of `viewProjection`: visible nodes that are connected through
 * hidden ones get an edge. It follows every change of the filters and the data.
 * Without options, it is always the same object.
 */
export const bridgeHiddenNodes = (
  options?: Partial<GraphViewProjection>
): GraphViewProjection =>
  options ? { ...HIDDEN_NODE_BRIDGES, ...options } : HIDDEN_NODE_BRIDGES
export interface ProjectionViewEdgeProvenance {
  readonly kind: 'projection'
  readonly visibleKey: string
  readonly projectionId: string
  readonly policy: 'one-shortest-path'
  readonly sourceNodeKeys: readonly string[]
  readonly sourceEdgeKeys: readonly string[]
  readonly witness: {
    readonly nodeKeys: readonly string[]
    readonly edgeKeys: readonly string[]
  }
}
export interface GraphViewProjectionReport {
  readonly projectionId: string
  readonly policy: 'one-shortest-path'
  readonly complete: boolean
  readonly limitedBy: readonly (
    'fanout' | 'visits' | 'outputs' | 'witness-items'
  )[]
  readonly visits: number
  readonly outputEdges: number
  readonly witnessItems: number
  readonly maxHops: number
  readonly inactiveTerminalKeys: readonly string[]
  readonly visibleViaKeys: readonly string[]
}
export class GraphViewProjectionError extends Error {
  constructor(
    readonly kind: 'invalid' | 'unsupported' | 'collision',
    message: string
  ) {
    super(message)
    this.name = 'GraphViewProjectionError'
  }
}
const limits = Object.freeze({
  maxHops: [4, 32],
  maxFanout: [64, 1024],
  maxVisits: [50000, 1000000],
  maxOutputEdges: [500, 5000],
  maxWitnessItems: [10000, 100000]
} as const)
function fail(message: string): never {
  throw new GraphViewProjectionError('invalid', message)
}
function key(value: unknown): string {
  if (
    typeof value !== 'string' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  )
    fail('Projection IDs must be strings or finite numbers.')
  return String(value)
}
function ids(
  value: unknown,
  cap: number,
  name: string
): readonly string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !(value.length <= cap))
    fail(`Projection ${name} must be an array with at most ${cap} IDs.`)
  const length = value.length
  const normalized = new Set<string>()
  for (let i = 0; i < length; i++) {
    const entry = Object.getOwnPropertyDescriptor(value, String(i))
    if (!entry || !('value' in entry))
      fail(`Projection ${name} must have no holes or accessors.`)
    normalized.add(key(entry.value))
  }
  return Object.freeze([...normalized].sort(compare))
}
/** Strict JSON-compatible config, copied once; no callbacks or opaque options. */
export function normalizeProjection(
  value: GraphViewProjection | undefined
): NormalizedProjection | undefined {
  if (value === undefined) return undefined
  const budgets = readLimits(
    'viewProjection',
    value,
    ['id', 'terminalNodeIds', 'viaNodeIds', 'edgeIds'],
    limits,
    fail
  )
  if (
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    value.id.length > 1024
  )
    fail('Projection id must be a nonempty bounded string.')
  const terminalNodeIds = ids(value.terminalNodeIds, 1000, 'terminals'),
    viaNodeIds = ids(value.viaNodeIds, 20000, 'intermediates'),
    edgeIds = ids(value.edgeIds, 100000, 'edges')
  const terminals = new Set(terminalNodeIds)
  if (viaNodeIds?.some((id) => terminals.has(id)))
    fail('Projection terminal and via IDs must be disjoint.')
  // A list that is left out stays out, also in saved views.
  return Object.freeze({
    id: value.id,
    ...(terminalNodeIds && { terminalNodeIds }),
    ...(viaNodeIds && { viaNodeIds }),
    ...(edgeIds && { edgeIds }),
    ...budgets
  })
}
export const projectionViewEdgeId = (
  projectionId: string,
  sourceKey: string,
  targetKey: string
): string =>
  JSON.stringify(['graphora', 'projection', projectionId, sourceKey, targetKey])

/**
 * One shortest eligible witness per ordered pair, within explicit budgets. A
 * path of edges without direction counts once for both. Without a
 * list of its own, it goes through all hidden nodes but the `gone` ones and
 * uses the `evidence` edges.
 */
export function evaluateProjection<N, E>(
  source: GraphSnapshot<N, E>,
  visibleNodes: readonly GraphNode<N>[],
  visibleEdges: readonly GraphEdge<E>[],
  config: NormalizedProjection,
  gone: ReadonlySet<string>,
  evidence: readonly GraphEdge<E>[]
) {
  if (source.nodes.length > 20000 || source.edges.length > 100000)
    fail(
      'Projection source exceeds hard indexing limits (20k nodes / 100k edges).'
    )
  const nodeByKey = new Map(source.nodes.map((n) => [n.key, n])),
    edgeByKey = new Map(source.edges.map((e) => [e.key, e]))
  const visible = new Set(visibleNodes.map((n) => n.key))
  const isVisible = ({ key }: { key: string }) => visible.has(key)
  const resolve =
    <Item>(items: ReadonlyMap<string, Item>) =>
    (id: GraphId): Item =>
      items.get(String(id)) ??
      fail(`Unknown projection source item ${JSON.stringify(id)}.`)
  const keysOf = (items: readonly { key: string }[]) =>
    Object.freeze(items.map(({ key }) => key))
  const byKey = (a: { key: string }, b: { key: string }) =>
    compare(a.key, b.key)
  const terminals = (
    config.terminalNodeIds?.map(resolve(nodeByKey)) ?? [...visibleNodes]
  ).sort(byKey)
  const viaNodes = config.viaNodeIds?.map(resolve(nodeByKey))
  const terminalKeys = new Set(keysOf(terminals))
  // Visible nodes stop the search, so they never count as hidden ones.
  const via = viaNodes && new Set(keysOf(viaNodes))
  const adjacency = new Map<string, GraphEdge<E>[]>()
  const link = (from: string, edge: GraphEdge<E>) => {
    const arcs = adjacency.get(from)
    if (arcs) arcs.push(edge)
    else adjacency.set(from, [edge])
  }
  for (const edge of config.edgeIds?.map(resolve(edgeByKey)) ?? evidence) {
    link(edge.sourceKey, edge)
    if (!edge.directed) link(edge.targetKey, edge)
  }
  for (const edges of adjacency.values()) edges.sort(byKey)
  const output: GraphEdge<E>[] = [],
    provenance: ProjectionViewEdgeProvenance[] = []
  const limited = new Set<GraphViewProjectionReport['limitedBy'][number]>()
  /** Pairs that a path without direction already connects. */
  const both = new Set<string>()
  let visits = 0,
    witnessItems = 0,
    stop = false
  for (const origin of terminals) {
    if (!isVisible(origin) || stop) continue
    const queue = [{ key: origin.key, depth: 0 }],
      seen = new Set([origin.key]),
      found = new Set<string>()
    const parents = new Map<string, { key: string; edge: GraphEdge<E> }>()
    for (let cursor = 0; cursor < queue.length && !stop; cursor++) {
      const item = queue[cursor]
      if (item.depth >= config.maxHops) continue
      const arcs = adjacency.get(item.key) ?? []
      if (arcs.length > config.maxFanout) limited.add('fanout')
      for (let i = 0; i < Math.min(arcs.length, config.maxFanout); i++) {
        if (visits >= config.maxVisits) {
          limited.add('visits')
          stop = true
          break
        }
        visits++
        const edge = arcs[i],
          next =
            edge.directed || edge.sourceKey === item.key
              ? edge.targetKey
              : edge.sourceKey,
          depth = item.depth + 1
        if (next === origin.key) continue
        if (visible.has(next)) {
          if (!terminalKeys.has(next) || depth < 2 || found.has(next)) continue
          const nodeKeys = [next],
            edgeKeys: string[] = []
          let directed = false
          for (
            let step: { key: string; edge: GraphEdge<E> } | undefined = {
              key: item.key,
              edge
            };
            step;
            step = parents.get(step.key)
          ) {
            nodeKeys.unshift(step.key)
            edgeKeys.unshift(step.edge.key)
            directed ||= step.edge.directed
          }
          const synthetic = projectionViewEdgeId(config.id, origin.key, next)
          if (!directed) {
            found.add(next)
            if (both.has(projectionViewEdgeId(config.id, next, origin.key)))
              continue
            both.add(synthetic)
          }
          const entries = nodeKeys.length + edgeKeys.length
          if (output.length >= config.maxOutputEdges) {
            limited.add('outputs')
            stop = true
            break
          }
          if (witnessItems + entries > config.maxWitnessItems) {
            limited.add('witness-items')
            stop = true
            break
          }
          if (nodeByKey.has(synthetic) || edgeByKey.has(synthetic))
            throw new GraphViewProjectionError(
              'collision',
              'Projection synthetic identity collides with a source item.'
            )
          const target = nodeByKey.get(next)!
          output.push(
            Object.freeze({
              id: synthetic,
              key: synthetic,
              source: origin.id,
              target: target.id,
              sourceKey: origin.key,
              targetKey: next,
              directed,
              generatedId: false,
              index: visibleEdges.length + output.length,
              label: `Indirect (${depth} hops)`,
              attributes: Object.freeze({ graphoraProjection: config.id })
            })
          )
          const witness = Object.freeze({
            nodeKeys: Object.freeze(nodeKeys),
            edgeKeys: Object.freeze(edgeKeys)
          })
          provenance.push(
            Object.freeze({
              kind: 'projection',
              visibleKey: synthetic,
              projectionId: config.id,
              policy: 'one-shortest-path',
              sourceNodeKeys: witness.nodeKeys,
              sourceEdgeKeys: witness.edgeKeys,
              witness
            })
          )
          found.add(next)
          witnessItems += entries
        } else if ((via ? via.has(next) : !gone.has(next)) && !seen.has(next)) {
          seen.add(next)
          parents.set(next, { key: item.key, edge })
          queue.push({ key: next, depth })
        }
      }
    }
  }
  const report: GraphViewProjectionReport = Object.freeze({
    projectionId: config.id,
    policy: 'one-shortest-path',
    complete: limited.size === 0,
    limitedBy: Object.freeze([...limited].sort()),
    visits,
    outputEdges: output.length,
    witnessItems,
    maxHops: config.maxHops,
    inactiveTerminalKeys: keysOf(terminals.filter((n) => !isVisible(n))),
    visibleViaKeys: keysOf(viaNodes?.filter(isVisible).sort(byKey) ?? [])
  })
  return Object.freeze({
    edges: Object.freeze([...visibleEdges, ...output]),
    provenance: Object.freeze(provenance),
    report
  })
}
