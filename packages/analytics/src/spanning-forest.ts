import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'

export interface MinimumSpanningForestOptions<EdgeData = unknown> {
  /** Explicitly ignore source directions; this is not a directed arborescence. */
  readonly projection: 'undirected'
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  readonly maxNodes?: number
  readonly maxEdges?: number
}

export interface SpanningForestComponent {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly totalWeight: number
}

export interface MinimumSpanningForest extends SpanningForestComponent {
  readonly sourceVersion: number
  readonly components: readonly SpanningForestComponent[]
}

function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

function key(id: GraphId): string {
  if (
    typeof id !== 'string' &&
    (typeof id !== 'number' || !Number.isFinite(id))
  )
    invalid('id', 'Expected a finite numeric or string Core ID.')
  return String(id)
}

const lexical = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function sum(a: number, b: number): number {
  const value = a + b
  if (!Number.isFinite(value))
    invalid('weight', 'Forest weight exceeds finite numeric range.')
  return value
}

/** Least-cost forest over an explicit undirected projection, retaining exact original edges. */
export function minimumSpanningForest<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: MinimumSpanningForestOptions<E>
): MinimumSpanningForest {
  if (options?.projection !== 'undirected')
    invalid('projection', 'An explicit undirected projection is required.')
  const maxNodes = options.maxNodes ?? 10000
  const maxEdges = options.maxEdges ?? 50000
  for (const [field, value, ceiling] of [
    ['maxNodes', maxNodes, 100000],
    ['maxEdges', maxEdges, 500000]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0 || value > ceiling)
      invalid(
        field,
        `Expected a nonnegative integer no greater than ${ceiling}.`
      )
  }
  if (graph.nodes.length > maxNodes || graph.edges.length > maxEdges)
    invalid('budget', 'Graph exceeds the configured spanning-forest budget.')
  if (options.weight !== undefined && typeof options.weight !== 'function')
    invalid('weight', 'Expected an edge weight callback.')

  const nodes = [...graph.nodes].sort((a, b) => lexical(a.key, b.key))
  const index = new Map<string, number>()
  nodes.forEach((node, i) => {
    if (key(node.id) !== node.key || index.has(node.key))
      invalid('nodes', 'Inconsistent or duplicate node key.')
    index.set(node.key, i)
  })
  const edgeKeys = new Set<string>()
  const edges = graph.edges
    .map((edge) => {
      if (key(edge.id) !== edge.key || edgeKeys.has(edge.key))
        invalid('edges', 'Inconsistent or duplicate edge key.')
      edgeKeys.add(edge.key)
      const source = index.get(edge.sourceKey),
        target = index.get(edge.targetKey)
      if (
        source === undefined ||
        target === undefined ||
        key(edge.source) !== edge.sourceKey ||
        key(edge.target) !== edge.targetKey
      )
        invalid('edges', 'Edge endpoints do not match the captured nodes.')
      const weight = options.weight ? options.weight(edge) : 1
      if (typeof weight !== 'number' || !Number.isFinite(weight))
        invalid('weight', 'Every edge weight must be finite, including loops.')
      return { edge, source, target, weight }
    })
    .sort((a, b) =>
      a.weight < b.weight
        ? -1
        : a.weight > b.weight
          ? 1
          : lexical(a.edge.key, b.edge.key)
    )

  const parents = nodes.map((_, i) => i)
  const sizes = nodes.map(() => 1)
  const find = (start: number) => {
    let root = start
    while (parents[root] !== root) root = parents[root]
    while (parents[start] !== start) {
      const next = parents[start]
      parents[start] = root
      start = next
    }
    return root
  }
  const selected: typeof edges = []
  let totalWeight = 0
  for (const candidate of edges) {
    let a = find(candidate.source),
      b = find(candidate.target)
    if (a === b) continue
    if (sizes[a] < sizes[b]) [a, b] = [b, a]
    parents[b] = a
    sizes[a] += sizes[b]
    selected.push(candidate)
    totalWeight = sum(totalWeight, candidate.weight)
  }
  const components = new Map<
    number,
    { nodeIds: GraphId[]; edgeIds: GraphId[]; totalWeight: number }
  >()
  nodes.forEach((node, i) => {
    const root = find(i)
    let component = components.get(root)
    if (!component) {
      component = { nodeIds: [], edgeIds: [], totalWeight: 0 }
      components.set(root, component)
    }
    component.nodeIds.push(node.id)
  })
  for (const item of selected) {
    const component = components.get(find(item.source))!
    component.edgeIds.push(item.edge.id)
    component.totalWeight = sum(component.totalWeight, item.weight)
  }
  return Object.freeze({
    sourceVersion: graph.version,
    nodeIds: Object.freeze(nodes.map((node) => node.id)),
    edgeIds: Object.freeze(selected.map(({ edge }) => edge.id)),
    totalWeight,
    components: Object.freeze(
      [...components.values()].map((component) =>
        Object.freeze({
          nodeIds: Object.freeze(component.nodeIds),
          edgeIds: Object.freeze(component.edgeIds),
          totalWeight: component.totalWeight
        })
      )
    )
  })
}
