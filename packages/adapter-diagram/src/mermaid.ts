import type { GraphAttributes } from '@graphspotlight/core'
import { Builder, setValue, type Edge, type Node } from './builder.js'
import { cssColor } from './colors.js'
import { DiagramError, failure, Lines, MAX_DEPTH, prepare } from './issues.js'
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
const ID_PART =
  /[^\s[\](){}<>|;@"\-=:~]+|-(?=[^>\-.\s])|=(?!=)|:(?!::)|~(?!~~)/y
// A length limit, because every link looks for a name in front of it.
const EDGE_ID = '(?:([^\\s"@;]{1,200})@)?'
const LINK = new RegExp(
  `\\s*${EDGE_ID}([xo<]?)(--+[-xo>]|==+[=xo>]|-?\\.+-[xo>]?|~~~+)\\s*`,
  'y'
)
/** The start of `-- text -->`, `== text ==>` and `-. text .->`. */
const TEXT_LINK = new RegExp(`\\s*${EDGE_ID}([xo<]?)(--|==|-\\.)\\s*`, 'y')
const TEXT_LINK_ENDS: Readonly<Record<string, { mark: string; end: RegExp }>> =
  {
    '--': { mark: '--', end: /(--+[-xo>])\s*/y },
    '==': { mark: '==', end: /(==+[=xo>])\s*/y },
    '-.': { mark: '.-', end: /(\.+-[xo>]?)\s*/y }
  }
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
/** A list of styles, read once for all the items that use it. */
interface Style {
  readonly node: Readonly<GraphAttributes>
  readonly edge: Readonly<GraphAttributes>
  /** Styles that nodes or edges cannot show. */
  readonly nodeNotes: readonly string[]
  readonly edgeNotes: readonly string[]
}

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
  private readonly nodeClasses = new Map<string, Set<string>>()
  private readonly nodeStyles = new Map<string, Style[]>()
  private readonly edgeStyles: { target: number | 'default'; style: Style }[] =
    []
  /** Every link in order, because `linkStyle` counts invisible ones too. */
  private readonly drawn: (Edge | null)[] = []
  private readonly edgeIds = new Map<string, Edge | null>()
  private readonly marks = new Map<string, { from: number; at: number }>()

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
      this.matchAll(/[\s;]+|%%[^\n]*/y)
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
    this.out.connectGroups()
    this.applyStyles()
    return this.out.finish()
  }

  /** Blanks settings and comments but keeps every line where it is. */
  private withoutSettings(text: string): string {
    const blank = (part: string) => part.replace(/[^\n]/g, ' ')
    const body = text.replace(
      /^\s*---[ \t]*\n(?:([^]*?)\n)?[ \t]*---[ \t]*(?=\n|$)/,
      (whole, settings: string = '') => {
        const title = /^title:[ \t]*(.+)$/m.exec(settings)?.[1]
        if (title) this.out.title = unquote(title.trim())
        if (/^(?!title:|\s|#)\S/m.test(settings)) this.settingsNotice(1)
        return blank(whole)
      }
    )
    const parts: string[] = []
    let from = 0
    let line = 1
    for (;;) {
      const start = body.indexOf('%%{', from)
      const end = start < 0 ? -1 : body.indexOf('}%%', start + 3)
      if (end < 0) break
      const before = body.slice(from, start)
      const settings = body.slice(start, end + 3)
      line += countLines(before)
      this.settingsNotice(line)
      line += countLines(settings)
      parts.push(before, blank(settings))
      from = end + 3
    }
    parts.push(body.slice(from))
    return parts.join('').replace(/^[ \t]*%%.*$/gm, blank)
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
        if (this.match(/\s*\{/y) && this.next('}') < this.text.length)
          this.at = this.next('}') + 1
        else {
          this.at = start
          this.rest(true)
        }
        return
      case 'accTitle': {
        const title = this.rest(true).replace(/^\s*:\s*/, '')
        this.out.title ??= title
        return
      }
    }
    const rest = this.rest()
    const line = this.lines.at(start).line
    const [, target = '', value = ''] = /^(\S+)\s*([^]*)$/.exec(rest) ?? []
    if (word === 'direction') {
      if (!Object.hasOwn(DIRECTIONS, rest))
        this.fail(`Unknown direction ${JSON.stringify(rest)}.`, start)
      const direction = DIRECTIONS[rest]!
      const subgraph = this.subgraphs.at(-1)
      if (subgraph) this.out.groupDirections.set(subgraph.id, direction)
      else this.out.direction = direction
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
    const style = readStyle(value.replace(/^interpolate\s+\S+\s*/, ''))
    if (word === 'classDef')
      for (const name of names) this.classes.set(name, style)
    else if (word === 'style')
      for (const id of names) {
        const styles = this.nodeStyles.get(id)
        if (styles) styles.push(style)
        else this.nodeStyles.set(id, [style])
      }
    else
      for (const name of names) {
        if (name !== 'default' && !/^\d+$/.test(name))
          this.fail(`"linkStyle" needs the number of a link.`, start)
        this.edgeStyles.push({
          target: name === 'default' ? name : Number(name),
          style
        })
      }
  }

  private openSubgraph(): void {
    if (this.subgraphs.length >= MAX_DEPTH)
      throw new DiagramError(
        'DIAGRAM_LIMIT',
        `Subgraphs are nested more than ${MAX_DEPTH} levels deep.`,
        this.lines.at(this.at)
      )
    const { line } = this.lines.at(this.at)
    this.match(/[ \t]*/y)
    let id: string
    let label: string | undefined
    const quoted = this.match(/"([^"]*)"[ \t]*/y)
    if (quoted) id = label = clean(quoted[1]!)
    else {
      id = this.matchAll(/[^\s[;]+|[ \t]+(?![ \t[;\n])/y)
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
      const match = this.match(LINK)
      const link = match
        ? {
            id: match[1],
            start: match[2]!,
            line: match[3]!,
            label: this.pipeText()
          }
        : this.textLink()
      if (!link) break
      const start = at + /^\s*/.exec(this.text.slice(at, this.at))![0].length
      const to = this.vertexList()
      chain.push({ ...link, from, to, at: start })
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

  /** `|text|` behind a link. */
  private pipeText(): string {
    const start = this.at
    if (!this.match(/\|\s*/y)) return ''
    const quoted = this.match(/("[^"]*")\s*\|\s*/y)
    if (quoted) return clean(quoted[1]!)
    const from = this.at
    const end = this.next('|')
    if (end >= this.text.length) {
      this.at = start
      return ''
    }
    this.at = end + 1
    this.match(/\s*/y)
    return clean(this.text.slice(from, end))
  }

  /** `-- text -->` and its thick and dotted forms. */
  private textLink(): Pick<Link, 'id' | 'start' | 'line' | 'label'> | null {
    const start = this.at
    const open = this.match(TEXT_LINK)
    if (!open) return null
    const { mark, end } = TEXT_LINK_ENDS[open[3]!]!
    const link = (label: string, close: RegExpExecArray) => ({
      id: open[1],
      start: open[2]!,
      line: close[1]!,
      label: clean(label)
    })
    const from = this.at
    const quoted = this.match(/("[^"]*")\s*/y)
    const afterQuote = quoted && this.match(end)
    if (afterQuote) return link(quoted[1]!, afterQuote)
    this.at = from
    // Text without quotes ends at the first closing mark of its line.
    let at = this.next(mark)
    if (at < this.next('\n')) {
      while (at > from && this.text[at - 1] === mark[0]) at--
      const hasText = at > from || /[ \t]/.test(this.text[at - 1]!)
      this.at = at
      const close = hasText && this.match(end)
      if (close) return link(this.text.slice(from, at), close)
    }
    this.at = start
    return null
  }

  private vertexList(): Vertex[] {
    const list = [this.vertex()]
    while (this.match(/[ \t]*&\s*/y)) list.push(this.vertex())
    return list
  }

  private vertex(): Vertex {
    const start = this.at
    const id = this.matchAll(ID_PART)
    if (!id)
      this.fail(
        start >= this.text.length || this.text[start] === '\n'
          ? 'A node is missing here.'
          : `A node cannot start with ${JSON.stringify(this.text[start])}.`
      )
    const vertex: Vertex = {
      id,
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
    if (!quoted)
      this.at = Math.min(
        ...[...closing, '[', ']', '{', '}', '|', '"'].map((mark) =>
          this.next(mark)
        )
      )
    const close = closing.find((mark) => this.text.startsWith(mark, this.at))
    if (!close) {
      this.at = from
      return this.fail(
        `The bracket is not closed. Text with brackets or quotes needs quotes around it.`,
        start
      )
    }
    const label = quoted ? quoted[1]! : this.text.slice(from, this.at)
    this.at += close.length
    return { label: clean(label), close }
  }

  /** `A@{ shape: cyl, label: "Orders" }`, on one or several lines. */
  private metadata(vertex: Vertex): void {
    const start = this.at - 2
    vertex.hasDetails = true
    const { line } = this.lines.at(start)
    for (;;) {
      this.match(/[\s,]*/y)
      if (this.match(/\}/y)) return
      const key = this.match(/([\w-]+)[ \t]*:[ \t]*/y)
      const entry =
        key &&
        (this.match(/("(?:\\.|[^"\\])*"|'[^']*')[ \t]*(?=[,}\n])/y) ??
          this.match(/([^,}\n]*)(?=[,}\n])/y))
      if (!entry)
        return this.fail('These details in braces cannot be read.', start)
      const name = key[1]!
      const value = unquote(entry[1]!.trim())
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
    // Hidden links do not count as edges, but `linkStyle` counts them.
    if (isHidden) this.out.spend(link.from.length * link.to.length)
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
    const names = this.nodeClasses.get(id)
    if (names) names.add(name)
    else this.nodeClasses.set(id, new Set([name]))
  }

  private applyStyles(): void {
    const uses = new Map<Style, number>()
    const use = (style: Style | undefined, times = 1) => {
      if (style) uses.set(style, (uses.get(style) ?? 0) + times)
      return style
    }
    const report = (notes: 'nodeNotes' | 'edgeNotes') => {
      for (const [style, times] of uses)
        for (const note of style[notes])
          this.unsupported(note, undefined, times)
      uses.clear()
    }

    const base = this.classes.get('default')
    for (const node of this.out.nodes.values()) {
      const names = [...(this.nodeClasses.get(node.id) ?? [])]
      if (names.length) setValue(node.data, 'class', names.join(' '))
      Object.assign(node.style, use(base)?.node)
      for (const name of names)
        Object.assign(node.style, use(this.classes.get(name))?.node)
      for (const style of this.nodeStyles.get(node.id) ?? [])
        Object.assign(node.style, use(style)?.node)
    }
    report('nodeNotes')

    const visible = this.drawn.filter((edge) => edge !== null)
    for (const { target, style } of this.edgeStyles)
      if (target === 'default') use(style, visible.length)
      else if (target >= this.drawn.length)
        this.unsupported(`There is no link with the number ${target}.`)
      else if (this.drawn[target]) use(style)
    this.styleEdges(visible)
    for (const [id, names] of this.nodeClasses) {
      const edge = this.edgeIds.get(id)
      if (!edge) continue
      setValue(edge.data, 'class', [...names].join(' '))
      for (const name of names)
        Object.assign(edge.style, use(this.classes.get(name))?.edge)
    }
    report('edgeNotes')
    for (const id of [...this.nodeStyles.keys(), ...this.nodeClasses.keys()])
      if (this.out.hasGroup(id) && !this.out.nodes.has(id))
        this.unsupported('Colors of subgraphs are not applied.')
  }

  /**
   * Applies `linkStyle`. The last statement wins, so this goes backwards and
   * visits all the edges at most once for each property.
   */
  private styleEdges(visible: readonly Edge[]): void {
    const done = new Map<Edge, Set<string>>()
    const doneForAll = new Set<string>()
    for (const { target, style } of [...this.edgeStyles].reverse())
      for (const [name, value] of Object.entries(style.edge)) {
        if (doneForAll.has(name)) continue
        if (target === 'default') {
          for (const edge of visible)
            if (!done.get(edge)?.has(name)) edge.style[name] = value
          doneForAll.add(name)
          continue
        }
        const edge = this.drawn[target]
        if (!edge) continue
        const names = done.get(edge) ?? new Set()
        done.set(edge, names)
        if (!names.has(name)) edge.style[name] = value
        names.add(name)
      }
  }

  private unsupported(message: string, line?: number, times?: number): void {
    this.out.issues.info('DIAGRAM_UNSUPPORTED', message, line, times)
  }

  /**
   * The next place of a mark, or the length of the text. Remembers it, so that
   * many openings without an end do not search the same text again and again.
   */
  private next(mark: string): number {
    const known = this.marks.get(mark)
    if (known && known.from <= this.at && this.at <= known.at) return known.at
    const found = this.text.indexOf(mark, this.at)
    const at = found < 0 ? this.text.length : found
    this.marks.set(mark, { from: this.at, at })
    return at
  }

  private match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.text)
    if (match) this.at = pattern.lastIndex
    return match
  }

  /**
   * All the text that a pattern matches one after the other. A repetition in
   * the pattern itself would run out of stack on very long texts.
   */
  private matchAll(part: RegExp): string {
    const start = this.at
    while (this.match(part));
    return this.text.slice(start, this.at)
  }

  /** The rest of a statement. Free text can contain a semicolon. */
  private rest(isText = false): string {
    const rest = this.matchAll(isText ? /[^\n]+/y : /"[^"\n]*"|[^;\n"]+|"/y)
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
  const node: GraphAttributes = {}
  const edge: GraphAttributes = {}
  const nodeNotes: string[] = []
  const edgeNotes: string[] = []
  for (const part of parts) {
    if (!part.trim()) continue
    const [first, ...rest] = part.split(':')
    const name = first!.trim()
    const value = rest.join(':').trim()
    const number = /^(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/.test(value)
      ? parseFloat(value)
      : undefined
    const color = cssColor(value)
    const note = `The style "${name}:${value}" is not applied.`
    if (name === 'stroke' && color) node.stroke = edge.stroke = color
    else if (name === 'stroke-width' && number !== undefined)
      node.strokeWidth = edge.strokeWidth = number
    else if (name === 'opacity' && number !== undefined && number <= 1)
      node.opacity = edge.opacity = number
    else if (name === 'fill') {
      // Mermaid itself needs `fill:none` on links, so edges give no notice.
      if (color) node.fill = color
      else nodeNotes.push(note)
    } else {
      nodeNotes.push(note)
      const dashes = value.split(/[\s,]+/)
      if (
        name === 'stroke-dasharray' &&
        dashes.every((dash) => /^\d+$/.test(dash)) &&
        /[1-9]/.test(value)
      )
        edge.strokeDash = dashes.map(Number)
      else edgeNotes.push(note)
    }
  }
  return { node, edge, nodeNotes, edgeNotes }
}

function countLines(text: string): number {
  let count = 0
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1))
    count++
  return count
}

/** Takes the marks off `**bold**` text. */
function withoutPairs(text: string, mark: string): string {
  const parts = text.split(mark)
  const out = [parts[0]!]
  for (let at = 1; at < parts.length; at++) {
    const part = parts[at]!
    if (at + 1 < parts.length && part && !/^\s|\s$/.test(part))
      out.push(part, parts[++at]!)
    else out.push(mark, part)
  }
  return out.join('')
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
    label = withoutPairs(withoutPairs(markdown[1]!, '**'), '__').replace(
      /(?<![\w*])([*_])(?=\S)([^*_]*?\S)\1(?![\w*])/g,
      '$2'
    )
  return decodeEntities(
    stripTags(label.replace(/\\n/g, '\n'))
      .replace(/(^|\s)fa[bsrldk]?:fa-[\w-]+[ \t]*/g, '$1')
      .replace(/(?<!&)#(\d+);/g, '&#$1;')
      .replace(/(?<!&)#(\w+);/g, '&$1;')
  ).trim()
}
