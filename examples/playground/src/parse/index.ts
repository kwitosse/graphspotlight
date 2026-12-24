import { Collector } from './collector'
import { detectDiagram, findInMarkdown } from './detect'
import { parseJson } from './json'
import { hasArrow, isComment, parseList } from './list'
import { detectDelimiter, parseTables } from './table'
import { LIMITS, type ColumnChoice, type Format, type Parsed } from './types'

export * from './types'

// Most visitors do not need these readers, so they arrive with the first text
// that does.
interface Readers {
  diagram?: typeof import('./diagram').readDiagram
  xml?: typeof import('./xml').readXml
}
const readers: Readers = {}
const readerFor = (format: Format): keyof Readers | undefined =>
  format === 'xml'
    ? 'xml'
    : format === 'mermaid' || format === 'dot'
      ? 'diagram'
      : undefined

/** Loads what `parse` needs for this format. Rejects without a connection. */
export async function loadReader(format: Format): Promise<void> {
  const name = readerFor(format)
  if (name === 'xml') readers.xml ??= (await import('./xml')).readXml
  if (name === 'diagram')
    readers.diagram ??= (await import('./diagram')).readDiagram
}

export function detectFormat(text: string): Format {
  if (/^\s*[[{]/.test(text)) return 'json'
  const diagram = detectDiagram(findInMarkdown(text).text, hasArrow)
  if (diagram) return diagram
  const lines = firstLines(text)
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
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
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
  const name = readerFor(format)
  if (name && !readers[name])
    return { ...new Collector(format).finish(), issues: [], isPending: true }
  if (format === 'xml') return readers.xml!(text)
  if (format === 'mermaid' || format === 'dot') {
    const { text: diagram, others } = findInMarkdown(text)
    const parsed = readers.diagram!(diagram, format)
    if (others > 0)
      parsed.issues.unshift({
        level: 'note',
        message: `The first flowchart is drawn. ${others === 1 ? 'One more diagram' : `${others} more diagrams`} in this text ${others === 1 ? 'is' : 'are'} not.`
      })
    return parsed
  }
  if (format === 'table') return parseTables(text, choice)
  return parseList(text)
}
