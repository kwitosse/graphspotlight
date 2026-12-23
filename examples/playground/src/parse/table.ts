import { parseCsvTable, type CsvTable } from '@graphspotlight/adapter-csv'
import { Collector, toValue } from './collector'
import { setField } from './list'
import type { ColumnChoice, Fields, Issue, Parsed, TableColumns } from './types'

const SOURCE = ['source', 'from', 'src', 'start', 'sender', 'von', 'quelle']
const TARGET = [
  'target',
  'to',
  'dst',
  'dest',
  'destination',
  'end',
  'receiver',
  'nach',
  'ziel'
]
const ID = ['id', 'key', 'node', 'nodeid', 'name', 'slug']
const LABEL = ['label', 'title', 'name', 'text', 'caption']
const PARENT = [
  'parent',
  'parentid',
  'manager',
  'managerid',
  'reportsto',
  'boss',
  'dependson'
]
const EDGE_LABEL = ['label', 'type', 'relation', 'relationship', 'name']

const normalize = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, '')

/** The first alias that names a column, in the order of the aliases. */
export function findName(
  names: readonly string[],
  aliases: readonly string[]
): string | undefined {
  for (const alias of aliases) {
    const found = names.find((name) => normalize(name) === alias)
    if (found !== undefined) return found
  }
  return undefined
}

export const aliases = { SOURCE, TARGET, ID, LABEL, PARENT, EDGE_LABEL }

export function detectDelimiter(line: string): string | null {
  const bare = line.replace(/"[^"]*"/g, '')
  const counts = ['\t', ';', ','].map((mark) => bare.split(mark).length - 1)
  const most = Math.max(...counts)
  return most > 0 ? ['\t', ';', ','][counts.indexOf(most)]! : null
}

interface Block {
  text: string
  /** Lines of the whole text before this block. */
  offset: number
}

/**
 * Reads one or two tables. A blank line separates the connections from an
 * optional table of nodes. A table with a parent or manager column is both.
 */
export function parseTables(text: string, choice: ColumnChoice): Parsed {
  const out = new Collector('table')
  const tables: { table: CsvTable; offset: number }[] = []
  for (const block of splitBlocks(text)) {
    const read = readTable(block)
    if ('issues' in read) {
      out.issues.push(...read.issues)
      return out.finish()
    }
    tables.push(read)
  }

  let columns: TableColumns | undefined
  const isNodes = ({ table }: { table: CsvTable }) =>
    findName(table.columns, TARGET) === undefined &&
    findName(table.columns, ID) !== undefined
  // Nodes first, so that their labels are known when edges arrive.
  for (const { table, offset } of tables.filter(isNodes)) {
    // Columns chosen by hand turn the only table into a list of connections.
    if (choice.source && choice.target && tables.length === 1) break
    readNodes(out, table, offset)
  }
  for (const entry of tables) {
    const byHand = choice.source && choice.target && tables.length === 1
    if (isNodes(entry) && !byHand) continue
    columns = readEdges(out, entry.table, entry.offset, choice)
  }
  return out.finish(columns ? { columns } : {})
}

function readNodes(out: Collector, table: CsvTable, offset: number): void {
  const id = findName(table.columns, ID)!
  const label = findName(
    table.columns.filter((name) => name !== id),
    LABEL
  )
  const parent = findName(table.columns, PARENT)
  const byLabel = new Map<string, string>()
  for (const { line, values } of table.rows) {
    const key = values[id]!.trim()
    if (!key) {
      out.note(`The column "${id}" is empty.`, line + offset)
      continue
    }
    const name = label ? values[label]!.trim() : ''
    if (out.has(key))
      out.note(
        `"${key}" is listed more than once. The rows were merged.`,
        line + offset
      )
    if (name) byLabel.set(name, key)
    out.node(key, line + offset, name, fields(values, [id, label, parent]))
  }
  if (!parent) return
  for (const { line, values } of table.rows) {
    const child = values[id]!.trim()
    const cell = values[parent]!.trim()
    // People often write the name of the manager instead of the ID.
    const source = out.has(cell) ? cell : (byLabel.get(cell) ?? cell)
    if (child && source) out.edge(source, child, { line: line + offset })
  }
}

