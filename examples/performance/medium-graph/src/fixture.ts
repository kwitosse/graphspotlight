import type { GraphAttributes, RawGraph } from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

export interface PerformanceNodeData {
  readonly cluster: number
  readonly index: number
  readonly isHub: boolean
}
export interface PerformanceEdgeData {
  readonly kind: 'ring' | 'local' | 'bridge' | 'hub'
}
export type PerformanceGraph = Required<
  RawGraph<PerformanceNodeData, PerformanceEdgeData>
>

export interface PerformanceFixtureOptions {
  readonly nodeCount: number
  readonly edgeCount: number
  readonly clusterCount?: number
  readonly labelEvery?: number
  readonly readableEdges?: boolean
  readonly shape?: PerformanceFixtureShape
  readonly seed?: number
  readonly hubCount?: number
}

export type PerformanceFixtureShape = 'clustered' | 'dense-hubs'
export type WorkbenchFixtureShape = 'grid' | 'tree' | 'dense-hubs'

const CLUSTER_COLORS = [
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#c2410c',
  '#be123c',
  '#4d7c0f'
] as const
const EDGE_OFFSETS = [1, 17, 43, 101, 211, 401] as const
export const DEFAULT_PERFORMANCE_FIXTURE_SEED = 20260910

export function createPerformanceSmokeGraph(): PerformanceGraph {
  return createPerformanceGraph({ nodeCount: 180, edgeCount: 290 })
}

export function createWorkbenchGraph(
  shape: WorkbenchFixtureShape,
  nodeCount: number,
  seed: number
): PerformanceGraph {
  const graph = createPerformanceGraph({
    nodeCount,
    edgeCount: shape === 'dense-hubs' ? nodeCount * 2 : nodeCount,
    shape: shape === 'dense-hubs' ? shape : 'clustered',
    seed
  })
  if (shape === 'dense-hubs') return graph

  const order = seededPermutation(nodeCount, seed)
  const edges: PerformanceGraph['edges'] = []
  if (shape === 'tree') {
    for (let child = 1; child < nodeCount; child += 1)
      addEdge(edges, order[Math.floor((child - 1) / 2)], order[child], 'local')
  } else {
    const columns = Math.ceil(Math.sqrt(nodeCount))
    for (let index = 0; index < nodeCount; index += 1) {
      if ((index + 1) % columns !== 0 && index + 1 < nodeCount)
        addEdge(edges, order[index], order[index + 1], 'local')
      if (index + columns < nodeCount)
        addEdge(edges, order[index], order[index + columns], 'local')
    }
  }
  return { nodes: graph.nodes, edges }
}

export function createPerformanceGraph(
  options: PerformanceFixtureOptions
): PerformanceGraph {
  const { nodeCount, edgeCount } = options
  const clusterCount = options.clusterCount ?? CLUSTER_COLORS.length
  const shape = options.shape ?? 'clustered'
  const seed = options.seed ?? DEFAULT_PERFORMANCE_FIXTURE_SEED
  const hubCount =
    shape === 'dense-hubs'
      ? (options.hubCount ?? defaultHubCount(nodeCount))
      : 0
  const labelEvery =
    options.labelEvery ?? Math.max(5, Math.ceil(nodeCount / 40))

  if (!Number.isInteger(nodeCount) || nodeCount < 2) {
    throw new RangeError(
      'Performance fixture nodeCount must be an integer of at least 2.'
    )
  }
  if (!Number.isInteger(edgeCount) || edgeCount < nodeCount) {
    throw new RangeError(
      'Performance fixture edgeCount must be an integer at least as large as nodeCount.'
    )
  }
  if (edgeCount > nodeCount * EDGE_OFFSETS.length) {
    throw new RangeError(
      'Performance fixture edgeCount exceeds the supported deterministic density.'
    )
  }
  if (!Number.isInteger(seed) || seed < 0) {
    throw new RangeError(
      'Performance fixture seed must be a nonnegative integer.'
    )
  }
  if (!Number.isInteger(hubCount) || hubCount < 0 || hubCount >= nodeCount) {
    throw new RangeError(
      'Performance fixture hubCount must be a nonnegative integer smaller than nodeCount.'
    )
  }

  const nodeOrder = seededPermutation(nodeCount, seed)
  const hubIndexes = new Set(nodeOrder.slice(0, hubCount))

  const nodes = Array.from({ length: nodeCount }, (_value, index) => {
    const cluster = index % clusterCount
    const isHub = hubIndexes.has(index)
    return {
      id: nodeId(index),
      label: index % labelEvery === 0 ? `Node ${index}` : '',
      data: { cluster, index, isHub },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: CLUSTER_COLORS[cluster % CLUSTER_COLORS.length],
          stroke: '#ffffff',
          radius: isHub ? 9 : index % 29 === 0 ? 7 : 4,
          opacity: 0.9
        }
      }
    }
  })
  const edges: PerformanceGraph['edges'] = []

  if (shape === 'dense-hubs') {
    addDenseHubEdges(edges, nodeCount, edgeCount, nodeOrder, hubCount)
  } else {
    addClusteredEdges(edges, nodeCount, edgeCount, clusterCount)
  }

  if (options.readableEdges) {
    for (const edge of edges) {
      const style = edge.attributes?.[
        GRAPHORA_STYLE_ATTRIBUTE
      ] as GraphAttributes
      edge.attributes = {
        ...edge.attributes,
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          ...style,
          stroke: edge.data?.kind === 'ring' ? '#436a60' : '#687d74',
          opacity: edge.data?.kind === 'ring' ? 0.72 : 0.44,
          strokeWidth: edge.data?.kind === 'ring' ? 1.25 : 0.9
        }
      }
    }
  }
  return { nodes, edges }
}

