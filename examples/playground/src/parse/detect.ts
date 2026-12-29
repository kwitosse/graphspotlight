import type { Format } from './types'

const MERMAID_HEADER =
  /^\s*(?:graph|flowchart(?:-elk)?)(?:[ \t]+(?:TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?:;.*)?$/

// First lines of the other diagram types. The second group are everyday words.
const OTHER_DIAGRAM =
  /^(?:sequenceDiagram|(?:class|state)Diagram(?:-v2)?|erDiagram|gitGraph:?|quadrantChart|requirementDiagram|C4[A-Z]\w+|zenuml|\w+-beta)$/
const OTHER_DIAGRAM_WORD =
  /^(?:gantt|journey|mindmap|timeline|kanban|pie(?:\s+(?:showData|title\s.+))?)$/

const DOT = /\s*(?:strict\s+)?(?:di)?graph(?:\s+(?:"[^"\n]*"|[\w.-]+))?\s*\{/iy
const DOT_COMMENT = /\s*(?:(?:\/\/|#).*\n|\/\*[^]*?\*\/)/y

function isDot(text: string): boolean {
  let at = 0
  // One comment at a time. A single pattern for all could try endlessly.
  for (DOT_COMMENT.lastIndex = 0; DOT_COMMENT.test(text);)
    at = DOT_COMMENT.lastIndex
  DOT.lastIndex = at
  return DOT.test(text)
}

/** Recognizes the formats that have a reader of their own. */
export function detectDiagram(
  text: string,
  hasArrow: (line: string) => boolean
): Extract<Format, 'mermaid' | 'dot' | 'xml'> | undefined {
  const start = text.slice(0, 20_000)
  if (/^\s*<(?:\?xml|!--|(?:graphml|gexf)\b)/i.test(start)) return 'xml'
  if (isDot(start)) return 'dot'
  // Mermaid allows settings between two `---` lines or in `%%{ }%%` first.
  const [first = '', ...rest] = start
    .replace(/^\s*---[ \t]*\n[^]*?\n[ \t]*---[ \t]*(?=\n|$)/, '')
    .replace(/%%\{[^]*?\}%%/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('%%'))
  return MERMAID_HEADER.test(first) ||
    OTHER_DIAGRAM.test(first) ||
    (OTHER_DIAGRAM_WORD.test(first) && rest.length > 0 && !rest.some(hasArrow))
    ? 'mermaid'
    : undefined
}

/**
 * Finds the first diagram in a Markdown text. The other lines become empty, so
 * that line numbers stay correct.
 */
export function findInMarkdown(text: string): { text: string; others: number } {
  const lines = text.split('\n')
  let shown: string[] | undefined
  let others = 0
  for (let at = 0; at < lines.length; at++) {
    const fence = /^\s*(`{3,}|~{3,}|:{3})\s*(?:mermaid|dot|graphviz)\b/i.exec(
      lines[at]!
    )
    if (!fence) continue
    const start = at + 1
    do at++
    while (at < lines.length && !lines[at]!.trim().startsWith(fence[1]!))
    const body = lines.slice(start, at)
    const isFlow = /^[ \t]*(?:strict|digraph|graph|flowchart)\b/m.test(
      body.join('\n')
    )
    if (shown || !isFlow) others++
    else shown = [...Array<string>(start).fill(''), ...body]
  }
  return shown ? { text: shown.join('\n'), others } : { text, others: 0 }
}
