import { Builder, setValue, type Edge, type Node } from './builder.js'
import { dotColor } from './colors.js'
import { DiagramError, failure, Lines, MAX_DEPTH, prepare } from './issues.js'
import { decodeEntities, safeLink, stripTags, tidy } from './text.js'
import type { DiagramOptions, DiagramResult } from './types.js'

const SHAPES: Readonly<Record<string, string>> = {
  box: 'square',
  rect: 'square',
  rectangle: 'square',
  square: 'square',
  ellipse: 'ellipse',
  oval: 'ellipse',
  circle: 'circle',
  point: 'circle',
  diamond: 'diamond',
  triangle: 'triangle',
  pentagon: 'pentagon',
  hexagon: 'hexagon',
  octagon: 'octagon'
}
const NEAR: Readonly<Record<string, string>> = {
  record: 'square',
  Mrecord: 'rounded-rect',
  cylinder: 'pill',
  doublecircle: 'circle',
  Mcircle: 'circle',
  Mdiamond: 'diamond',
  egg: 'ellipse',
  house: 'pentagon',
  doubleoctagon: 'octagon',
  tripleoctagon: 'octagon'
}
const TEXT_SHAPES = ['plaintext', 'plain', 'none', 'underline']

// Drawing instructions for nodes and edges. Other names are the author's data.
const DRAWING = new Set(
  (
    'area arrowsize color colorscheme constraint decorate distortion ' +
    'fillcolor fixedsize fontcolor fontname fontsize gradientangle headclip ' +
    'height image imagepos imagescale labelangle labeldistance labelfloat ' +
    'labelfontcolor labelfontname labelfontsize labelloc layer len lhead ' +
    'ltail margin minlen nojustify ordering orientation penwidth peripheries ' +
    'pin pos regular root samehead sametail samplepoints showboxes sides ' +
    'skew sortv style tailclip target width z'
  ).split(' ')
)
// Results that Graphviz writes for itself. Leaving them out loses nothing.
const COMPUTED =
  /^(?:_\w*(?:draw|background)_?|bb|(?:head_|tail_|x)?lp|lheight|lwidth|rects|vertices|xdotversion)$/

/** Copying one entry of a list takes about as long as this many characters. */
const ENTRY = 10

type Attributes = Map<string, Value>
interface Value {
  readonly text: string
  readonly isHtml: boolean
}
interface Token {
  /** `id` for names, values and quoted text, otherwise the sign itself. */
  readonly type: 'id' | 'end' | string
  readonly text: string
  readonly at: number
  readonly isHtml?: boolean
  /** Quoted words are never keywords. */
  readonly isQuoted?: boolean
}
interface Scope {
  readonly node: Attributes
  readonly edge: Attributes
  readonly graph: Attributes
}
interface Port {
  readonly name?: string
}
type Ends = readonly { readonly id: string; readonly port: Port }[]

/**
 * Reads a Graphviz file in the DOT language: nodes, edges, clusters, labels,
 * colors, shapes, positions and your own attributes. What a graph cannot hold
 * is named in `issues`.
 */
type Marker = {
  readonly shape: string
  readonly size: number
  readonly hollow?: boolean
  readonly points?: readonly (readonly [number, number])[]
}
const NORMAL: Marker = { shape: 'triangle', size: 9 }
/** The arrowheads of Graphviz. An `o` in front makes them hollow. */
const MARKERS: Readonly<Record<string, Marker | undefined>> = {
  none: { shape: 'none', size: 0 },
  normal: NORMAL,
  empty: { shape: 'triangle', size: 9, hollow: true },
  dot: { shape: 'circle', size: 7 },
  diamond: { shape: 'diamond', size: 9 },
  ediamond: { shape: 'diamond', size: 9, hollow: true },
  tee: { shape: 'bar', size: 9 },
  open: { shape: 'open-arrow', size: 9 },
  halfopen: { shape: 'open-arrow', size: 9 },
  vee: {
    shape: 'custom',
    size: 9,
    points: [
      [0, 0],
      [1, 0.45],
      [0.7, 0],
      [1, -0.45]
    ]
  },
  box: {
    shape: 'custom',
    size: 7,
    points: [
      [0, 0.5],
      [1, 0.5],
      [1, -0.5],
      [0, -0.5]
    ]
  },
  inv: {
    shape: 'custom',
    size: 9,
    points: [
      [0, 0.45],
      [1, 0],
      [0, -0.45]
    ]
  },
  crow: { shape: 'crow-many', size: 12 }
}

