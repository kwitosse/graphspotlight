import type { DriverNode, DriverRelationship } from './driverTypes'

/** One row of every query in this app: a node plus the relationships that lead to it. */
export interface KnowledgeRow {
  node: DriverNode
  relationships: DriverRelationship[]
  /** All relationships of the node in the database, loaded or not. */
  degree: number
}

/** The three questions the app asks. Implement this for your own backend. */
export interface KnowledgeSource {
  name: string
  /** The node to show first. */
  start(signal: AbortSignal): Promise<KnowledgeRow[]>
  /** Nodes whose name or title contains the text. */
  search(text: string, signal: AbortSignal): Promise<KnowledgeRow[]>
  /** Direct neighbors, each with its relationships to the given node. */
  neighbors(elementId: string, signal: AbortSignal): Promise<KnowledgeRow[]>
}

export const SEARCH_LIMIT = 8
export const NEIGHBOR_LIMIT = 50
