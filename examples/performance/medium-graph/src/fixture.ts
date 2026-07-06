import type { RawGraph } from '@graphora/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'

export interface PerformanceNodeData {
  readonly cluster: number
  readonly index: number
}

export interface PerformanceEdgeData {
  readonly kind: 'ring' | 'skip' | 'bridge'
}

export type PerformanceGraph = RawGraph<
  PerformanceNodeData,
  PerformanceEdgeData
>

const CLUSTER_COLORS = [
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#c2410c',
  '#be123c',
  '#4d7c0f'
] as const

export function createPerformanceSmokeGraph(): PerformanceGraph {
  const clusterCount = CLUSTER_COLORS.length
  const nodesPerCluster = 30
  const nodes = Array.from(
    { length: clusterCount * nodesPerCluster },
    (_value, index) => {
      const cluster = Math.floor(index / nodesPerCluster)
      const localIndex = index % nodesPerCluster

      return {
        id: nodeId(index),
        label: localIndex % 5 === 0 ? `C${cluster + 1}-${localIndex}` : '',
        data: { cluster, index },
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            fill: CLUSTER_COLORS[cluster],
            radius: localIndex % 10 === 0 ? 7 : 5,
            opacity: 0.9
          }
        }
      }
    }
  )

  const edges: PerformanceGraph['edges'][number][] = []

  for (let cluster = 0; cluster < clusterCount; cluster += 1) {
    const clusterStart = cluster * nodesPerCluster

    for (let localIndex = 0; localIndex < nodesPerCluster; localIndex += 1) {
      const source = clusterStart + localIndex
      const next = clusterStart + ((localIndex + 1) % nodesPerCluster)
      const skip = clusterStart + ((localIndex + 7) % nodesPerCluster)

      edges.push(createEdge(source, next, 'ring'))

      if (localIndex % 2 === 0) {
        edges.push(createEdge(source, skip, 'skip'))
      }
    }
  }

  for (let index = 0; index < nodes.length; index += 9) {
    const target = (index + nodesPerCluster + 11) % nodes.length
    edges.push(createEdge(index, target, 'bridge'))
  }

  return { nodes, edges }
}

function createEdge(
  sourceIndex: number,
  targetIndex: number,
  kind: PerformanceEdgeData['kind']
): PerformanceGraph['edges'][number] {
  return {
    id: `${kind}-${sourceIndex}-${targetIndex}`,
    source: nodeId(sourceIndex),
    target: nodeId(targetIndex),
    data: { kind },
    attributes: {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        stroke: kind === 'bridge' ? '#334155' : '#94a3b8',
        strokeWidth: kind === 'bridge' ? 1.2 : 0.8,
        opacity: kind === 'skip' ? 0.42 : 0.64,
        arrow: { end: false }
      }
    }
  }
}

function nodeId(index: number): string {
  return `node-${index.toString().padStart(3, '0')}`
}