export function parseDot(
  text: string,
  options?: DiagramOptions
): DiagramResult {
  try {
    if (options && 'skipInvalidStatements' in options)
      throw new DiagramError(
        'DIAGRAM_OPTIONS',
        'Unknown option "skipInvalidStatements". Only Mermaid text can have it.'
      )
    return new DotReader(text, new Builder(prepare(text, options))).read()
  } catch (error) {
    if (error instanceof DiagramError) return failure([error])
    throw error
  }
}

class DotReader {
  private readonly text: string
  private readonly lines: Lines
  private at = 0
  private token!: Token
  private directed = false
  private strict = false
  private name = ''
  /** Whether edges may end at clusters. */
  private isCompound = false
  private inPoints = false
  private readonly mergedEdges = new Map<string, Edge>()
  private readonly attributes = new Map<Node | Edge, Attributes>()
  private readonly itemLines = new Map<Node | Edge, number>()
  private readonly subgraphs = new Map<string, ReadonlySet<string>>()

  constructor(
    text: string,
    private readonly out: Builder
  ) {
    this.text = text.replace(/^\uFEFF/, ' ').replace(/\r\n?/g, '\n')
    this.lines = new Lines(this.text)
    this.next()
  }

  read(): DiagramResult {
    if (this.keyword('strict')) {
      this.strict = true
      this.next()
    }
    this.directed = this.keyword('digraph')
    if (!this.directed && !this.keyword('graph'))
      this.fail('A DOT file starts with "graph" or "digraph".')
    this.next()
    if (this.is('id')) this.name = this.take().text
    const scope: Scope = { node: new Map(), edge: new Map(), graph: new Map() }
    const start = this.token
    this.expect('{')
    this.statements(scope, start, 1)
    while (this.is(';')) this.next()
    if (!this.is('end')) {
      if (!/^(?:strict|graph|digraph)$/i.test(this.token.text))
        this.fail(`Unexpected ${this.shown()} after the graph.`)
      this.unsupported(
        'Only the first graph of the file is read.',
        this.lineOf(this.token)
      )
    }
    this.graphAttributes(scope.graph)
    for (const node of this.out.nodes.values())
      this.applyNode(node, this.attributes.get(node)!)
    const hidden = new Set<Edge>()
    for (const edge of this.out.edges)
      if (!this.applyEdge(edge, this.attributes.get(edge)!)) {
        hidden.add(edge)
        this.unsupported(
          'Invisible edges only move nodes in Graphviz and are left out.',
          this.itemLines.get(edge)
        )
      }
    this.out.removeEdges(hidden)
    return this.out.finish()
  }

  private statements(scope: Scope, open: Token, depth: number): void {
    while (!this.is('}')) {
      if (this.is('end')) this.fail('This bracket is not closed.', open)
      if (this.is(';') || this.is(',')) this.next()
      else this.statement(scope, depth)
    }
    this.next()
  }

