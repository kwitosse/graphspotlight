import { Collector } from './collector'
import { parseJson } from './json'
import { hasArrow, isComment, parseList } from './list'
import {
  isOtherDiagram,
  MERMAID_HEADER,
  parseMermaid,
  refuseDiagram
} from './mermaid'
import { detectDelimiter, parseTables } from './table'
import { LIMITS, type ColumnChoice, type Format, type Parsed } from './types'

export * from './types'

export function detectFormat(text: string): Format {
  if (/^\s*[[{]/.test(text)) return 'json'
  const lines = firstLines(text)
  if (lines.some((line) => MERMAID_HEADER.test(line)) || isOtherDiagram(lines))
    return 'mermaid'
  if (lines.filter(hasArrow).length * 2 >= lines.length || lines.length === 0)
    return 'list'
  // `Orders: team=Shop, load=3` has commas, but it is not a table.
  if (lines.some(hasArrow) || /:\s/.test(lines[0]!)) return 'list'
  return detectDelimiter(lines[0]!) ? 'table' : 'list'
}

const firstLines = (text: string) =>
  text
    .slice(0, 20_000)
    .split(/\r\n?|\n/)
    .filter((line) => line.trim() && !isComment(line))

/** Reads any supported text. Never throws. */
export function parse(input: string, choice: ColumnChoice = {}): Parsed {
  const text = input.replace(/^\uFEFF/, '')
  // An empty field is an empty graph, not a mistake.
  if (!text.trim()) return { ...parseList(''), issues: [] }
  const format = detectFormat(text)
  if (text.length > LIMITS.characters) {
    const out = new Collector(format)
    out.note(
      'This text is longer than one million characters. Paste a smaller part.',
      undefined,
      'error'
    )
    return out.finish()
  }
  if (format === 'json') return parseJson(text)
  if (format === 'mermaid')
    return isOtherDiagram(firstLines(text))
      ? refuseDiagram()
      : parseMermaid(text)
  if (format === 'table') return parseTables(text, choice)
  return parseList(text)
}
