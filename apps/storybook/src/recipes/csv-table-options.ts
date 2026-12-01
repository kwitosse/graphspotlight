import {
  parseCsvTable,
  type CsvParseOptions,
  type CsvTableResult
} from '@graphspotlight/adapter-csv'

const inputs = {
  Delimiter: { text: 'id;label\na;Gateway', options: { delimiter: ';' } },
  'Input size': { text: 'id,label\na,Gateway', options: { maxCharacters: 3 } },
  'Row limit': { text: 'id\na\nb', options: { maxRows: 1 } },
  'Column limit': { text: 'id,label\na,Gateway', options: { maxColumns: 1 } },
  'Diagnostic limit': { text: 'id,label\na\nb', options: { maxIssues: 1 } }
} satisfies Record<string, { text: string; options: CsvParseOptions }>

export type CsvTablePreset = keyof typeof inputs
export const csvTablePresets = Object.keys(inputs) as CsvTablePreset[]

export function inspectCsvTableOptions(preset: CsvTablePreset) {
  const { text, options } = inputs[preset]
  const result: CsvTableResult = parseCsvTable(text, options)
  return {
    text,
    options,
    result: result.ok ? { ok: result.ok, table: result.table } : result
  }
}