  private statement(scope: Scope, depth: number): void {
    for (const kind of ['graph', 'node', 'edge'] as const)
      if (this.keyword(kind)) {
        this.next()
        if (!this.is('['))
          this.fail(`"${kind}" needs attributes in square brackets.`)
        this.attributeLists(scope[kind])
        return
      }
    const start = this.token
    let ends: Ends
    let isNode = false
    if (this.is('{') || this.keyword('subgraph'))
      ends = this.subgraph(scope, depth + 1)
    else {
      const name = this.id()
      if (this.is('=')) {
        this.next()
        const value = this.id()
        scope.graph.set(name.text, toValue(value))
        return
      }
      ends = this.nodeList(name, scope)
      isNode = true
    }
    const chain: { from: Ends; to: Ends; at: Token }[] = []
    while (this.is('->') || this.is('--')) {
      const at = this.take()
      if ((at.type === '->') !== this.directed)
        this.fail(
          this.directed
            ? 'A digraph connects nodes with "->".'
            : 'A graph connects nodes with "--". Use "digraph" for arrows.',
          at
        )
      const to =
        this.is('{') || this.keyword('subgraph')
          ? this.subgraph(scope, depth + 1)
          : this.nodeList(this.id(), scope)
      chain.push({ from: chain.at(-1)?.to ?? ends, to, at })
    }
    const own: Attributes = new Map()
    if (this.is('[')) this.attributeLists(own)
    if (chain.length)
      for (const { from, to, at } of chain)
        this.edges(from, to, own, scope, this.lineOf(at))
    else if (isNode) {
      for (const { id } of ends) {
        const attributes = this.attributes.get(this.out.nodes.get(id)!)!
        for (const [name, value] of own) attributes.set(name, value)
      }
    } else if (own.size)
      this.fail('A subgraph has no attributes in square brackets.', start)
  }

  private subgraph(outer: Scope, depth: number): Ends {
    if (depth > MAX_DEPTH)
      throw new DiagramError(
        'DIAGRAM_LIMIT',
        `Subgraphs are nested more than ${MAX_DEPTH} levels deep.`,
        { line: this.lineOf(this.token) }
      )
    let name: string | undefined
    if (this.keyword('subgraph')) {
      this.next()
      if (this.is('id')) name = this.take().text
    }
    const open = this.token
    if (open.type !== '{') {
      // `subgraph name` stands for a subgraph from further up.
      const known = name === undefined ? undefined : this.subgraphs.get(name)
      if (!known) this.fail('A subgraph needs statements in braces.')
      this.out.spend(ENTRY * known!.size)
      return [...known!].map((id) => ({ id, port: {} }))
    }
    this.next()
    this.out.spend(ENTRY * (outer.node.size + outer.edge.size))
    const scope: Scope = {
      node: new Map(outer.node),
      edge: new Map(outer.edge),
      graph: new Map()
    }
    this.out.open()
    this.statements(scope, open, depth)
    const line = this.lineOf(open)
    const cluster = scope.graph.get('cluster')?.text
    const isCluster =
      name?.startsWith('cluster') ||
      /^(?:true|yes|[1-9]\d*)$/i.test(cluster ?? '')
    const label = scope.graph.get('label')
    const { mentioned } = this.out.close(
      isCluster
        ? {
            id: name ?? `cluster-${++this.unnamed}`,
            label:
              label && (this.words(label, { graph: name ?? '' }) || undefined)
          }
        : undefined
    )
    for (const key of scope.graph.keys())
      if (key !== 'label' && key !== 'cluster')
        this.unsupported(
          `The attribute "${key}" of subgraphs is not applied.`,
          line
        )
    const earlier = name === undefined ? undefined : this.subgraphs.get(name)
    this.out.spend(ENTRY * (earlier?.size ?? 0))
    const nodes = new Set([...(earlier ?? []), ...mentioned])
    if (name !== undefined) this.subgraphs.set(name, nodes)
    return [...nodes].map((id) => ({ id, port: {} }))
  }
  private unnamed = 0

  /** `a, b -> c` starts at both nodes. */
  private nodeList(first: Token, scope: Scope): Ends {
    const ends = [this.nodeEnd(first, scope)]
    while (this.is(',')) {
      this.next()
      ends.push(this.nodeEnd(this.id(), scope))
    }
    return ends
  }

  private nodeEnd(name: Token, scope: Scope): Ends[number] {
    const line = this.lineOf(name)
    if (name.isHtml) this.fail('A node name cannot be HTML.', name)
    const { node, isNew } = this.out.node(name.text, line)
    if (isNew) {
      this.out.spend(ENTRY * scope.node.size)
      this.attributes.set(node, new Map(scope.node))
      this.itemLines.set(node, line)
    }
    if (!this.is(':')) return { id: name.text, port: {} }
    const parts: string[] = []
    while (this.is(':')) {
      this.next()
      parts.push(this.id().text)
    }
    return { id: name.text, port: { name: parts.join(':') } }
  }

