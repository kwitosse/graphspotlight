import { CsvIssues } from './issues.js'
import { normalizeCsvOptions } from './options.js'
import type { CsvParseOptions, CsvRow, CsvTableResult } from './types.js'

/** Name the delimiter an Excel `sep=` line asks for when another one is in use. */
export function separatorHint(columns: readonly string[]): string {
  const hint = columns.length === 1 && /^sep=(.)$/i.exec(columns[0]!)?.[1]
  return hint
    ? ` The first line asks for the delimiter ${JSON.stringify(hint)}. Pass { delimiter: ${JSON.stringify(hint)} }.`
    : ''
}

/** Parse strict quoted delimited text without coercing cell values or publishing partial tables. */
export function parseCsvTable(
  text: string,
  options: CsvParseOptions = {}
): CsvTableResult {
  const normalized = normalizeCsvOptions(options)
  if (!normalized.ok) return normalized
  const { delimiter, maxCharacters, maxRows, maxColumns, maxIssues } =
    normalized.options
  const issues = new CsvIssues(maxIssues)
  if (typeof text !== 'string') {
    issues.add({
      code: 'CSV_OPTIONS',
      message: 'CSV text must be a string.',
      field: 'text'
    })
    return issues.failure()
  }
  if (text.length > maxCharacters) {
    issues.add({
      code: 'CSV_LIMIT',
      message: `Table exceeds ${maxCharacters} UTF-16 code units.`,
      field: 'maxCharacters'
    })
    return issues.failure()
  }
  const input = text.startsWith('\ufeff') ? text.slice(1) : text
  let columns: string[] | undefined
  let headerLine = 1
  const rows: CsvRow[] = []
  let dataRows = 0
  // Separator-only records of another width. Harmless at the end of the text.
  let blankLines: number[] = []
  let fields: string[] = []
  let state: 'bare' | 'quoted' | 'closed' = 'bare'
  let fieldStart = 0
  let quotedValue = ''
  let recordStart = 0
  let recordLine = 1
  let line = 1
  let cursor = 0

  const syntax = (message: string): CsvTableResult => {
    issues.add({
      code: 'CSV_SYNTAX',
      message,
      line: recordLine,
      columnIndex: fields.length + 1
    })
    return issues.failure()
  }
  const field = (end: number): string =>
    state === 'closed' ? quotedValue : input.slice(fieldStart, end)
  const record = (end: number): boolean => {
    if (end === recordStart && fields.length === 0 && state === 'bare')
      return true
    // Excel's delimiter hint. Read as a header it would name an empty column.
    if (
      columns === undefined &&
      input.slice(recordStart, end).toLowerCase() === `sep=${delimiter}`
    )
      return true
    fields.push(field(end))
    if (columns === undefined) {
      columns = fields
      headerLine = recordLine
      const seen = new Set<string>()
      for (const [index, column] of columns.entries()) {
        if (!column.trim())
          issues.add({
            code: 'CSV_HEADER',
            message: columns.slice(index).some((name) => name.trim())
              ? 'Header names must not be empty.'
              : 'Header names must not be empty. Delete the empty columns after the last name and export again.',
            line: recordLine,
            columnIndex: index + 1
          })
        else if (seen.has(column))
          issues.add({
            code: 'CSV_HEADER',
            message: `Duplicate header ${JSON.stringify(column)}.`,
            line: recordLine,
            column,
            columnIndex: index + 1
          })
        seen.add(column)
      }
      return !issues.failed
    }
    dataRows += 1
    if (dataRows > maxRows) {
      issues.add({
        code: 'CSV_LIMIT',
        message: `Table exceeds ${maxRows} data records.`,
        line: recordLine,
        field: 'maxRows'
      })
      return false
    }
    const expected = columns.length
    const rowLength = (received: string, line: number, hint = '') =>
      issues.add({
        code: 'CSV_ROW_LENGTH',
        message: `Expected ${expected} fields, received ${received}.${hint}`,
        line
      })
    const blank = fields.every((cell) => cell === '')
    if (blank && fields.length !== expected) {
      blankLines.push(recordLine)
      return true
    }
    if (!blank) {
      for (const blankLine of blankLines)
        rowLength(
          'a row of separators only',
          blankLine,
          ' Delete the blank row and export again.'
        )
      blankLines = []
    }
    if (fields.length !== expected) {
      rowLength(String(fields.length), recordLine, separatorHint(columns))
    } else {
      const values = Object.freeze(
        Object.fromEntries(
          columns.map((column, index) => [column, fields[index]!])
        )
      )
      rows.push(Object.freeze({ line: recordLine, values }))
    }
    return true
  }

  while (cursor < input.length) {
    const character = input[cursor]
    if (state === 'quoted') {
      if (character === '"') {
        if (input[cursor + 1] === '"') {
          cursor += 2
          continue
        }
        quotedValue = input.slice(fieldStart, cursor).replaceAll('""', '"')
        state = 'closed'
        cursor += 1
        continue
      }
      if (character === '\r' || character === '\n') {
        line += 1
        cursor += character === '\r' && input[cursor + 1] === '\n' ? 2 : 1
      } else cursor += 1
      continue
    }
    if (character === delimiter) {
      if (fields.length + 1 >= maxColumns) {
        issues.add({
          code: 'CSV_LIMIT',
          message: `Table exceeds ${maxColumns} columns.`,
          line: recordLine,
          columnIndex: fields.length + 2,
          field: 'maxColumns'
        })
        return issues.failure()
      }
      fields.push(field(cursor))
      cursor += 1
      fieldStart = cursor
      state = 'bare'
      continue
    }
    if (character === '\r' || character === '\n') {
      if (!record(cursor)) return issues.failure()
      cursor += character === '\r' && input[cursor + 1] === '\n' ? 2 : 1
      line += 1
      recordLine = line
      recordStart = cursor
      fieldStart = cursor
      state = 'bare'
      fields = []
      continue
    }
    if (state === 'closed')
      return syntax(
        'Only a delimiter, newline or EOF may follow a closing quote.'
      )
    if (character === '"') {
      if (cursor !== fieldStart)
        return syntax('A quoted field must begin with its opening quote.')
      fieldStart = ++cursor
      state = 'quoted'
    } else cursor += 1
  }
  if (state === 'quoted')
    return syntax('Quoted field is not closed before the end of input.')
  if (!record(cursor)) return issues.failure()
  if (columns === undefined) {
    issues.add({
      code: 'CSV_HEADER',
      message: 'A nonempty header record is required.',
      line: 1
    })
    return issues.failure()
  }
  if (issues.failed) return issues.failure()
  return Object.freeze({
    ok: true,
    table: Object.freeze({
      columns: Object.freeze(columns),
      headerLine,
      rows: Object.freeze(rows)
    })
  })
}
