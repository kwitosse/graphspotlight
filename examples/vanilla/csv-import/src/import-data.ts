import {
  parseCsvGraph,
  parseCsvTable,
  type CsvFailure
} from '@graphspotlight/adapter-csv'
import {
  createGraphStore,
  createRawGraphFromRecords,
  GraphError,
  parseRawGraphJson,
  serializeRawGraph,
  type GraphId,
  type RawGraph
} from '@graphspotlight/core'
import { createLayout, type Presentation } from './presentation'

export const maxSource = 256 * 1024
const maxNodes = 1_000
const maxEdges = 3_000
const maxColumns = 64
export const maxIssues = 12
const previewRows = 5

export type Format = 'json' | ',' | 'tab' | ';'
export const fieldNames = {
  nodes: ['node-id', 'node-label'],
  edges: [
    'edge-source',
    'edge-target',
    'edge-id',
    'edge-label',
    'edge-directed'
  ]
} as const
type Field = (typeof fieldNames)[keyof typeof fieldNames][number]
export type Mapping = Record<Field, string>
export const defaultMapping: Mapping = {
  'node-id': 'id',
  'node-label': 'label',
  'edge-source': 'source',
  'edge-target': 'target',
  'edge-id': 'id',
  'edge-label': 'label',
  // Opt-in: an unmapped direction keeps JSON `directed` or the directed default.
  'edge-directed': ''
}
type Table = 'nodes' | 'edges'
type Values = Record<string, unknown>
export interface PreviewTable {
  columns: string[]
  rows: { line: number; values: Record<string, string> }[]
  count: number
}
export type Preview = Record<Table, PreviewTable>
export interface Draft {
  format: Format
  nodes: string | File
  edges: string | File
}
export type Job =
  | { action: 'preview'; draft: Draft }
  | { action: 'import'; draft: Draft; mapping: Mapping; config: Presentation }
  | { action: 'display'; graph: RawGraph; config: Presentation }
export type Outcome =
  | { ok: true; preview: Preview }
  | { ok: true; graph: RawGraph }
  | { ok: false; issues: string[] }
interface Input {
  format: Format
  nodes: string
  edges: string
}

function csvOptions(format: Format) {
  return {
    delimiter: format === 'tab' ? '\t' : format,
    maxCharacters: maxSource,
    maxRows: maxEdges,
    maxColumns,
    maxIssues
  }
}

function csvIssues(result: CsvFailure, fallback?: Table): string[] {
  const issues = result.issues.map(
    (issue) =>
      `${issue.table ?? fallback ?? 'Table'}${issue.line === undefined ? '' : ` line ${issue.line}`}${issue.column === undefined ? '' : ` (${issue.column})`}: ${issue.message}`
  )
  if (result.issuesTruncated)
    issues[maxIssues - 1] = 'Further diagnostics omitted.'
  return issues
}

class ImportError extends Error {
  constructor(readonly issues: string[]) {
    super(issues[0])
  }
}