  private edges(
    from: Ends,
    to: Ends,
    own: Attributes,
    scope: Scope,
    line: number
  ): void {
    for (const source of from)
      for (const target of to) {
        this.out.spend(
          source.id.length +
            target.id.length +
            ENTRY * (1 + own.size + scope.edge.size)
        )
        const ends = [source.id, target.id]
        if (!this.directed) ends.sort()
        // Edges with the same key are one edge, like all edges of a strict graph.
        const name = own.get('key')?.text
        const isMerged = this.strict || name !== undefined
        const key = JSON.stringify(this.strict ? ends : [...ends, name])
        const known = isMerged ? this.mergedEdges.get(key) : undefined
        const edge = known ?? this.out.edge(source.id, target.id, line)
        const attributes = known
          ? this.attributes.get(known)!
          : new Map(scope.edge)
        if (!known) {
          edge.directed = this.directed
          this.attributes.set(edge, attributes)
          this.itemLines.set(edge, line)
          if (isMerged) this.mergedEdges.set(key, edge)
        }
        for (const [name, { name: port }] of [
          ['tailport', source.port],
          ['headport', target.port]
        ] as const)
          if (port !== undefined)
            attributes.set(name, { text: port, isHtml: false })
        for (const [name, value] of own) attributes.set(name, value)
      }
  }

  private attributeLists(into: Attributes): void {
    while (this.is('[')) {
      const open = this.take()
      while (!this.is(']')) {
        if (this.is('end')) this.fail('This bracket is not closed.', open)
        if (this.is(',') || this.is(';')) {
          this.next()
          continue
        }
        const name = this.id()
        // A name alone means true.
        let value: Value = { text: 'true', isHtml: false }
        if (this.is('=')) {
          this.next()
          value = toValue(this.id())
        }
        into.set(name.text, value)
      }
      this.next()
    }
  }

  private graphAttributes(attributes: Attributes): void {
    const rank = attributes.get('rankdir')?.text
    if (rank === 'TB' || rank === 'BT' || rank === 'LR' || rank === 'RL')
      this.out.direction = rank
    const label = attributes.get('label')
    if (label) this.out.title = this.words(label, { graph: this.name })
    else if (this.name) this.out.title = this.name
    // Files with a bounding box come from Graphviz and count in points.
    this.inPoints = attributes.has('bb')
    this.isCompound = /^(?:true|yes|[1-9]\d*)$/i.test(
      attributes.get('compound')?.text ?? ''
    )
    for (const name of attributes.keys())
      if (
        !['rankdir', 'label', 'compound'].includes(name) &&
        !COMPUTED.test(name)
      )
        this.unsupported(`The attribute "${name}" of the graph is not applied.`)
  }

  /** Defaults apply to many items, so their length counts for each of them. */
  private spendOn(attributes: Attributes): void {
    for (const [name, { text }] of attributes)
      this.out.spend(name.length + text.length)
  }

  private applyNode(node: Node, attributes: Attributes): void {
    this.spendOn(attributes)
    const line = this.itemLines.get(node)!
    const get = (name: string) => attributes.get(name)?.text ?? ''
    const styles = splitStyles(get('style'))
    const done = new Set(['label', 'style', 'shape', 'xlabel', 'color'])
    const shape = get('shape')
    const label = attributes.get('label') ?? attributes.get('xlabel')
    if (label) {
      const context = { graph: this.name, node: node.id }
      const words =
        /record$/.test(shape) && !label.isHtml
          ? this.words({ ...label, text: recordText(label.text) }, context)
          : this.words(label, context)
      node.label = words
    }
    if (attributes.has('label') && attributes.has('xlabel')) {
      const extra = this.words(attributes.get('xlabel')!, { node: node.id })
      if (extra) setValue(node.data, 'xlabel', extra)
    }
    if (shape) this.setShape(node, shape, styles.includes('rounded'), line)
    const stroke = this.color(get('color'), line)
    if (stroke) node.style.stroke = stroke
    if (
      styles.some((name) =>
        ['filled', 'radial', 'wedged', 'striped'].includes(name)
      )
    ) {
      done.add('fillcolor')
      const fill = this.color(get('fillcolor'), line) ?? stroke
      if (fill) node.style.fill = fill
    }
    this.width(node, get('penwidth'), styles, done)
    for (const name of styles)
      if (name === 'invis') {
        node.style.visible = false
        node.label = ''
      } else if (!['filled', 'solid', 'rounded', 'bold'].includes(name))
        this.unsupported(`The style "${name}" of nodes is not applied.`, line)
    const place =
      /^\s*([-+\d.e]+)[\s,]+([-+\d.e]+)(?:[\s,]+[-+\d.e]+)?!?\s*$/i.exec(
        get('pos')
      )
    if (place) {
      const scale = this.inPoints ? 1 : 72
      const x = Number(place[1]) * scale
      // Graphviz counts upward, a graph downward.
      const y = 0 - Number(place[2]) * scale
      if (Number.isFinite(x) && Number.isFinite(y)) {
        node.position = { x, y }
        done.add('pos')
      }
    }
    this.takeRest(node, attributes, done, 'nodes', line)
  }

