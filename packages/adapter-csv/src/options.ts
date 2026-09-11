import { CsvIssues } from './issues.js'
import type { CsvFailure, CsvParseOptions } from './types.js'

export function normalizeCsvOptions(
  options: CsvParseOptions
): { ok: true; options: Required<CsvParseOptions> } | CsvFailure {
  const issues = new CsvIssues(100)
  if (
    options === null ||
    typeof options !== 'object' ||
    Array.isArray(options)
  ) {
    issues.add({
      code: 'CSV_OPTIONS',
      message: 'CSV options must be an object.',
      field: 'options'
    })
    return issues.failure()
  }
  const {
    delimiter = ',',
    maxCharacters = 10000000,
    maxRows = 100000,
    maxColumns = 256,
    maxIssues = 100
  } = options
  if (
    typeof delimiter !== 'string' ||
    delimiter.length !== 1 ||
    ['"', '\r', '\n', '\ufeff'].includes(delimiter)
  ) {
    issues.add({
      code: 'CSV_OPTIONS',
      message:
        'Delimiter must be one character other than quote, CR, LF or BOM.',
      field: 'delimiter'
    })
  }
  for (const [field, value, minimum] of [
    ['maxCharacters', maxCharacters, 1],
    ['maxRows', maxRows, 0],
    ['maxColumns', maxColumns, 1],
    ['maxIssues', maxIssues, 1]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < minimum)
      issues.add({
        code: 'CSV_OPTIONS',
        field,
        message: `${field} must be a safe integer of at least ${minimum}.`
      })
  }
  return issues.failed
    ? issues.failure()
    : {
        ok: true,
        options: { delimiter, maxCharacters, maxRows, maxColumns, maxIssues }
      }
}
