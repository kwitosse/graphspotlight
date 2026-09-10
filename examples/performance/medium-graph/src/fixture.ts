import type { RawGraph } from '@graphora/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'

export interface PerformanceNodeData {
  readonly cluster: number
  readonly index: number
}
export interface PerformanceEdgeData {
  readonly kind: 'ring' | 'local' | 'bridge'
}
export type PerformanceGraph = RawGraph<
  PerformanceNodeData,
  PerformanceEdgeData
>

export interface PerformanceFixtureOptions {
  readonly nodeCount: number
  readonly edgeCount: number
  readonly clusterCount?: number
  readonly labelEvery?: number
}

const CLUSTER_COLORS = [
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#c2410c',
  '#be123c',
  '#4d7c0f'
] as const
const EDGE_OFFSETS = [1, 17, 43, 101, 211, 401] as const

export function createPerformanceSmokeGraph(): PerformanceGraph {
  return createPerformanceGraph({ nodeCount: 180, edgeCount: 290 })
}

export function createPerformanceGraph(
  options: PerformanceFixtureOptions
): PerformanceGraph {
  const { nodeCount, edgeCount } = options
  const clusterCount = options.clusterCount ?? CLUSTER_COLORS.length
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

  const nodes = Array.from({ length: nodeCount }, (_value, index) => {
    const cluster = index % clusterCount
    return {
      id: nodeId(index),
      label: index % labelEvery === 0 ? `Node ${index}` : '',
      data: { cluster, index },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: CLUSTER_COLORS[cluster % CLUSTER_COLORS.length],
          stroke: '#ffffff',
          radius: index % 29 === 0 ? 7 : 4,
          opacity: 0.9
        }
      }
    }
  })
  const edges: PerformanceGraph['edges'] = []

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
      edges.push({
        id: `edge-${String(edges.length).padStart(6, '0')}`,
        source: nodeId(source),
        target: nodeId(target),
        data: { kind },
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            stroke: kind === 'bridge' ? '#64748b' : '#94a3b8',
            strokeWidth: kind === 'ring' ? 0.8 : 0.6,
            opacity: kind === 'bridge' ? 0.34 : 0.5,
            arrow: { end: false }
          }
        }
      })
    }
  }

  return { nodes, edges }
}

function nodeId(index: number): string {
  return `node-${String(index).padStart(5, '0')}`
}
