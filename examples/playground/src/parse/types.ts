import type { GraphAttributeValue } from '@graphspotlight/core'

export type Value = string | number | boolean
export type Fields = Record<string, Value>

/** Colors, shapes and lines from the file, as the renderer takes them. */
export type Look = Record<string, GraphAttributeValue>

export interface DataNode {
  id: string
  label: string
  data: Fields
  look?: Look
}

export interface DataEdge {
  id: string
  source: string
  target: string
  directed: boolean
  label?: string
  data: Fields
  look?: Look
}

export type Format = 'list' | 'table' | 'json' | 'mermaid' | 'dot' | 'xml'

/** Something the reader should know. Errors mean nothing could be drawn. */
export interface Issue {
  level: 'error' | 'note'
  message: string
  /** One-based line in the text. */
  line?: number
  /** Something that is drawn in another way than in the original. */
  isDetail?: boolean
}

/** Which columns of the connection table to use. Empty means detect. */
export interface ColumnChoice {
  source?: string
  target?: string
  label?: string
}

export interface TableColumns {
  names: string[]
  source: string
  target: string
  label: string
}

export interface Parsed {
  format: Format
  nodes: DataNode[]
  edges: DataEdge[]
  issues: Issue[]
  /** Direction written into the data, for example `flowchart LR`. */
  direction?: 'LR' | 'TB' | 'RL' | 'BT'
  /** Groups that run in a direction of their own, by id. */
  groupDirections?: Readonly<Record<string, 'LR' | 'TB' | 'RL' | 'BT'>>
  columns?: TableColumns
  /** The reader for this format is still on its way. */
  isPending?: boolean
  /** Lines of the text that mention a node or an edge, by ID. */
  nodeLines: Map<string, number[]>
  edgeLines: Map<string, number>
}

export const LIMITS = { characters: 1_000_000, nodes: 2_000, edges: 6_000 }