function object(value: unknown): value is Values {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function tableLimit(table: Table, count: number): void {
  const max = table === 'nodes' ? maxNodes : maxEdges
  if (count > max)
    throw new Error(`${table}: limit is ${max.toLocaleString('en')} rows.`)
}

function jsonRecords(text: string): Record<Table, Values[]> {
  const parsed: unknown = JSON.parse(text)
  if (!object(parsed) || !Array.isArray(parsed.nodes)) {
    throw new Error('JSON requires a nodes array.')
  }
  const edges = parsed.edges === undefined ? [] : parsed.edges
  if (!Array.isArray(edges)) throw new Error('JSON edges must be an array.')
  const tableEntries = (rows: unknown[], table: Table) => {
    tableLimit(table, rows.length)
    const keys = new Set<string>()
    return rows.map((row, index) => {
      if (!object(row))
        throw new Error(`${table} row ${index + 1}: expected an object.`)
      for (const field of Object.keys(row)) {
        keys.add(field)
        if (keys.size > maxColumns)
          throw new Error(`${table}: limit is ${maxColumns} fields.`)
      }
      return row
    })
  }
  return {
    nodes: tableEntries(parsed.nodes, 'nodes'),
    edges: tableEntries(edges, 'edges')
  }
}

function textValue(value: unknown): string {
  if (value === undefined) return '—'
  if (typeof value === 'object' && value !== null)
    return Array.isArray(value) ? '[Array]' : '[Object]'
  const text = JSON.stringify(value)
  return text.length > 100 ? text.slice(0, 100) + '…' : text
}

function jsonPreview(rows: Values[]): PreviewTable {
  return {
    columns: [...new Set(rows.flatMap((row) => Object.keys(row)))],
    count: rows.length,
    rows: rows.slice(0, previewRows).map((row, index) => ({
      line: index + 1,
      values: Object.fromEntries(
        Object.entries(row).map(([key, value]) => [key, textValue(value)])
      )
    }))
  }
}

function csvPreview(text: string, table: Table, format: Format): PreviewTable {
  if (table === 'edges' && !text.trim())
    return { columns: [], rows: [], count: 0 }
  const result = parseCsvTable(text, csvOptions(format))
  if (!result.ok) throw new ImportError(csvIssues(result, table))
  const { columns, rows } = result.table
  tableLimit(table, rows.length)
  return {
    columns: [...columns],
    count: rows.length,
    rows: rows.slice(0, previewRows).map(({ line, values }) => ({
      line,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, textValue(value)])
      )
    }))
  }
}

function access(row: Values, field: string): unknown {
  return Object.hasOwn(row, field) ? row[field] : undefined
}

function mappedId(
  row: Values,
  field: string,
  table: Table,
  index: number
): GraphId {
  const value = access(row, field)
  if (
    (typeof value === 'string' && value.length > 0) ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return value
  throw new Error(
    `${table} row ${index + 1} (${field || 'unmapped ID'}): expected a nonempty string or finite number.`
  )
}

function mappedLabel(
  row: Values,
  field: string,
  table: Table,
  index: number
): string | undefined {
  if (!field) return undefined
  const value = access(row, field)
  if (value === undefined || typeof value === 'string') return value
  throw new Error(
    `${table} row ${index + 1} (${field}): expected a string label.`
  )
}

const directions: Record<string, boolean> = {
  true: true,
  yes: true,
  '1': true,
  directed: true,
  false: false,
  no: false,
  '0': false,
  undirected: false
}

/** Same vocabulary as the CSV adapter, plus JSON booleans. */
function mappedDirection(
  row: Values,
  field: string,
  index: number
): boolean | undefined {
  if (!field) return undefined
  const value = access(row, field)
  if (value === undefined || typeof value === 'boolean') return value
  const text = typeof value === 'string' ? value.trim().toLowerCase() : null
  if (text === '') return undefined
  if (text !== null && Object.hasOwn(directions, text)) return directions[text]
  throw new Error(
    `edges row ${index + 1} (${field}): expected true/false, yes/no, 1/0 or directed/undirected.`
  )
}

function mappedJson(text: string, mapping: Mapping): RawGraph {
  const records = jsonRecords(text)
  const hasDefaultField = (field: Field, table: Table, optional: boolean) =>
    mapping[field] === defaultMapping[field] ||
    (optional &&
      !mapping[field] &&
      records[table].every((row) => !Object.hasOwn(row, defaultMapping[field])))
  if (
    hasDefaultField('node-id', 'nodes', false) &&
    hasDefaultField('node-label', 'nodes', true) &&
    (records.edges.length === 0 ||
      (hasDefaultField('edge-source', 'edges', false) &&
        hasDefaultField('edge-target', 'edges', false) &&
        hasDefaultField('edge-id', 'edges', true) &&
        hasDefaultField('edge-label', 'edges', true) &&
        !mapping['edge-directed']))
  ) {
    return parseRawGraphJson(text)
  }
  return createRawGraphFromRecords({
    nodes: records.nodes,
    node: {
      id: (row, index) => mappedId(row, mapping['node-id'], 'nodes', index),
      data: (row) => row,
      label: (row, index) =>
        mappedLabel(row, mapping['node-label'], 'nodes', index)
    },
    edges: records.edges,
    edge: {
      data: (row) => row,
      id: (row, index) => {
        const column = mapping['edge-id']
        return column && access(row, column) !== undefined
          ? mappedId(row, column, 'edges', index)
          : undefined
      },
      source: (row, index) =>
        mappedId(row, mapping['edge-source'], 'edges', index),
      target: (row, index) =>
        mappedId(row, mapping['edge-target'], 'edges', index),
      label: (row, index) =>
        mappedLabel(row, mapping['edge-label'], 'edges', index),
      directed: (row, index) =>
        mapping['edge-directed']
          ? mappedDirection(row, mapping['edge-directed'], index)
          : // Keep a native JSON flag when the user remaps other fields.
            typeof access(row, 'directed') === 'boolean'
            ? (access(row, 'directed') as boolean)
            : undefined
    }
  })
}

function mappedGraph(input: Input, mapping: Mapping): RawGraph {
  if (input.format === 'json') return mappedJson(input.nodes, mapping)
  const result = parseCsvGraph(
    {
      nodes: {
        text: input.nodes,
        columns: {
          id: mapping['node-id'],
          label: mapping['node-label'] || undefined
        }
      },
      edges: input.edges.trim()
        ? {
            text: input.edges,
            columns: {
              source: mapping['edge-source'],
              target: mapping['edge-target'],
              id: mapping['edge-id'] || undefined,
              label: mapping['edge-label'] || undefined,
              directed: mapping['edge-directed'] || undefined
            }
          }
        : undefined
    },
    csvOptions(input.format)
  )
  if (!result.ok) throw new ImportError(csvIssues(result))
  tableLimit('nodes', result.graph.nodes.length)
  return result.graph
}

function positionGraph(graph: RawGraph, config: Presentation): RawGraph {
  const { positions } = createLayout(config).run(
    createGraphStore(graph).snapshot()
  )
  const byId = new Map(positions.map(({ id, position }) => [id, position]))
  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({ ...node, position: byId.get(node.id) }))
  }
}