  private setShape(
    node: Node,
    shape: string,
    isRounded: boolean,
    line: number
  ): void {
    setValue(node.data, 'shape', shape)
    if (Object.hasOwn(SHAPES, shape)) {
      const known = SHAPES[shape]!
      node.style.shape =
        isRounded && known === 'square' ? 'rounded-rect' : known
      return
    }
    if (TEXT_SHAPES.includes(shape)) {
      this.unsupported(
        `Nodes without an outline (shape "${shape}") are drawn like the others.`,
        line
      )
      return
    }
    const near = Object.hasOwn(NEAR, shape) ? NEAR[shape]! : 'square'
    node.style.shape = near
    this.out.issues.info(
      'DIAGRAM_CHANGED',
      `The shape "${shape}" is drawn as ${near}.`,
      line
    )
  }

  /** Returns false for an edge that is not drawn. */
  private applyEdge(edge: Edge, attributes: Attributes): boolean {
    this.spendOn(attributes)
    const line = this.itemLines.get(edge)!
    const get = (name: string) => attributes.get(name)?.text ?? ''
    const styles = splitStyles(get('style'))
    const done = new Set([
      'label',
      'xlabel',
      'style',
      'color',
      'dir',
      'arrowhead',
      'arrowtail'
    ])
    const label = attributes.get('label') ?? attributes.get('xlabel')
    if (label)
      edge.label = this.words(label, { graph: this.name, edge }) || undefined
    const colors = get('color')
    const stroke = this.color(colors, line)
    if (stroke) edge.style.stroke = stroke
    this.width(edge, get('penwidth'), styles, done)
    for (const name of styles)
      if (name === 'dashed') edge.style.strokeDash = [7, 5]
      else if (name === 'dotted') edge.style.strokeDash = [2, 4]
      else if (name === 'invis') return false
      else if (name !== 'solid' && name !== 'bold')
        this.unsupported(`The style "${name}" of edges is not applied.`, line)
    this.arrows(edge, get('dir'), get('arrowhead'), get('arrowtail'), line)
    if (this.isCompound) {
      const [tail, head] = [get('ltail'), get('lhead')]
      const starts = this.endsAt(tail, edge.source, edge.target)
      const ends = this.endsAt(head, edge.target, edge.source)
      if (starts) done.add('ltail')
      if (ends) done.add('lhead')
      if (starts || ends)
        edge.groups = Object.freeze({
          ...(starts && { source: tail }),
          ...(ends && { target: head })
        })
    }
    this.takeRest(edge, attributes, done, 'edges', line)
    return true
  }

  /** Graphviz clips an edge at a cluster that holds only this end of it. */
  private endsAt(cluster: string, node: string, other: string): boolean {
    return (
      cluster !== '' &&
      this.out.isInGroup(cluster, node) &&
      !this.out.isInGroup(cluster, other)
    )
  }

