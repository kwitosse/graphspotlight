import { Collector } from './collector'
import { hasArrow } from './list'
import type { Parsed } from './types'

export const MERMAID_HEADER =
  /^\s*(?:graph|flowchart)(?:\s+(TB|TD|BT|LR|RL))?\s*;?\s*$/

// First lines of the other diagram types. The second group are everyday words.
const OTHER_DIAGRAM =
  /^(?:sequenceDiagram|(?:class|state)Diagram(?:-v2)?|erDiagram|gitGraph:?|quadrantChart|requirementDiagram|C4[A-Z]\w+|zenuml|\w+-beta)$/
const OTHER_DIAGRAM_WORD =
  /^(?:gantt|journey|mindmap|timeline|kanban|pie(?:\s+(?:showData|title\s.+))?)$/

/** Whether the text is a Mermaid diagram without nodes and links to read. */
export function isOtherDiagram(lines: string[]): boolean {
  // Mermaid allows a block of settings between two `---` lines first.
  const end = lines[0]?.trim() === '---' ? lines.indexOf('---', 1) : -1
  const [first = '', ...rest] = lines.slice(end + 1).map((line) => line.trim())
  return (
    OTHER_DIAGRAM.test(first) ||
    (OTHER_DIAGRAM_WORD.test(first) && rest.length > 0 && !rest.some(hasArrow))
  )
}

export function refuseDiagram(): Parsed {
  const out = new Collector('mermaid')
  out.note(
    'Of the Mermaid diagrams, only flowcharts can be read here.',
    undefined,
    'error'
  )
  return out.finish()
}

// `-->`, `---`, `-.->`, `==>`, with text as `-->|text|` or `-- text -->`.
// Spaces belong to one part only. Otherwise, a long gap takes minutes to read.
const LINK =
  /\s*(?:<)?(?:(--|==|-\.)\s+(?!\s)([^|>]+?)(?<!\s)\s+(?!\s))?(-{2,}[>ox-]?|={2,}[>=]?|-?\.+->?)(?:\s*\|([^|]*)\|)?\s*/y
const NODE =
  /([\p{L}\p{N}_.-]*?[\p{L}\p{N}_])(?=$|[\s[({>;&:]|--|==|-\.|<)(?:(?:\[\[|\[\(|\(\(\(|\(\(|\(\[|\{\{|\[\/|\[\\|\[|\(|\{|>)("[^"]*"|.*?)(?:\]\]|\)\]|\)\)\)|\)\)|\]\)|\}\}|\/\]|\\\]|\]|\)|\}))?(?::::[\w-]+)?/uy
const IGNORED =
  /^(?:classDef|class|style|linkStyle|click|direction|accTitle|accDescr)\b/

/** Reads the common part of Mermaid flowcharts: nodes, links and subgraphs. */
export function parseMermaid(text: string): Parsed {
  const out = new Collector('mermaid')
  const groups: string[] = []
  let direction: 'LR' | 'TB' | undefined

  text.split(/\r\n?|\n/).forEach((raw, index) => {
    const line = index + 1
    const header = MERMAID_HEADER.exec(raw)
    if (header) {
      direction = /LR|RL/.test(header[1] ?? '') ? 'LR' : 'TB'
      return
    }
    for (const statement of raw.replace(/%%.*$/, '').split(';')) {
      const content = statement.trim()
      if (!content || IGNORED.test(content)) continue
      const group = /^subgraph\s+(?:\S+\s*\[(.+)\]|(.+))$/.exec(content)
      if (group) {
        groups.push(clean(group[1] ?? group[2]!))
        continue
      }
      if (content === 'subgraph' || content === 'end') {
        if (content === 'end') groups.pop()
        else groups.push('')
        continue
      }
      if (!statementTo(out, content, line, groups.at(-1)))
        out.note('This line was not understood and is left out.', line)
    }
  })
  return out.finish(direction ? { direction } : {})
}

function statementTo(
  out: Collector,
  text: string,
  line: number,
  group: string | undefined
): boolean {
  let at = 0
  function nodes(): string[] | null {
    const ids: string[] = []
    for (;;) {
      NODE.lastIndex = at
      const match = NODE.exec(text)
      if (!match) return null
      at = NODE.lastIndex
      const [, id, label] = match
      found.push({
        id: id!,
        label: label === undefined ? undefined : clean(label)
      })
      ids.push(id!)
      const and = /^\s*&\s*/.exec(text.slice(at))
      if (!and) return ids
      at += and[0].length
    }
  }

  // Collect first, so that a line with an error adds nothing.
  const found: { id: string; label: string | undefined }[] = []
  const links: {
    from: string[]
    to: string[]
    label: string
    arrow: string
  }[] = []
  let from = nodes()
  if (!from) return false
  while (at < text.length) {
    LINK.lastIndex = at
    const match = LINK.exec(text)
    if (!match) return false
    at = LINK.lastIndex
    const to = nodes()
    if (!to) return false
    links.push({
      from,
      to,
      label: clean(match[4] ?? match[2] ?? ''),
      arrow: match[3]!
    })
    from = to
  }
  for (const { id, label } of found)
    out.node(id, line, label, group && !out.has(id) ? { group } : undefined)
  for (const link of links)
    for (const source of link.from)
      for (const target of link.to)
        out.edge(source, target, {
          line,
          directed: link.arrow.endsWith('>'),
          ...(link.label ? { label: link.label } : {})
        })
  return true
}

function clean(text: string): string {
  return text
    .trim()
    .replace(/^"([^]*)"$/, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .trim()
}
