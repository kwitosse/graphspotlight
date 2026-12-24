import { Builder, setValue, type Edge, type Node } from './builder.js'
import { cssColor } from './colors.js'
import { DiagramError, failure, Lines, prepare } from './issues.js'
import { decodeEntities, safeLink, stripTags } from './text.js'
import type {
  DiagramDirection,
  DiagramResult,
  MermaidOptions
} from './types.js'

// [opening, closing, name of the shape in Mermaid]. Longer openings first.
const BRACKETS = [
  ['(((', [')))'], 'dbl-circ'],
  ['((', ['))'], 'circle'],
  ['([', ['])'], 'stadium'],
  ['(-', ['-)'], 'ellipse'],
  ['[[', [']]'], 'fr-rect'],
  ['[(', [')]'], 'cyl'],
  ['[/', ['/]', '\\]'], 'lean-r'],
  ['[\\', ['\\]', '/]'], 'lean-l'],
  ['{{', ['}}'], 'hex'],
  ['{', ['}'], 'diam'],
  ['[', [']'], 'rect'],
  ['(', [')'], 'rounded'],
  ['>', [']'], 'odd']
] as const

const SHAPES: Readonly<Record<string, string>> = {
  rect: 'square',
  rounded: 'rounded-rect',
  stadium: 'pill',
  ellipse: 'ellipse',
  circle: 'circle',
  diam: 'diamond',
  hex: 'hexagon',
  tri: 'triangle'
}
const ALIASES: Readonly<Record<string, string>> = {
  proc: 'rect',
  process: 'rect',
  rectangle: 'rect',
  square: 'rect',
  event: 'rounded',
  terminal: 'stadium',
  pill: 'stadium',
  circ: 'circle',
  decision: 'diam',
  diamond: 'diam',
  question: 'diam',
  hexagon: 'hex',
  prepare: 'hex',
  extract: 'tri',
  triangle: 'tri',
  db: 'cyl',
  database: 'cyl',
  cylinder: 'cyl'
}
// The closest outline for shapes that do not exist here.
const NEAR: readonly [RegExp, string][] = [
  [/^(?:cyl|h-cyl|lin-cyl|das|disk|datastore|data-store|delay)/, 'pill'],
  [/circ|^(?:start|stop|junction|summary|bang|cloud|person)$/, 'circle'],
  [/tri|^manual-file$/, 'triangle'],
  [/pent|^loop-limit$/, 'pentagon']
]