  private arrows(
    edge: Edge,
    dir: string,
    head: string,
    tail: string,
    line: number
  ): void {
    const way = dir || (this.directed ? 'forward' : 'none')
    const end = way === 'forward' || way === 'both' ? head || 'normal' : 'none'
    const start = way === 'back' || way === 'both' ? tail || 'normal' : 'none'
    if (end !== (this.directed ? 'normal' : 'none'))
      edge.style.endMarker = this.marker(end, line)
    if (start !== 'none') edge.style.startMarker = this.marker(start, line)
  }

  private marker(name: string, line: number): Marker {
    // `l` and `r` ask for one half, and several names stand in a row.
    const [, o, main = ''] = /^(o?)[lr]?([a-z]+)$/.exec(name) ?? []
    const known = MARKERS[name] ?? MARKERS[main]
    const style = known ?? NORMAL
    const marker = o && !MARKERS[name] ? { ...style, hollow: true } : style
    const isExact = MARKERS[name] !== undefined || name === `o${main}`
    if (!known || !isExact)
      this.out.issues.info(
        'DIAGRAM_CHANGED',
        `The arrow "${name}" is drawn as ${marker.hollow ? 'hollow ' : ''}${marker.shape}.`,
        line
      )
    return marker
  }

  private width(
    item: Node | Edge,
    text: string,
    styles: readonly string[],
    done: Set<string>
  ): void {
    const width = text.trim() ? Number(text) : NaN
    if (Number.isFinite(width) && width >= 0) {
      item.style.strokeWidth = width
      done.add('penwidth')
    } else if (styles.includes('bold')) item.style.strokeWidth = 2
  }

  private color(text: string, line: number): string | undefined {
    if (!text) return undefined
    // `red:blue` is a gradient or two lines next to each other.
    const [first = '', ...others] = text.split(':')
    if (others.length)
      this.unsupported('Only the first color of a list is used.', line)
    const found = dotColor(first.split(';')[0]!)
    if (!found)
      this.unsupported(`The color ${JSON.stringify(first)} is not known.`, line)
    else if (!found.isExact)
      this.out.issues.info(
        'DIAGRAM_CHANGED',
        `The color "${first}" is drawn as "${found.color}".`,
        line
      )
    return found?.color
  }

  /** Own attributes become data. Drawing instructions are reported. */
  private takeRest(
    item: Node | Edge,
    attributes: Attributes,
    done: ReadonlySet<string>,
    kind: 'nodes' | 'edges',
    line: number
  ): void {
    for (const [name, value] of attributes) {
      if (done.has(name) || COMPUTED.test(name)) continue
      if (/^(?:edge)?(?:URL|href)$/.test(name)) {
        const link = safeLink(value.text)
        if (link) setValue(item.data, 'link', link)
        else if (value.text)
          this.unsupported('Only web and mail addresses are taken over.', line)
      } else if (DRAWING.has(name)) {
        // Graphviz writes empty values for attributes that others have.
        if (value.text)
          this.unsupported(
            `The attribute "${name}" of ${kind} is not applied.`,
            line
          )
      } else if (value.text)
        setValue(
          item.data,
          name,
          value.isHtml ? decodeEntities(stripTags(value.text)) : value.text
        )
    }
  }

  /** The words of a label with its placeholders and line breaks. */
  private words(
    { text, isHtml }: Value,
    context: { graph?: string; node?: string; edge?: Edge }
  ): string {
    if (isHtml) {
      const words = decodeEntities(stripTags(text))
      if (/<(?!br\b)[a-z]/i.test(text))
        this.unsupported('HTML labels are read as plain text.')
      return words
    }
    const { edge } = context
    const names: Record<string, string | undefined> = {
      N: context.node,
      G: context.graph,
      E: edge && `${edge.source}${this.directed ? '->' : '--'}${edge.target}`,
      T: edge?.source,
      H: edge?.target,
      L: ''
    }
    return tidy(
      decodeEntities(
        text.replace(/\\(.)/g, (_, sign: string) => {
          if ('nlr'.includes(sign)) return '\n'
          const word = names[sign] ?? sign
          this.out.spend(word.length)
          return word
        })
      )
    )
  }

  private unsupported(message: string, line?: number): void {
    this.out.issues.info('DIAGRAM_UNSUPPORTED', message, line)
  }