async function readSource(value: File | string): Promise<string> {
  if (typeof value !== 'string' && value.size > maxSource)
    throw new Error('File exceeds the 256 KiB limit.')
  const text = typeof value === 'string' ? value : await value.text()
  if (text.length > maxSource)
    throw new Error('Text exceeds the 262,144 character limit.')
  return text.replace(/^\uFEFF/, '')
}

export async function processJob(job: Job): Promise<Outcome> {
  try {
    if (job.action === 'display')
      return { ok: true, graph: positionGraph(job.graph, job.config) }
    const { format, nodes, edges } = job.draft
    const input = {
      format,
      nodes: await readSource(nodes),
      edges: format === 'json' ? '' : await readSource(edges)
    }
    if (job.action === 'import') {
      const graph = positionGraph(mappedGraph(input, job.mapping), job.config)
      serializeRawGraph(graph)
      return { ok: true, graph }
    }
    if (format === 'json') {
      const records = jsonRecords(input.nodes)
      return {
        ok: true,
        preview: {
          nodes: jsonPreview(records.nodes),
          edges: jsonPreview(records.edges)
        }
      }
    }
    return {
      ok: true,
      preview: {
        nodes: csvPreview(input.nodes, 'nodes', format),
        edges: csvPreview(input.edges, 'edges', format)
      }
    }
  } catch (error) {
    if (error instanceof ImportError) return { ok: false, issues: error.issues }
    if (error instanceof GraphError) {
      const issues = error.issues
        .slice(0, maxIssues)
        .map(({ message }) => message)
      if (error.issues.length > maxIssues)
        issues[maxIssues - 1] = 'Further diagnostics omitted.'
      return { ok: false, issues }
    }
    return {
      ok: false,
      issues: [error instanceof Error ? error.message : String(error)]
    }
  }
}
