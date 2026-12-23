import { Collector } from './collector'
import { setField } from './list'
import { aliases, findName } from './table'
import type { Fields, Parsed } from './types'

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim()
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : ''

const NOT_UNDERSTOOD =
  'This JSON has no nodes or edges that the playground knows. Use {"nodes": [{"id": "a"}], "edges": [{"source": "a", "target": "b"}]}.'

/**
 * Reads the shapes that graph libraries use: nodes with edges or links
 * (GraphSpotlight, D3, React Flow, vis-network, Graphology), Cytoscape
 * elements, rows of connections, `{ "a": ["b"] }` and nested children.
 */
export function parseJson(source: string): Parsed {
  const out = new Collector('json')
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch (error) {
    out.note(...describeSyntaxError(source, error), 'error')
    return out.finish()
  }

  const elements = isRow(value) ? (value.elements ?? value) : value
  if (Array.isArray(elements)) readRows(out, elements)
  else if (isRow(elements)) readObject(out, elements)
  else out.note(NOT_UNDERSTOOD, undefined, 'error')
  return out.finish()
}

function readObject(out: Collector, value: Row): void {
  const edges = [value.edges, value.links, value.relationships].find(
    Array.isArray
  )
  if (Array.isArray(value.nodes) || edges) {
    const nodes = Array.isArray(value.nodes) ? value.nodes : []
    const ids = readNodes(out, nodes)
    readEdges(out, edges ?? [], ids, nodes.length > 0)
    return
  }
  if (Array.isArray(value.children)) return readTree(out, [value])
  const lists = Object.entries(value).filter(
    (entry): entry is [string, unknown[]] =>
      Array.isArray(entry[1]) && entry[1].every((item) => text(item) !== '')
  )
  if (lists.length === 0 || lists.length < Object.keys(value).length)
    return out.note(NOT_UNDERSTOOD, undefined, 'error')
  for (const [id, targets] of lists) {
    out.node(id)
    for (const target of targets) out.edge(id, text(target))
  }
}

function readRows(out: Collector, rows: unknown[]): void {
  if (
    rows.length &&
    rows.every((row) => Array.isArray(row) && row.length > 1)
  ) {
    for (const [source, target] of rows as unknown[][])
      if (text(source) && text(target)) out.edge(text(source), text(target))
    return
  }
  const items = rows.filter(isRow)
  if (items.length === 0) return out.note(NOT_UNDERSTOOD, undefined, 'error')
  if (items.some((item) => Array.isArray(item.children)))
    return readTree(out, items)
  const isEdge = (item: Row) => ends(flatten(item)) !== null
  const nodes = items.filter((item) => !isEdge(item))
  const ids = readNodes(out, nodes)
  readEdges(out, items.filter(isEdge), ids, nodes.length > 0)
  // Records that name their parent, such as people with a manager.
  for (const item of nodes) {
    const row = flatten(item)
    const parent = findName(Object.keys(row), aliases.PARENT)
    const id = text(row[findName(Object.keys(row), aliases.ID) ?? ''])
    if (parent && id && text(row[parent])) out.edge(text(row[parent]), id)
  }
}

/** Returns the IDs in input order, because D3 links can use positions. */
function readNodes(out: Collector, rows: readonly unknown[]): string[] {
  return rows.map((row, index) => {
    if (!isRow(row)) {
      const id = text(row) || String(index)
      out.node(id)
      return id
    }
    const flat = flatten(row)
    const names = Object.keys(flat)
    const idName = findName(names, aliases.ID)
    const id = text(flat[idName ?? '']) || String(index)
    const labelName = findName(
      names.filter((name) => name !== idName),
      aliases.LABEL
    )
    if (out.has(id))
      out.note(`"${id}" is listed more than once. The entries were merged.`)
    out.node(
      id,
      undefined,
      text(flat[labelName ?? '']),
      scalars(flat, [idName, labelName])
    )
    return id
  })
}

