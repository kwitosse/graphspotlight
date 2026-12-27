import { neo4jToGraph, type Neo4jValue } from '@graphspotlight/adapter-neo4j'
import type { RawGraph } from '@graphspotlight/core'
import type { KnowledgeRow } from './source'

export interface EntityData {
  kind: string
  properties: Record<string, Neo4jValue>
  /** All relationships of the node in the database, loaded or not. */
  degree: number
}

export interface RelationData {
  type: string
  properties: Record<string, Neo4jValue>
  /** From a relationship property of the same name, 0 to 100 percent. */
  utilization?: number
}

export type KnowledgeGraph = RawGraph<EntityData, RelationData>

/** Turns driver rows into GraphSpotlight nodes and edges with stable IDs. */
export function toGraph(rows: readonly KnowledgeRow[]): KnowledgeGraph {
  const { graph } = neo4jToGraph(rows, {
    relationshipLabel: ({ type }) => toWords(type),
    // Neighbors arrive without the node they belong to. The app has it already.
    missingNodes: 'keep'
  })
  const degrees = new Map(
    rows.map(({ node, degree }) => [node.elementId, degree])
  )
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      data: {
        kind: node.data!.labels[0] ?? 'Node',
        properties: node.data!.properties,
        degree: degrees.get(String(node.id)) ?? 0
      }
    })),
    edges: graph.edges!.map((edge) => {
      const { utilization } = edge.data!.properties
      return {
        ...edge,
        data: {
          ...edge.data!,
          ...(typeof utilization === 'number' ? { utilization } : {})
        }
      }
    })
  }
}

/** WORKS_AT becomes "works at". */
export function toWords(type: string): string {
  return type.toLowerCase().replaceAll('_', ' ')
}
