import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import { unknownKey } from '@graphspotlight/renderer/internal'

export interface GraphViewProjection {
  readonly id: string
  readonly terminalNodeIds: readonly GraphId[]
  readonly viaNodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly maxHops?: number
  readonly maxFanout?: number
  readonly maxVisits?: number
  readonly maxOutputEdges?: number
  readonly maxWitnessItems?: number
}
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
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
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
function ids(value: unknown, cap: number, name: string): readonly string[] {
  if (!Array.isArray(value))
    fail(`Projection ${name} must be an array with at most ${cap} IDs.`)
  const length = value.length
  if (!Number.isSafeInteger(length) || length < 0 || length > cap)
    fail(`Projection ${name} must be an array with at most ${cap} IDs.`)
  const normalized = new Set<string>()
  for (let i = 0; i < length; i++) {
    const entry = Object.getOwnPropertyDescriptor(value, String(i))
    if (!entry || !('value' in entry))
      fail(
        `Projection ${name} requires own data entries, without holes or accessors.`
      )
    normalized.add(key(entry.value))
  }
  return Object.freeze([...normalized].sort(compare))
}
/** Strict JSON-compatible config, copied once; no callbacks or opaque options. */
export function normalizeProjection(
  value: GraphViewProjection | undefined
): Readonly<Required<GraphViewProjection>> | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail('Projection must be an object.')
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null)
    fail('Projection must be a plain JSON object.')
  const unknown = unknownKey('viewProjection', value, [
    'id',
    'terminalNodeIds',
    'viaNodeIds',
    'edgeIds',
    ...Object.keys(limits)
  ])
  if (unknown) fail(unknown)
  for (const name of Reflect.ownKeys(value)) {
    const entry = Object.getOwnPropertyDescriptor(value, name)
    if (!entry || !('value' in entry))
      fail('Projection options must be data properties, without accessors.')
  }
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
  if (viaNodeIds.some((id) => terminals.has(id)))
    fail('Projection terminal and via IDs must be disjoint.')
  const options = {} as Record<keyof typeof limits, number>
  for (const name of Object.keys(limits) as (keyof typeof limits)[]) {
    const number = value[name] === undefined ? limits[name][0] : value[name]
    if (!Number.isSafeInteger(number) || number < 1 || number > limits[name][1])
      fail(
        `Projection ${name} exceeds its positive integer hard limit ${limits[name][1]}.`
      )
    options[name] = number
  }
  return Object.freeze({
    id: value.id,
    terminalNodeIds,
    viaNodeIds,
    edgeIds,
    ...options
  })
}
export const projectionViewEdgeId = (
  projectionId: string,
  sourceKey: string,
  targetKey: string
): string =>
  JSON.stringify(['graphora', 'projection', projectionId, sourceKey, targetKey])

/** One directed shortest eligible witness per ordered pair, within explicit budgets. */
export function evaluateProjection<N, E>(
  source: GraphSnapshot<N, E>,
  visibleNodes: readonly GraphNode<N>[],
  visibleEdges: readonly GraphEdge<E>[],
  config: Readonly<Required<GraphViewProjection>>
) {
  if (source.nodes.length > 20000 || source.edges.length > 100000)
    fail(
      'Projection source exceeds hard indexing limits (20k nodes / 100k edges).'
    )
  const nodeById = new Map(source.nodes.map((n) => [String(n.id), n])),
    nodeByKey = new Map(source.nodes.map((n) => [n.key, n])),
    edgeById = new Map(source.edges.map((e) => [String(e.id), e]))
  const visible = new Set(visibleNodes.map((n) => n.key))
  const resolveNode = (id: GraphId) => {
    const node = nodeById.get(String(id))
    if (!node) fail(`Unknown projection source node ${JSON.stringify(id)}.`)
    return node
  }
  const terminals = config.terminalNodeIds
    .map(resolveNode)
    .sort((a, b) => compare(a.key, b.key))
  const viaNodes = config.viaNodeIds.map(resolveNode)
  const terminalKeys = new Set(
    terminals.filter((n) => visible.has(n.key)).map((n) => n.key)
  )
  const via = new Set(
    viaNodes.filter((n) => !visible.has(n.key)).map((n) => n.key)
  )
  const adjacency = new Map<string, GraphEdge<E>[]>()
  for (const edgeId of config.edgeIds) {
    const edge = edgeById.get(String(edgeId))
    if (!edge)
      fail(`Unknown projection evidence edge ${JSON.stringify(edgeId)}.`)
    if (!edge.directed)
      throw new GraphViewProjectionError(
        'unsupported',
        'Projection evidence edges must be directed.'
      )
    if (!adjacency.has(edge.sourceKey)) adjacency.set(edge.sourceKey, [])
    adjacency.get(edge.sourceKey)!.push(edge)
  }
  for (const edges of adjacency.values())
    edges.sort((a, b) => compare(a.key, b.key))
  const sourceKeys = new Set([
    ...source.nodes.map((n) => n.key),
    ...source.edges.map((e) => e.key)
  ])
  const output: GraphEdge<E>[] = [],
    provenance: ProjectionViewEdgeProvenance[] = []
  const limited = new Set<GraphViewProjectionReport['limitedBy'][number]>()
  let visits = 0,
    witnessItems = 0,
    stop = false
  for (const origin of terminals) {
    if (!visible.has(origin.key) || stop) continue
    const queue = [{ key: origin.key, depth: 0 }],
      seen = new Set([origin.key]),
      found = new Set<string>()
    const parents = new Map<string, { key: string; edgeKey: string }>()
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
          next = edge.targetKey,
          depth = item.depth + 1
        if (next === origin.key) continue
        if (visible.has(next)) {
          if (!terminalKeys.has(next) || depth < 2 || found.has(next)) continue
          const nodeKeys = [next],
            edgeKeys = [edge.key]
          let current = item.key
          nodeKeys.push(current)
          while (current !== origin.key) {
            const parent = parents.get(current)!
            edgeKeys.push(parent.edgeKey)
            nodeKeys.push(parent.key)
            current = parent.key
          }
          nodeKeys.reverse()
          edgeKeys.reverse()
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
          const synthetic = projectionViewEdgeId(config.id, origin.key, next)
          if (sourceKeys.has(synthetic))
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
              directed: true,
              generatedId: false,
              index: visibleEdges.length + output.length,
              label: `Indirect (${depth} hops)`,
              attributes: Object.freeze({ graphoraProjection: config.id })
            })
          )
          const frozenNodes = Object.freeze(nodeKeys),
            frozenEdges = Object.freeze(edgeKeys)
          provenance.push(
            Object.freeze({
              kind: 'projection',
              visibleKey: synthetic,
              projectionId: config.id,
              policy: 'one-shortest-path',
              sourceNodeKeys: frozenNodes,
              sourceEdgeKeys: frozenEdges,
              witness: Object.freeze({
                nodeKeys: frozenNodes,
                edgeKeys: frozenEdges
              })
            })
          )
          found.add(next)
          witnessItems += entries
        } else if (via.has(next) && !seen.has(next)) {
          seen.add(next)
          parents.set(next, { key: item.key, edgeKey: edge.key })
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
    inactiveTerminalKeys: Object.freeze(
      terminals.filter((n) => !visible.has(n.key)).map((n) => n.key)
    ),
    visibleViaKeys: Object.freeze(
      viaNodes
        .filter((n) => visible.has(n.key))
        .map((n) => n.key)
        .sort(compare)
    )
  })
  return Object.freeze({
    edges: Object.freeze([...visibleEdges, ...output]),
    provenance: Object.freeze(provenance),
    report
  })
}
