import { createRawGraphFromRecords } from '@graphspotlight/core'

export const limits = Object.freeze({
  sheets: 8,
  rows: 4002,
  columns: 32,
  cells: 20000,
  text: 512
})

export interface WorkbookDate {
  readonly kind: 'date'
  readonly iso: string
}

type Value = string | number | boolean | WorkbookDate
type Cell = Value | null | undefined | { readonly kind: 'formula' }

export interface WorkbookSnapshot {
  readonly sheets: readonly {
    readonly name: string
    readonly rows: readonly (readonly Cell[])[]
  }[]
}

interface Columns {
  readonly sheet: string
  readonly id: string
  readonly label?: string
  readonly data?: readonly string[]
}

export interface WorkbookMapping {
  readonly nodes: Columns
  readonly edges: Columns & { readonly source: string; readonly target: string }
}

export class WorkbookInputError extends Error {
  constructor(
    readonly code: 'shape' | 'limit' | 'mapping' | 'cell' | 'formula',
    message: string
  ) {
    super(message)
    this.name = 'WorkbookInputError'
  }
}

function fail(code: WorkbookInputError['code'], message: string): never {
  throw new WorkbookInputError(code, message)
}

function plainRecord(input: unknown): input is object {
  return (
    input !== null &&
    typeof input === 'object' &&
    [null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
}

function ownValue(input: object, key: string | number): unknown {
  const property = Object.getOwnPropertyDescriptor(input, key)
  if (!property) return undefined
  if (!('value' in property))
    fail('shape', 'Use data properties in the workbook snapshot.')
  return property.value
}

interface Sheet {
  index: number
  rows: readonly (readonly unknown[])[]
}

function admitWorkbook(input: unknown) {
  if (!plainRecord(input))
    fail('shape', 'Expected a normalized workbook snapshot.')
  const sheets = ownValue(input, 'sheets')
  if (!Array.isArray(sheets)) fail('shape', 'Expected a sheets array.')
  if (sheets.length > limits.sheets)
    fail('limit', 'Workbook exceeds ' + limits.sheets + ' sheets.')

  const admitted = new Map<string, Sheet>()
  let rowsUsed = 0
  let cellsUsed = 0
  for (let index = 0; index < sheets.length; index++) {
    const sheet = ownValue(sheets, index)
    const where = 'Sheet ' + (index + 1) + ': '
    if (!plainRecord(sheet)) fail('shape', where + 'expected a sheet record.')
    const name = ownValue(sheet, 'name')
    const rows = ownValue(sheet, 'rows')
    if (
      typeof name !== 'string' ||
      name.length > limits.text ||
      name.trim() === '' ||
      !Array.isArray(rows)
    )
      fail('shape', where + 'expected a nonempty name and an array of rows.')
    if (admitted.has(name)) fail('mapping', where + 'duplicate sheet name.')
    rowsUsed += rows.length
    if (rowsUsed > limits.rows)
      fail('limit', 'Workbook exceeds ' + limits.rows + ' rows.')
    for (let row = 0; row < rows.length; row++) {
      const cells = ownValue(rows, row)
      if (!Array.isArray(cells))
        fail('shape', where + 'expected a cell array at row ' + (row + 1) + '.')
      if (cells.length > limits.columns)
        fail(
          'limit',
          where +
            'row ' +
            (row + 1) +
            ' exceeds ' +
            limits.columns +
            ' columns.'
        )
      cellsUsed += cells.length
      if (cellsUsed > limits.cells)
        fail('limit', 'Workbook exceeds ' + limits.cells + ' cell slots.')
    }
    admitted.set(name, { index: index + 1, rows })
  }
  return admitted
}

function readValue(input: unknown, where: string): Value | undefined {
  if (input === null || input === undefined) return undefined
  if (typeof input === 'string') {
    if (input.length > limits.text)
      fail('limit', where + 'text exceeds ' + limits.text + ' characters.')
    return input
  }
  if (
    typeof input === 'boolean' ||
    (typeof input === 'number' && Number.isFinite(input))
  )
    return input
  if (plainRecord(input)) {
    const kind = ownValue(input, 'kind')
    if (kind === 'formula')
      fail(
        'formula',
        where + 'formula cells are unsupported, including cached results.'
      )
    if (kind === 'date') {
      const iso = ownValue(input, 'iso')
      if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        const date = new Date(iso + 'T00:00:00.000Z')
        if (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === iso
        )
          return { kind, iso }
      }
      fail('cell', where + 'expected a valid calendar date in YYYY-MM-DD form.')
    }
  }
  return fail(
    'cell',
    where + 'expected text, a finite number, a boolean, a date or a blank.'
  )
}

interface ColumnValue {
  value: Value | undefined
  where: string
}
type ReadColumn = (column: string) => ColumnValue

function mapRows<T>(
  sheet: Sheet,
  columns: readonly string[],
  toRecord: (read: ReadColumn) => T
) {
  const prefix = 'Sheet ' + sheet.index + ', row '
  const at = (row: number, col: number) =>
    prefix + (row + 1) + ', column ' + (col + 1) + ': '
  const header = ownValue(sheet.rows, 0) as readonly unknown[] | undefined
  if (!header) fail('mapping', prefix + '1: header row is missing.')
  const positions = new Map<string, number>()
  for (let col = 0; col < header.length; col++) {
    const name = readValue(ownValue(header, col), at(0, col))
    if (name === undefined) continue
    if (typeof name !== 'string' || name.trim() === '')
      fail('mapping', at(0, col) + 'expected a nonblank text header.')
    if (positions.has(name)) fail('mapping', at(0, col) + 'duplicate header.')
    positions.set(name, col)
  }
  for (const column of columns)
    if (!positions.has(column))
      fail('mapping', prefix + '1: missing mapped header "' + column + '".')

  const records: T[] = []
  for (let row = 1; row < sheet.rows.length; row++) {
    const cells = ownValue(sheet.rows, row) as readonly unknown[]
    const values = Array.from({ length: cells.length }, (_, col) =>
      readValue(ownValue(cells, col), at(row, col))
    )
    if (values.every((value) => value === undefined)) continue
    records.push(
      toRecord((column) => {
        const col = positions.get(column)!
        return { value: values[col], where: at(row, col) }
      })
    )
  }
  return records
}

function id(read: ReadColumn, column: string): string {
  const { value, where } = read(column)
  if (typeof value !== 'string' || value.length === 0 || value.trim() !== value)
    fail(
      'cell',
      where + 'IDs must be nonempty text without surrounding whitespace.'
    )
  return value
}

function label(read: ReadColumn, column?: string): string | undefined {
  if (column === undefined) return undefined
  const { value, where } = read(column)
  if (value !== undefined && typeof value !== 'string')
    fail('cell', where + 'labels must be text or blank.')
  return value
}

function mapData(read: ReadColumn, columns: readonly string[]) {
  return Object.fromEntries(
    columns.flatMap((column) => {
      const { value } = read(column)
      return value === undefined ? [] : [[column, value] as const]
    })
  )
}

/** Convert a bounded, inert cell snapshot using an explicit host-owned mapping. */
export function convertWorkbook(snapshot: unknown, mapping: WorkbookMapping) {
  const workbook = admitWorkbook(snapshot)
  const { nodes, edges } = mapping
  if (nodes.sheet === edges.sheet)
    fail('mapping', 'Choose distinct sheets for nodes and edges.')
  const nodeSheet = workbook.get(nodes.sheet)
  const edgeSheet = workbook.get(edges.sheet)
  if (!nodeSheet || !edgeSheet)
    fail('mapping', 'The chosen node or edge sheet is missing.')
  const nodeData = nodes.data ?? []
  const edgeData = edges.data ?? []
  if (nodeData.length > limits.columns || edgeData.length > limits.columns)
    fail('mapping', 'Too many data columns selected.')
  return createRawGraphFromRecords({
    nodes: mapRows(
      nodeSheet,
      [
        nodes.id,
        ...(nodes.label === undefined ? [] : [nodes.label]),
        ...nodeData
      ],
      (read) => ({
        id: id(read, nodes.id),
        label: label(read, nodes.label),
        data: mapData(read, nodeData)
      })
    ),
    node: {
      id: (row) => row.id,
      label: (row) => row.label,
      data: (row) => row.data
    },
    edges: mapRows(
      edgeSheet,
      [
        edges.id,
        edges.source,
        edges.target,
        ...(edges.label === undefined ? [] : [edges.label]),
        ...edgeData
      ],
      (read) => ({
        id: id(read, edges.id),
        source: id(read, edges.source),
        target: id(read, edges.target),
        label: label(read, edges.label),
        data: mapData(read, edgeData)
      })
    ),
    edge: {
      id: (row) => row.id,
      source: (row) => row.source,
      target: (row) => row.target,
      label: (row) => row.label,
      data: (row) => row.data
    }
  })
}