const HEADER =
  /\s*(?:flowchart-elk|flowchart|graph)(?:[ \t]+(TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?=[\n;]|%%|$)/y
const DIRECTIONS: Readonly<Record<string, DiagramDirection>> = {
  TD: 'TB',
  TB: 'TB',
  v: 'TB',
  BT: 'BT',
  '^': 'BT',
  LR: 'LR',
  '>': 'LR',
  RL: 'RL',
  '<': 'RL'
}

// A dash or an equals sign belongs to a name unless a link starts there.
const ID = /(?:[^\s[\](){}<>|;@"\-=:~]|-(?=[^>\-.\s])|=(?!=)|:(?!::)|~(?!~~))+/y
const EDGE_ID = '(?:([^\\s"@]+)@)?'
const LINK = new RegExp(
  `\\s*${EDGE_ID}([xo<]?)(--+[-xo>]|==+[=xo>]|-?\\.+-[xo>]?|~~~+)\\s*`,
  'y'
)
const TEXT_LINK = new RegExp(
  `\\s*${EDGE_ID}([xo<]?)(?:` +
    [
      '--\\s*("[^"]*"\\s*|(?:[^-\\n]|-(?!-))+?)(--+[-xo>])',
      '==\\s*("[^"]*"\\s*|(?:[^=\\n]|=(?!=))+?)(==+[=xo>])',
      '-\\.\\s*("[^"]*"\\s*|(?:[^.\\n]|\\.(?!\\.*-))+?)(\\.+-[xo>]?)'
    ].join('|') +
    ')\\s*',
  'y'
)
const PIPE_TEXT = /\|\s*("[^"]*"|[^|]*?)\s*\|\s*/y
const STATEMENT_END = /[ \t]*(?:$|[;\n]|%%[^\n]*)/y

interface Vertex {
  readonly id: string
  readonly line: number
  label?: string
  shape?: string
  hasDetails?: boolean
  readonly classes: string[]
}
interface Link {
  readonly from: readonly Vertex[]
  readonly to: readonly Vertex[]
  readonly id: string | undefined
  readonly start: string
  readonly line: string
  readonly label: string
  readonly at: number
}
type Style = readonly (readonly [name: string, value: string])[]

/**
 * Reads a Mermaid flowchart: nodes, links, subgraphs, shapes, colors and
 * addresses. What a graph cannot hold is named in `issues`.
 */
export function parseMermaid(
  text: string,
  options?: MermaidOptions
): DiagramResult {
  const errors: DiagramError[] = []
  try {
    const settings = prepare(text, options)
    const reader = new MermaidReader(text, new Builder(settings), (error) => {
      // A limit is final. Skipping a statement would not change it.
      if (error.code !== 'DIAGRAM_SYNTAX') throw error
      if (settings.skipInvalidStatements) return true
      errors.push(error)
      if (errors.length >= settings.maxIssues) throw error
      return false
    })
    const result = reader.read()
    return errors.length ? failure(errors) : result
  } catch (error) {
    if (!(error instanceof DiagramError)) throw error
    return failure(errors.includes(error) ? errors : [...errors, error])
  }
}

class MermaidReader {
  private readonly text: string
  private readonly lines: Lines
  private at = 0
  private readonly subgraphs: { id: string; label: string; line: number }[] = []
  private readonly classes = new Map<string, Style>()
  private readonly nodeClasses = new Map<string, string[]>()
  private readonly nodeStyles = new Map<string, Style>()
  private readonly edgeStyles: { target: number | 'default'; style: Style }[] =
    []
  /** Every link in order, because `linkStyle` counts invisible ones too. */
  private readonly drawn: (Edge | null)[] = []
  private readonly edgeIds = new Map<string, Edge | null>()

  constructor(
    text: string,
    private readonly out: Builder,
    /** Returns whether to go on without the statement. */
    private readonly onError: (error: DiagramError) => boolean
  ) {
    this.text = this.withoutSettings(
      text.replace(/^\uFEFF/, ' ').replace(/\r\n?/g, '\n')
    )
    this.lines = new Lines(this.text)
  }

  read(): DiagramResult {
    this.header()
    for (;;) {
      this.match(/(?:[\s;]+|%%[^\n]*)*/y)
      if (this.at >= this.text.length) break
      const start = this.at
      try {
        this.statement()
      } catch (error) {
        if (!(error instanceof DiagramError)) throw error
        if (this.onError(error))
          this.out.issues.info(
            'DIAGRAM_SYNTAX',
            `Left out: ${error.message}`,
            error.place.line
          )
        // Go on after the line, so that one run finds every mistake.
        this.at = Math.max(start, this.at)
        this.match(/[^\n]*/y)
      }
    }
    while (this.subgraphs.length) {
      const { line } = this.subgraphs.at(-1)!
      const error = new DiagramError(
        'DIAGRAM_SYNTAX',
        'This subgraph has no "end".',
        { line }
      )
      if (this.onError(error))
        this.out.issues.info('DIAGRAM_CHANGED', error.message, line)
      this.closeSubgraph()
    }
    this.out.standInForGroups()
    this.applyStyles()
    return this.out.finish()
  }

  /** Blanks settings and comments but keeps every line where it is. */
  private withoutSettings(text: string): string {
    const blank = (part: string) => part.replace(/[^\n]/g, ' ')
    return text
      .replace(
        /^\s*---[ \t]*\n(?:([^]*?)\n)?[ \t]*---[ \t]*(?=\n|$)/,
        (whole, body: string = '') => {
          const title = /^title:[ \t]*(.+)$/m.exec(body)?.[1]
          if (title) this.out.title = unquote(title.trim())
          if (/^(?!title:|\s|#)\S/m.test(body)) this.settingsNotice(1)
          return blank(whole)
        }
      )
      .replace(/%%\{[^]*?\}%%/g, (whole, offset: number, all: string) => {
        this.settingsNotice(all.slice(0, offset).split('\n').length)
        return blank(whole)
      })
      .replace(/^[ \t]*%%.*$/gm, blank)
  }

  private settingsNotice(line: number): void {
    this.unsupported('Mermaid settings and themes are not applied.', line)
  }

  private header(): void {
    const match = this.match(HEADER)
    if (match) {
      if (match[1]) this.out.direction = DIRECTIONS[match[1]]!
      return
    }
    this.match(/\s*/y)
    const word = /^[\w-]+/.exec(this.text.slice(this.at, this.at + 80))?.[0]
    if (
      word &&
      /^(?:sequenceDiagram|(?:class|state)Diagram(?:-v2)?|erDiagram|gitGraph|quadrantChart|requirementDiagram|C4\w+|zenuml|gantt|journey|mindmap|timeline|kanban|pie|architecture|\w+-beta)$/.test(
        word
      )
    )
      throw new DiagramError(
        'DIAGRAM_TYPE',
        `This is a Mermaid ${word}. Only flowcharts can be read.`,
        this.lines.at(this.at)
      )
    this.fail(
      'A flowchart starts with "flowchart" or "graph" and a direction such as LR.'
    )
  }

  private statement(): void {
    const word = this.match(
      /(subgraph|end|direction|style|classDef|class|linkStyle|click|accTitle|accDescr)(?=[\s;:{]|$)/y
    )?.[1]
    if (!word) return this.vertices()
    const start = this.at
    switch (word) {
      case 'subgraph':
        return this.openSubgraph()
      case 'end':
        if (!this.subgraphs.length)
          this.fail('There is no open subgraph to end.', start - 3)
        this.end()
        return this.closeSubgraph()
      case 'accDescr':
        // A longer description stands in braces.
        if (!this.match(/\s*\{[^}]*\}/y)) this.rest(true)
        return
      case 'accTitle': {
        const title = this.rest(true).replace(/^\s*:\s*/, '')
        this.out.title ??= title
        return
      }
    }
    const rest = this.rest()
    const line = this.lines.at(start).line
    const [, target = '', value = ''] = /^(\S+)\s*(.*)$/.exec(rest) ?? []
    if (word === 'direction') {
      if (!Object.hasOwn(DIRECTIONS, rest))
        this.fail(`Unknown direction ${JSON.stringify(rest)}.`, start)
      if (this.subgraphs.length)
        this.unsupported('A subgraph cannot have its own direction.', line)
      else this.out.direction = DIRECTIONS[rest]!
      return
    }
    if (!target || (!value && word !== 'classDef'))
      this.fail(`This "${word}" is incomplete.`, start)
    if (word === 'click') return this.click(target, value, line)
    const names = target.split(',').filter(Boolean)
    if (word === 'class') {
      for (const id of names) this.addClass(id, value)
      return
    }
    const style = readStyle(value)
    if (word === 'classDef')
      for (const name of names) this.classes.set(name, style)
    else if (word === 'style')
      for (const id of names)
        this.nodeStyles.set(id, [...(this.nodeStyles.get(id) ?? []), ...style])
    else
      for (const name of names) {
        if (name !== 'default' && !/^\d+$/.test(name))
          this.fail(`"linkStyle" needs the number of a link.`, start)
        this.edgeStyles.push({
          target: name === 'default' ? name : Number(name),
          style: readStyle(value.replace(/^interpolate\s+\S+\s*/, ''))
        })
      }
  }

  private openSubgraph(): void {
    const { line } = this.lines.at(this.at)
    this.match(/[ \t]*/y)
    let id = ''
    let label: string | undefined
    const quoted = this.match(/"([^"]*)"[ \t]*/y)
    if (quoted) id = label = clean(quoted[1]!)
    else {
      id = this.match(/(?:[^\s[;]|[ \t]+(?![ \t[;\n]))+/y)?.[0] ?? ''
      this.match(/[ \t]*/y)
      if (this.text[this.at] === '[') {
        const start = this.at++
        label = this.bracketText([']'], start).label
      }
    }
    this.end()
    if (!id || /\s/.test(id)) {
      // Mermaid makes up an ID here as well.
      label ??= clean(id)
      id = ''
    }
    this.unnamed += id ? 0 : 1
    this.subgraphs.push({
      id: id || `subgraph-${this.unnamed}`,
      label: label ?? id,
      line
    })
    this.out.open()
  }
  private unnamed = 0

  private closeSubgraph(): void {
    const { id, label, line } = this.subgraphs.pop()!
    if (this.out.isEmpty && !this.out.hasGroup(id)) {
      // Mermaid draws an empty subgraph as a box, so it becomes a node.
      this.out.close()
      this.out.node(id, line).node.label ??= label
    } else this.out.close({ id, label })
  }

  private vertices(): void {
    // Read all of it first, so that a line with a mistake adds nothing.
    const chain: Link[] = []
    const first = this.vertexList()
    let from = first
    for (;;) {
      const at = this.at
      const link = this.match(LINK)
      let label = ''
      let match = link
      let line = link?.[3]
      if (!match) {
        match = this.match(TEXT_LINK)
        if (!match) break
        label = clean(match[3] ?? match[5] ?? match[7] ?? '')
        line = match[4] ?? match[6] ?? match[8]
      } else {
        const text = this.match(PIPE_TEXT)
        if (text) label = clean(text[1]!)
      }
      const to = this.vertexList()
      chain.push({
        from,
        to,
        id: match[1],
        start: match[2]!,
        line: line!,
        label,
        at: at + (/^\s*/.exec(match[0])?.[0].length ?? 0)
      })
      from = to
    }
    this.end()

    const alone = !chain.length && first.length === 1 ? first[0]! : undefined
    if (alone && this.edgeIds.has(alone.id)) {
      if (alone.label) {
        const edge = this.edgeIds.get(alone.id)
        if (edge) edge.label = alone.label
      }
      return
    }
    // `group@{ view: collapsed }` is about the subgraph, not about a new node.
    if (alone?.hasDetails && this.out.hasGroup(alone.id)) return
    for (const vertex of first) this.addVertex(vertex)
    for (const link of chain) {
      for (const vertex of link.to) this.addVertex(vertex)
      this.addLink(link)
    }
  }

  private vertexList(): Vertex[] {
    const list = [this.vertex()]
    while (this.match(/[ \t]*&\s*/y)) list.push(this.vertex())
    return list
  }

  private vertex(): Vertex {
    const start = this.at
    const id = this.match(ID)?.[0]
    if (!id)
      this.fail(
        start >= this.text.length || this.text[start] === '\n'
          ? 'A node is missing here.'
          : `A node cannot start with ${JSON.stringify(this.text[start])}.`
      )
    const vertex: Vertex = {
      id: id!,
      line: this.lines.at(start).line,
      classes: []
    }
    const open = BRACKETS.find(([mark]) => this.text.startsWith(mark, this.at))
    if (open) {
      const from = this.at
      this.at += open[0].length
      const { label, close } = this.bracketText(open[1], from)
      vertex.label = label
      vertex.shape =
        close === open[1][0]
          ? open[2]
          : open[2] === 'lean-r'
            ? 'trap-b'
            : 'trap-t'
    }
    for (;;) {
      const name = this.match(/:::([\w-]+)/y)
      if (name) vertex.classes.push(name[1]!)
      else if (this.match(/@\{/y)) this.metadata(vertex)
      else return vertex
    }
  }

  /** Text up to the closing mark. Reports an opening mark that stays open. */
  private bracketText(
    closing: readonly string[],
    start: number
  ): { label: string; close: string } {
    const quoted = this.match(/\s*("[^"]*")\s*/y)
    const from = this.at
    let close: string | undefined
    if (quoted) close = closing.find((c) => this.text.startsWith(c, this.at))
    else
      for (; this.at < this.text.length; this.at++) {
        close = closing.find((mark) => this.text.startsWith(mark, this.at))
        if (close || /[[\]{}|"]/.test(this.text[this.at]!)) break
      }
    if (!close) {
      this.at = from
      this.fail(
        `The bracket is not closed. Text with brackets or quotes needs quotes around it.`,
        start
      )
    }
    const label = quoted ? quoted[1]! : this.text.slice(from, this.at)
    this.at += close!.length
    return { label: clean(label), close: close! }
  }

  /** `A@{ shape: cyl, label: "Orders" }`, on one or several lines. */
  private metadata(vertex: Vertex): void {
    const start = this.at - 2
    vertex.hasDetails = true
    const { line } = this.lines.at(start)
    for (;;) {
      this.match(/[\s,]*/y)
      if (this.match(/\}/y)) return
      const entry = this.match(
        /([\w-]+)[ \t]*:[ \t]*("(?:\\.|[^"\\])*"|'[^']*'|[^,}\n]*)[ \t]*(?=[,}\n])/y
      )
      if (!entry) this.fail('These details in braces cannot be read.', start)
      const name = entry![1]!
      const value = unquote(entry![2]!.trim())
      if (name === 'shape') vertex.shape = value
      else if (name === 'label') vertex.label = clean(value)
      else
        this.unsupported(
          `The detail "${name}" of a node or link is not applied.`,
          line
        )
    }
  }

  private addVertex({ id, line, label, shape, classes }: Vertex): void {
    const { node } = this.out.node(id, line)
    if (label !== undefined) node.label = label
    if (shape !== undefined) this.setShape(node, shape, line)
    for (const name of classes) this.addClass(id, name)
  }

  private setShape(node: Node, shape: string, line: number): void {
    const name = Object.hasOwn(ALIASES, shape) ? ALIASES[shape]! : shape
    setValue(node.data, 'shape', name)
    if (Object.hasOwn(SHAPES, name)) {
      node.style.shape = SHAPES[name]!
      return
    }
    const near = NEAR.find(([pattern]) => pattern.test(name))?.[1] ?? 'square'
    node.style.shape = near
    this.out.issues.info(
      'DIAGRAM_CHANGED',
      `The shape "${name}" is drawn as ${near}.`,
      line
    )
  }

  private addLink(link: Link): void {
    const { line } = this.lines.at(link.at)
    const isHidden = link.line[0] === '~'
    if (isHidden)
      this.unsupported(
        'Invisible links only move nodes in Mermaid and are left out.',
        line
      )
    let { id } = link
    for (const source of link.from)
      for (const target of link.to) {
        const edge = isHidden
          ? null
          : this.out.edge(source.id, target.id, line, id)
        this.drawn.push(edge)
        if (id) this.edgeIds.set(id, edge)
        id = undefined
        if (edge) this.styleLink(edge, link, line)
      }
  }

  private styleLink(edge: Edge, link: Link, line: number): void {
    const end = link.line.at(-1)!
    if (link.label) edge.label = link.label
    edge.directed = end === '>' || end === 'x' || end === 'o'
    if (link.line.startsWith('=')) edge.style.strokeWidth = 3
    else if (link.line.includes('.')) edge.style.strokeDash = [3, 4]
    if (end !== '>' && edge.directed) edge.style.endMarker = marker(end)
    // `<--` without a second arrow is a plain line in Mermaid.
    if (link.start && edge.directed) {
      edge.style.startMarker = marker(link.start)
      edge.style.endMarker = marker(end)
    }
    if (end === 'x' || (edge.directed && link.start === 'x'))
      this.out.issues.info(
        'DIAGRAM_CHANGED',
        'A cross at the end of a link is drawn as a bar.',
        line
      )
  }

  private click(target: string, value: string, line: number): void {
    const match = /^(?:href\s+)?"([^"]*)"(?:\s+"([^"]*)")?/.exec(value)
    const { node, isNew } = this.out.node(target, line)
    if (isNew) node.label = target
    if (!match) {
      this.unsupported('Functions behind "click" are not called.', line)
      const tooltip = /"([^"]*)"\s*$/.exec(value)?.[1]
      if (tooltip) setValue(node.data, 'tooltip', clean(tooltip))
      return
    }
    const link = safeLink(match[1]!)
    if (link) setValue(node.data, 'link', link)
    else
      this.unsupported(
        'Only web and mail addresses are taken over from "click".',
        line
      )
    if (match[2]) setValue(node.data, 'tooltip', clean(match[2]))
  }

  private addClass(id: string, name: string): void {
    const names = this.nodeClasses.get(id) ?? []
    if (!names.includes(name)) names.push(name)
    this.nodeClasses.set(id, names)
  }

  private applyStyles(): void {
    const base = this.classes.get('default')
    for (const node of this.out.nodes.values()) {
      const names = this.nodeClasses.get(node.id) ?? []
      if (names.length) setValue(node.data, 'class', names.join(' '))
      for (const style of [
        base,
        ...names.map((name) => this.classes.get(name)),
        this.nodeStyles.get(node.id)
      ])
        if (style) this.applyStyle(node, style)
    }
    for (const { target, style } of this.edgeStyles) {
      if (target !== 'default' && target >= this.drawn.length)
        this.unsupported(`There is no link with the number ${target}.`)
      for (const edge of target === 'default'
        ? this.drawn
        : [this.drawn[target]])
        if (edge) this.applyStyle(edge, style)
    }
    for (const [id, names] of this.nodeClasses) {
      const edge = this.edgeIds.get(id)
      if (!edge) continue
      setValue(edge.data, 'class', names.join(' '))
      for (const name of names)
        this.applyStyle(edge, this.classes.get(name) ?? [])
    }
    for (const id of [...this.nodeStyles.keys(), ...this.nodeClasses.keys()])
      if (this.out.hasGroup(id) && !this.out.nodes.has(id))
        this.unsupported('Colors of subgraphs are not applied.')
  }

  private applyStyle(item: Node | Edge, style: Style): void {
    for (const [name, value] of style) {
      const number = /^\d*\.?\d+(?:px)?$/.test(value)
        ? parseFloat(value)
        : undefined
      const color = cssColor(value)
      if (name === 'stroke' && color) item.style.stroke = color
      else if (name === 'fill' && color && !('source' in item))
        item.style.fill = color
      else if (name === 'stroke-width' && number !== undefined)
        item.style.strokeWidth = number
      else if (name === 'opacity' && number !== undefined && number <= 1)
        item.style.opacity = number
      else if (
        name === 'stroke-dasharray' &&
        'source' in item &&
        /^\d+(?:[\s,]+\d+)*$/.test(value) &&
        /[1-9]/.test(value)
      )
        item.style.strokeDash = value.split(/[\s,]+/).map(Number)
      // Mermaid itself needs `fill:none` on links.
      else if (!(name === 'fill' && 'source' in item))
        this.unsupported(`The style "${name}:${value}" is not applied.`)
    }
  }

  private unsupported(message: string, line?: number): void {
    this.out.issues.info('DIAGRAM_UNSUPPORTED', message, line)
  }

  private match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.text)
    if (match) this.at = pattern.lastIndex
    return match
  }

  /** The rest of a statement. Free text can contain a semicolon. */
  private rest(isText = false): string {
    const rest = this.match(isText ? /[^\n]*/y : /(?:"[^"\n]*"|[^;\n])*/y)![0]
    return rest.trim()
  }

  private end(): void {
    if (this.match(STATEMENT_END)) return
    this.match(/\s*/y)
    this.fail(
      `Unexpected ${JSON.stringify(/^\S{1,20}/.exec(this.text.slice(this.at, this.at + 20))?.[0] ?? '')}.`
    )
  }

  private fail(message: string, at = this.at): never {
    throw new DiagramError('DIAGRAM_SYNTAX', message, this.lines.at(at))
  }
}

function marker(sign: string): { shape: string; size: number } {
  return sign === 'o'
    ? { shape: 'circle', size: 7 }
    : sign === 'x'
      ? { shape: 'bar', size: 9 }
      : { shape: 'triangle', size: 9 }
}

/** `fill:#f9f,stroke:#333`. Commas inside brackets belong to the value. */
function readStyle(text: string): Style {
  const parts = ['']
  let depth = 0
  for (const [sign] of text.matchAll(/\\,|[^]/g)) {
    if (sign === '(') depth++
    else if (sign === ')') depth--
    if (sign === ',' && depth <= 0) parts.push('')
    else parts[parts.length - 1] += sign === '\\,' ? ',' : sign
  }
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, ...value] = part.split(':')
      return [name!.trim(), value.join(':').trim()] as const
    })
}

function unquote(text: string): string {
  if (text.length > 1 && text.startsWith('"') && text.endsWith('"'))
    return text
      .slice(1, -1)
      .replace(/\\(.)/g, (_, sign: string) => (sign === 'n' ? '\n' : sign))
  if (text.length > 1 && text.startsWith("'") && text.endsWith("'"))
    return text.slice(1, -1)
  return text
}

/** Plain words of a label: no quotes, markup, icons or codes for characters. */
function clean(text: string): string {
  let label = text.trim().replace(/^"([^]*)"$/, '$1')
  const markdown = /^\s*`([^]*)`\s*$/.exec(label)
  if (markdown)
    label = markdown[1]!
      .replace(/(\*\*|__)(?=\S)([^]*?\S)\1/g, '$2')
      .replace(/(?<![\w*])([*_])(?=\S)([^*_]*?\S)\1(?![\w*])/g, '$2')
  return decodeEntities(
    stripTags(label.replace(/\\n/g, '\n'))
      .replace(/(^|\s)fa[bsrldk]?:fa-[\w-]+[ \t]*/g, '$1')
      .replace(/(?<!&)#(\d+);/g, '&#$1;')
      .replace(/(?<!&)#(\w+);/g, '&$1;')
  ).trim()
}
