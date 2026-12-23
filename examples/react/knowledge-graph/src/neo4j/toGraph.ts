import type { RawGraph, RawNode } from '@graphspotlight/core'
import {
  isDriverInteger,
  type DriverNode,
  type DriverRelationship
} from './driverTypes'
import type { KnowledgeRow } from './source'

export type PlainValue = string | number | boolean | null | PlainValue[]

export interface EntityData {
  kind: string
  properties: Record<string, PlainValue>
  /** All relationships of the node in the database, loaded or not. */
  degree: number
}

export interface RelationData {
  type: string
  properties: Record<string, PlainValue>
  /** From a relationship property of the same name, 0 to 100 percent. */
  utilization?: number
}

export type KnowledgeGraph = RawGraph<EntityData, RelationData>

/** Turns driver rows into GraphSpotlight nodes and edges with stable IDs. */
export function toGraph(rows: readonly KnowledgeRow[]): KnowledgeGraph {
  // A relationship can appear in two rows, for example when a node links to itself.
  const relationships = new Map(
    rows.flatMap((row) =>
      row.relationships.map((item) => [item.elementId, item] as const)
    )
  )
  return {
    nodes: rows.map(({ node, degree }) => toNode(node, degree)),
    edges: [...relationships.values()].map((item) => ({
      id: item.elementId,
      source: item.startNodeElementId,
      target: item.endNodeElementId,
      directed: true,
      label: toWords(item.type),
      data: toRelation(item)
    }))
  }
}

function toNode(node: DriverNode, degree: number): RawNode<EntityData> {
  const properties = toPlainObject(node.properties)
  const kind = node.labels[0] ?? 'Node'
  return {
    id: node.elementId,
    label: String(properties.name ?? properties.title ?? kind),
    data: { kind, properties, degree }
  }
}

function toRelation(item: DriverRelationship): RelationData {
  const properties = toPlainObject(item.properties)
  const { utilization } = properties
  return {
    type: item.type,
    properties,
    ...(typeof utilization === 'number' ? { utilization } : {})
  }
}

/** WORKS_AT becomes "works at". */
export function toWords(type: string): string {
  return type.toLowerCase().replaceAll('_', ' ')
}

function toPlainObject(
  properties: Record<string, unknown>
): Record<string, PlainValue> {
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [key, toPlain(value)])
  )
}

/** Integers become numbers when that is exact. Dates and points become text. */
function toPlain(value: unknown): PlainValue {
  if (value === null || value === undefined) return null
  if (isDriverInteger(value))
    return value.inSafeRange() ? value.toNumber() : String(value)
  if (Array.isArray(value)) return value.map(toPlain)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  return String(value)
}