function readEdges(
  out: Collector,
  rows: readonly unknown[],
  ids: readonly string[],
  hasNodeList: boolean
): void {
  let skipped = 0
  const unknown = new Set<string>()
  for (const row of rows) {
    const flat: Row = isRow(row)
      ? flatten(row)
      : Array.isArray(row)
        ? { source: row[0], target: row[1] }
        : {}
    const names = ends(flat)
    if (!names) {
      skipped++
      continue
    }
    const [source, target] = names.map((name) => {
      const raw = flat[name]
      const id = text(raw)
      if (typeof raw === 'number' && !out.has(id) && ids[raw]) return ids[raw]
      if (hasNodeList && !out.has(id)) unknown.add(id)
      return id
    }) as [string, string]
    const label = findName(
      Object.keys(flat).filter((name) => !names.includes(name)),
      aliases.EDGE_LABEL
    )
    // React Flow uses `type` for its edge components, not for a relation.
    const labelText =
      label && !(label === 'type' && 'animated' in flat)
        ? text(flat[label])
        : ''
    out.edge(source, target, {
      directed: flat.directed !== false && flat.undirected !== true,
      data: scalars(flat, [
        ...names,
        label,
        'id',
        'key',
        'directed',
        'undirected'
      ]),
      ...(labelText ? { label: labelText } : {})
    })
  }
  if (skipped)
    out.note(
      `${skipped} ${skipped === 1 ? 'edge has' : 'edges have'} no source or target and ${skipped === 1 ? 'is' : 'are'} left out.`
    )
  if (unknown.size)
    out.note(
      `Edges use ${unknown.size === 1 ? 'a node' : `${unknown.size} nodes`} that ${unknown.size === 1 ? 'is' : 'are'} not in the list, for example "${[...unknown][0]}". ${unknown.size === 1 ? 'It was' : 'They were'} added.`
    )
}

function readTree(out: Collector, roots: readonly Row[]): void {
  const queue: { row: Row; parent: string | null }[] = roots.map((row) => ({
    row,
    parent: null
  }))
  let unnamed = 0
  for (let at = 0; at < queue.length; at++) {
    const { row, parent } = queue[at]!
    const names = Object.keys(row)
    const idName = findName(names, aliases.ID)
    const id = text(row[idName ?? '']) || `node ${++unnamed}`
    const labelName = findName(
      names.filter((name) => name !== idName),
      aliases.LABEL
    )
    // The same name can appear in several branches of a tree.
    let key = id
    if (parent !== null) for (let n = 2; out.has(key); n++) key = `${id} (${n})`
    if (
      !out.node(
        key,
        undefined,
        text(row[labelName ?? '']) || id,
        scalars(row, [idName, labelName])
      )
    )
      return
    if (parent !== null) out.edge(parent, key)
    if (Array.isArray(row.children))
      for (const child of row.children)
        queue.push({
          row: isRow(child) ? child : { name: text(child) },
          parent: key
        })
  }
}

/** Lifts `data` (Cytoscape, React Flow) and `attributes` (Graphology). */
function flatten(row: Row): Row {
  const inner = isRow(row.data)
    ? row.data
    : isRow(row.attributes)
      ? row.attributes
      : null
  return inner ? { ...row, ...inner } : row
}

function ends(row: Row): [string, string] | null {
  const names = Object.keys(row)
  const source = findName(names, aliases.SOURCE)
  const target = findName(names, aliases.TARGET)
  return source && target && text(row[source]) && text(row[target])
    ? [source, target]
    : null
}

function scalars(row: Row, used: (string | undefined)[]): Fields {
  const data: Fields = {}
  for (const [name, value] of Object.entries(row)) {
    if (used.includes(name)) continue
    if (
      typeof value === 'number'
        ? Number.isFinite(value)
        : typeof value === 'boolean'
    )
      setField(data, name, value as number | boolean)
    else if (typeof value === 'string' && value) setField(data, name, value)
  }
  return data
}

/** Browsers word this differently, and not all of them name a position. */
function describeSyntaxError(
  source: string,
  error: unknown
): [string, number | undefined] {
  const message = error instanceof Error ? error.message : ''
  const line = /line (\d+)/.exec(message)
  const position = /position (\d+)/.exec(message)
  const at = line
    ? Number(line[1])
    : position
      ? source.slice(0, Number(position[1])).split('\n').length
      : /end of|EOF|unterminated/i.test(message)
        ? source.trimEnd().split('\n').length
        : undefined
  return [
    'This is not valid JSON yet. Check for a missing comma, quote or bracket.',
    at
  ]
}
