import type {
  GraphAttributes,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  RawGraph
} from '@graphspotlight/core'

import { mergeGroups } from './merged-groups.js'

export const GRAPHORA_CLUSTER_ATTRIBUTE = 'graphora:cluster'

export interface ClusterGroup<NodeData = unknown> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: readonly GraphNode<NodeData>[]
}

export interface ClusterEdgeGroup<EdgeData = unknown> {
  readonly source: GraphId
  readonly target: GraphId
  readonly directed: boolean
  readonly edges: readonly GraphEdge<EdgeData>[]
}

export interface ClusteredGraphOptions<NodeData = unknown, EdgeData = unknown> {
  getClusterId(
    node: GraphNode<NodeData>,
    snapshot: GraphSnapshot<NodeData, EdgeData>
  ): GraphId | null | undefined
  minClusterSize?: number
  clusterNodeId?(cluster: ClusterGroup<NodeData>): GraphId
  clusterNodeLabel?(cluster: ClusterGroup<NodeData>): string | undefined
  clusterNodeAttributes?(
    cluster: ClusterGroup<NodeData>
  ): GraphAttributes | undefined
  clusterEdgeId?(group: ClusterEdgeGroup<EdgeData>, index: number): GraphId
  clusterEdgeLabel?(group: ClusterEdgeGroup<EdgeData>): string | undefined
  clusterEdgeAttributes?(
    group: ClusterEdgeGroup<EdgeData>
  ): GraphAttributes | undefined
}

/**
 * Builds a new graph in which each cluster with at least `minClusterSize`
 * members is one node. `getClusterId` assigns nodes to clusters. The snapshot
 * stays unchanged.
 */
export function createClusteredGraph<NodeData = unknown, EdgeData = unknown>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const minClusterSize = options.minClusterSize ?? 2

  if (!Number.isInteger(minClusterSize) || minClusterSize < 2) {
    throw new Error('Cluster minClusterSize must be an integer of at least 2.')
  }

  return mergeGroups(snapshot, {
    groupIdOf: (node) => options.getClusterId(node, snapshot),
    isMerged: ({ nodes }) => nodes.length >= minClusterSize,
    nodeId: ({ id, key, nodes }) =>
      options.clusterNodeId?.({ id, key, nodes }) ?? `cluster:${String(id)}`,
    node({ id, key, nodes, innerEdges }) {
      const cluster: ClusterGroup<NodeData> = { id, key, nodes }
      const attributes = options.clusterNodeAttributes?.(cluster)
      return {
        label:
          options.clusterNodeLabel?.(cluster) ??
          `${String(id)} (${nodes.length})`,
        attributes: {
          ...attributes,
          [GRAPHORA_CLUSTER_ATTRIBUTE]: {
            type: 'cluster-node',
            clusterId: id,
            nodeCount: nodes.length,
            sourceNodeIds: nodes.map((node) => node.id),
            sourceNodeKeys: nodes.map((node) => node.key),
            internalEdgeCount: innerEdges.length,
            internalEdgeIds: innerEdges.map((edge) => edge.id),
            internalEdgeKeys: innerEdges.map((edge) => edge.key)
          }
        }
      }
    },
    edge({ source, sourceKey, target, targetKey, directed, edges }, index) {
      const group: ClusterEdgeGroup<EdgeData> = {
        source,
        target,
        directed,
        edges
      }
      const attributes = options.clusterEdgeAttributes?.(group)
      return {
        id:
          options.clusterEdgeId?.(group, index) ??
          `cluster-edge:${sourceKey}:${targetKey}:${index}`,
        label: options.clusterEdgeLabel?.(group),
        attributes: {
          ...attributes,
          [GRAPHORA_CLUSTER_ATTRIBUTE]: {
            type: 'cluster-edge',
            edgeCount: edges.length,
            sourceEdgeIds: edges.map((edge) => edge.id),
            sourceEdgeKeys: edges.map((edge) => edge.key)
          }
        }
      }
    }
  })
}