function readEdges(
  out: Collector,
  table: CsvTable,
  offset: number,
  choice: ColumnChoice
): TableColumns | undefined {
  const names = [...table.columns]
  const known = (name: string | undefined) =>
    name !== undefined && names.includes(name) ? name : undefined
  const source = known(choice.source) ?? findName(names, SOURCE) ?? names[0]!
  const target =
    known(choice.target) ??
    findName(names, TARGET) ??
    names.find((name) => name !== source)
  if (target === undefined) {
    // One column without a known name is a plain list of nodes.
    for (const { line, values } of table.rows)
      if (values[source]!.trim())
        out.node(values[source]!.trim(), line + offset)
    return undefined
  }
  const free = names.filter((name) => name !== source && name !== target)
  const label =
    choice.label === undefined
      ? findName(free, EDGE_LABEL)
      : known(choice.label)
  const direction = findName(free, ['directed'])
  for (const { line, values } of table.rows) {
    const from = values[source]!.trim()
    const to = values[target]!.trim()
    if (!from || !to) {
      out.note(
        `The column "${from ? target : source}" is empty.`,
        line + offset
      )
      continue
    }
    const text = label ? values[label]!.trim() : ''
    out.edge(from, to, {
      line: line + offset,
      directed:
        !direction ||
        !/^(false|no|0|undirected)$/i.test(values[direction]!.trim()),
      data: fields(values, [source, target, label, direction]),
      ...(text ? { label: text } : {})
    })
  }
  return { names, source, target, label: label ?? '' }
}

function fields(
  values: Readonly<Record<string, string>>,
  used: (string | undefined)[]
): Fields {
  const data: Fields = {}
  for (const [name, text] of Object.entries(values))
    if (!used.includes(name) && text.trim()) setField(data, name, toValue(text))
  return data
}

function readTable(
  block: Block
): { table: CsvTable; offset: number } | { issues: Issue[] } {
  const lead = block.text.match(/^\s*\n/)?.[0].split('\n').length ?? 1
  const text = block.text.replace(/^\s*\n/, '')
  const offset = block.offset + lead - 1
  const first = text.split(/\r\n?|\n/, 1)[0]!
  const delimiter = detectDelimiter(first) ?? ','
  let shift = 0
  let result = parseCsvTable(text, { delimiter, maxIssues: 5 })
  if (needsHeader(result.ok ? result.table : null, first, delimiter)) {
    const width = first.split(delimiter).length
    const header = Array.from({ length: width }, (_, at) =>
      at === 0 ? 'source' : at === 1 ? 'target' : `column ${at + 1}`
    )
    result = parseCsvTable(`${header.join(delimiter)}\n${text}`, {
      delimiter,
      maxIssues: 5
    })
    shift = 1
  }
  if (result.ok) return { table: result.table, offset: offset - shift }
  return {
    issues: result.issues.map(({ message, line }) => ({
      level: 'error',
      message,
      ...(line === undefined
        ? {}
        : { line: Math.max(1, line + offset - shift) })
    }))
  }
}

/** Without known column names, a first row that repeats below is data. */
function needsHeader(
  table: CsvTable | null,
  first: string,
  delimiter: string
): boolean {
  const cells = first.split(delimiter).map((cell) => cell.trim())
  if (cells.length < 2 || first.includes('"')) return false
  if (findName(cells, [...SOURCE, ...TARGET, ...ID, ...PARENT])) return false
  // Numbers and repeated or empty cells do not name columns.
  if (
    new Set(cells).size < cells.length ||
    cells.some((cell) => !cell || /^[\d.]+$/.test(cell))
  )
    return true
  if (!table) return false
  const [a, b] = table.columns
  return table.rows.some(({ values }) =>
    cells.slice(0, 2).some((cell) => values[a!] === cell || values[b!] === cell)
  )
}

/** Splits at blank lines, but not inside a quoted cell. */
function splitBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let current: string[] = []
  let offset = 0
  let quotes = 0
  const lines = text.split(/\r\n?|\n/)
  lines.forEach((line, index) => {
    if (!line.trim() && quotes % 2 === 0) {
      if (current.length) blocks.push({ text: current.join('\n'), offset })
      current = []
      offset = index + 1
      return
    }
    quotes += line.split('"').length - 1
    current.push(line)
  })
  if (current.length) blocks.push({ text: current.join('\n'), offset })
  return blocks
}
