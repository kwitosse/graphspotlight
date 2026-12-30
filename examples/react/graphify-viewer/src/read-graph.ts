import type { RawEdge, RawNode } from '@graphspotlight/core'

export interface CodeNode {
  /** What graphify read it from: code, document, concept and so on. */
  kind: string
  /** Path inside the project, or empty for ideas without a file. */
  file: string
  /** Line in the file, such as `L42`. */
  line: string
}
export interface CodeEdge {
  relation: string
  /** False when graphify concluded the edge instead of reading it. */
  found: boolean
}
export interface CodeGraph {
  graph: { nodes: RawNode<CodeNode>[]; edges: RawEdge<CodeEdge>[] }
  /** Edges that name a node the file does not contain. */
  skippedEdges: number
}

type Row = Record<string, unknown>
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : ''

/** Packages and names that belong to no file of the project. */
export const OUTSIDE = 'outside the project'

export class GraphFileError extends Error {}

export function parseGraph(source: string): CodeGraph {
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    throw new GraphFileError('This file is not valid JSON.')
  }
  return readGraph(value)
}

/**
 * Reads the `graph.json` that graphify writes. It is the node-link format of
 * NetworkX, whose edges are called `links` or `edges`.
 */
export function readGraph(value: unknown): CodeGraph {
  const links = isRow(value) ? (value.links ?? value.edges) : null
  if (!isRow(value) || !Array.isArray(value.nodes) || !Array.isArray(links))
    throw new GraphFileError(
      'This file has no nodes and links. Choose graph.json from the graphify-out folder.'
    )

  const nodes = new Map<string, RawNode<CodeNode>>()
  for (const row of value.nodes) {
    if (!isRow(row)) continue
    const id = text(row.id)
    if (id === '' || nodes.has(id)) continue
    const file = pathOf(text(row.source_file))
    nodes.set(id, {
      id,
      label: text(row.label) || id,
      data: {
        kind: file === '' ? OUTSIDE : text(row.file_type) || 'other',
        file,
        line: text(row.source_location)
      }
    })
  }
  if (nodes.size === 0)
    throw new GraphFileError('This graph is empty. It has no nodes.')

  const edges: RawEdge<CodeEdge>[] = []
  let skippedEdges = 0
  links.forEach((row: unknown, index) => {
    const source = isRow(row) ? text(row.source) : ''
    const target = isRow(row) ? text(row.target) : ''
    if (!isRow(row) || !nodes.has(source) || !nodes.has(target)) {
      skippedEdges++
      return
    }
    const relation = text(row.relation) || 'linked to'
    edges.push({
      id: `edge-${index}`,
      source,
      target,
      directed: true,
      data: {
        relation: relation.replaceAll('_', ' '),
        found: text(row.confidence).toUpperCase() !== 'INFERRED'
      }
    })
  })
  return { graph: { nodes: [...nodes.values()], edges }, skippedEdges }
}

/** Packages from outside come with their name instead of a path. */
function pathOf(file: string): string {
  const path = file.replaceAll('\\', '/').replace(/^\.\//, '')
  return path.startsWith('@') || !/[./]/.test(path) ? '' : path
}