function addClusteredEdges(
  edges: PerformanceGraph['edges'],
  nodeCount: number,
  edgeCount: number,
  clusterCount: number
): void {
  for (const offset of EDGE_OFFSETS) {
    for (
      let source = 0;
      source < nodeCount && edges.length < edgeCount;
      source += 1
    ) {
      const target = (source + offset) % nodeCount
      const kind: PerformanceEdgeData['kind'] =
        offset === 1
          ? 'ring'
          : source % clusterCount === target % clusterCount
            ? 'local'
            : 'bridge'
      addEdge(edges, source, target, kind)
    }
  }
}

function addDenseHubEdges(
  edges: PerformanceGraph['edges'],
  nodeCount: number,
  edgeCount: number,
  nodeOrder: readonly number[],
  hubCount: number
): void {
  const seen = new Set<string>()
  for (
    let source = 0;
    source < nodeCount && edges.length < edgeCount;
    source++
  ) {
    const target = (source + 1) % nodeCount
    seen.add(`${source}>${target}`)
    addEdge(edges, source, target, 'ring')
  }

  const hubs = nodeOrder.slice(0, hubCount)
  for (const target of nodeOrder) {
    for (const hub of hubs) {
      if (edges.length >= edgeCount) return
      addUniqueEdge(edges, seen, hub, target, 'hub')
    }
  }
  for (const source of nodeOrder) {
    for (const hub of hubs) {
      if (edges.length >= edgeCount) return
      addUniqueEdge(edges, seen, source, hub, 'hub')
    }
  }
  for (const offset of EDGE_OFFSETS.slice(1)) {
    for (
      let orderIndex = 0;
      orderIndex < nodeOrder.length && edges.length < edgeCount;
      orderIndex++
    ) {
      const source = nodeOrder[orderIndex]
      const target = nodeOrder[(orderIndex + offset) % nodeCount]
      addUniqueEdge(edges, seen, source, target, 'local')
    }
  }

  if (edges.length !== edgeCount)
    throw new RangeError('Dense-hub fixture could not produce the edge count.')
}

function addUniqueEdge(
  edges: PerformanceGraph['edges'],
  seen: Set<string>,
  source: number,
  target: number,
  kind: PerformanceEdgeData['kind']
): void {
  if (source === target) return
  const key = `${source}>${target}`
  if (seen.has(key)) return
  seen.add(key)
  addEdge(edges, source, target, kind)
}

function addEdge(
  edges: PerformanceGraph['edges'],
  source: number,
  target: number,
  kind: PerformanceEdgeData['kind']
): void {
  edges.push({
    id: `edge-${String(edges.length).padStart(6, '0')}`,
    source: nodeId(source),
    target: nodeId(target),
    data: { kind },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke:
          kind === 'hub'
            ? '#475569'
            : kind === 'bridge'
              ? '#64748b'
              : '#94a3b8',
        strokeWidth: kind === 'ring' ? 0.8 : 0.6,
        opacity: kind === 'hub' ? 0.3 : kind === 'bridge' ? 0.34 : 0.5,
        arrow: { end: false }
      }
    }
  })
}

function defaultHubCount(nodeCount: number): number {
  return Math.min(
    nodeCount - 1,
    Math.max(2, Math.min(12, Math.ceil(nodeCount / 500)))
  )
}

function seededPermutation(count: number, seed: number): number[] {
  const values = Array.from({ length: count }, (_value, index) => index)
  let state = seed >>> 0
  for (let index = values.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const swapIndex = state % (index + 1)
    const current = values[index]
    values[index] = values[swapIndex]
    values[swapIndex] = current
  }
  return values
}

function nodeId(index: number): string {
  return `node-${String(index).padStart(5, '0')}`
}