  // --- Reading signs and words ---

  private is(type: string): boolean {
    return this.token.type === type
  }

  private keyword(word: string): boolean {
    const { type, isQuoted, text } = this.token
    return type === 'id' && !isQuoted && text.toLowerCase() === word
  }

  private id(): Token {
    if (!this.is('id')) this.fail(`Expected a name instead of ${this.shown()}.`)
    let token = this.take()
    if (token.isQuoted && !token.isHtml)
      while (this.is('+')) {
        this.next()
        if (!this.token.isQuoted || this.token.isHtml)
          this.fail('Only quoted text can follow "+".')
        token = { ...token, text: token.text + this.take().text }
      }
    return token
  }

  private expect(type: string): void {
    if (!this.is(type))
      this.fail(`Expected "${type}" instead of ${this.shown()}.`)
    this.next()
  }

  private take(): Token {
    const { token } = this
    this.next()
    return token
  }

  private shown(): string {
    return this.is('end')
      ? 'the end of the text'
      : JSON.stringify(this.token.text.slice(0, 30))
  }

  private lineOf({ at }: Token): number {
    return this.lines.at(at).line
  }

  private fail(message: string, { at } = this.token): never {
    throw new DiagramError('DIAGRAM_SYNTAX', message, this.lines.at(at))
  }

  private next(): void {
    const { text } = this
    // Lines that start with # come from a preprocessor.
    const gap = /\s+|\/\/[^\n]*|\/\*[^]*?\*\/|(?<=^|\n)#[^\n]*/y
    let { at } = this
    for (gap.lastIndex = at; gap.test(text);) at = gap.lastIndex
    const set = (type: string, length: number, more: Partial<Token> = {}) => {
      this.at = at + length
      this.token = { type, text: text.slice(at, at + length), at, ...more }
    }
    if (at >= text.length) return set('end', 0)
    const sign = text[at]!
    const pair = text.slice(at, at + 2)
    if (pair === '->' || pair === '--') return set(pair, 2)
    if ('{}[]=;,:+'.includes(sign)) return set(sign, 1)
    if (sign === '"') {
      let end = at + 1
      while (end < text.length && text[end] !== '"')
        end += text[end] === '\\' ? 2 : 1
      if (end >= text.length)
        this.fail('This quote is not closed.', { at } as Token)
      return set('id', end + 1 - at, {
        // Only \" and a backslash at the end of a line have a meaning here.
        text: text
          .slice(at + 1, end)
          .replace(/\\(["\n])|\\\\/g, (whole, char?: string) =>
            char === undefined ? whole : char === '"' ? '"' : ''
          ),
        isQuoted: true
      })
    }
    if (sign === '<') {
      let depth = 0
      for (let end = at; end < text.length; end++) {
        if (text.startsWith('<!--', end)) {
          const close = text.indexOf('-->', end)
          if (close < 0) break
          end = close + 2
        } else if (text[end] === '<') depth++
        else if (text[end] === '>' && --depth === 0)
          return set('id', end + 1 - at, {
            text: text.slice(at + 1, end),
            isHtml: true,
            isQuoted: true
          })
      }
      this.fail('This HTML text is not closed.', { at } as Token)
    }
    const word =
      /-?(?:\.\d+|\d+(?:\.\d*)?)|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y
    word.lastIndex = at
    const match = word.exec(text)
    if (!match)
      this.fail(`Unexpected ${JSON.stringify(sign)}.`, { at } as Token)
    set('id', match![0].length)
  }
}

const toValue = ({ text, isHtml }: Token): Value => ({
  text,
  isHtml: isHtml === true
})

const splitStyles = (text: string): string[] =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

/** `{<in> Orders | open \| late}` holds one line for each field. */
function recordText(text: string): string {
  const parts = text.match(/\\.|<[^<>]*>|[^]/g) ?? []
  return parts
    .map((part) => {
      if (/^\\[{}|<> ]$/.test(part)) return part[1]
      // The name of a port is not part of the text.
      if (part.length > 1 && part.startsWith('<')) return ''
      return /^[{}|]$/.test(part) ? '\\n' : part
    })
    .join('')
}
