import {
  LIMITS,
  type DataEdge,
  type DataNode,
  type Fields,
  type Format,
  type Issue,
  type Parsed
} from './types'

export const MAX_ISSUES = 20

/** Collects nodes and edges from one input and creates the nodes edges need. */
export class Collector {
  readonly issues: Issue[] = []
  private readonly nodes = new Map<string, DataNode>()
  private readonly edges: DataEdge[] = []
  private readonly edgeIds = new Set<string>()
  private readonly nodeLines = new Map<string, number[]>()
  private readonly edgeLines = new Map<string, number>()
  private full = false

  constructor(private readonly format: Format) {}

  note(message: string, line?: number, level: Issue['level'] = 'note'): void {
    if (this.issues.length < MAX_ISSUES)
      this.issues.push({ level, message, ...(line ? { line } : {}) })
  }

  has(id: string): boolean {
    return this.nodes.has(id)
  }

  /** Adds a node or completes a known one. Returns false when it is refused. */
  node(id: string, line?: number, label?: string, data?: Fields): boolean {
    let node = this.nodes.get(id)
    if (!node) {
      if (this.nodes.size >= LIMITS.nodes) {
        this.stop()
        return false
      }
      node = { id, label: id, data: {} }
      this.nodes.set(id, node)
    }
    if (label) node.label = label
    if (data) Object.assign(node.data, data)
    if (line) {
      const lines = this.nodeLines.get(id) ?? []
      if (lines.at(-1) !== line) lines.push(line)
      this.nodeLines.set(id, lines)
    }
    return true
  }

  edge(
    source: string,
    target: string,
    options: {
      directed?: boolean
      label?: string
      data?: Fields
      line?: number
    } = {}
  ): void {
    const { line } = options
    if (this.edges.length >= LIMITS.edges) return this.stop()
    if (!this.node(source, line) || !this.node(target, line)) return
    // Stable and readable, also when the same two nodes are connected twice.
    const base = `${source}-${target}`
    let id = base
    for (let count = 2; this.edgeIds.has(id); count++) id = `${base}-${count}`
    this.edgeIds.add(id)
    this.edges.push({
      id,
      source,
      target,
      directed: options.directed ?? true,
      ...(options.label ? { label: options.label } : {}),
      data: options.data ?? {}
    })
    if (line) this.edgeLines.set(id, line)
  }

  finish(
    extra: Pick<Parsed, 'direction' | 'groupDirections' | 'columns'> = {}
  ): Parsed {
    const nodes = [...this.nodes.values()]
    if (
      nodes.length === 0 &&
      !this.issues.some(({ level }) => level === 'error')
    )
      this.note('No nodes found in this text.', undefined, 'error')
    return {
      format: this.format,
      nodes,
      edges: this.edges,
      issues: this.issues,
      nodeLines: this.nodeLines,
      edgeLines: this.edgeLines,
      ...extra
    }
  }

  private stop(): void {
    if (this.full) return
    this.full = true
    // Keep this one even when the list of issues is already full.
    this.issues.unshift({
      level: 'note',
      message: LIMIT_MESSAGE
    })
  }
}

const LIMIT_MESSAGE = `Only the first ${LIMITS.nodes.toLocaleString('en')} nodes and ${LIMITS.edges.toLocaleString('en')} edges are drawn here. The library itself has no such limit.`

/** Keeps the first nodes and edges of a graph that is too large to edit. */
export function withinLimits(parsed: Parsed): Parsed {
  if (
    parsed.nodes.length <= LIMITS.nodes &&
    parsed.edges.length <= LIMITS.edges
  )
    return parsed
  const nodes = parsed.nodes.slice(0, LIMITS.nodes)
  const ids = new Set(nodes.map(({ id }) => id))
  return {
    ...parsed,
    nodes,
    edges: parsed.edges
      .filter(({ source, target }) => ids.has(source) && ids.has(target))
      .slice(0, LIMITS.edges),
    issues: [{ level: 'note', message: LIMIT_MESSAGE }, ...parsed.issues]
  }
}

/** Reads numbers in text values, also below a key like `__proto__`. */
export function toFields(
  values: Readonly<Record<string, string | number | boolean>>
): Fields {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      typeof value === 'string' ? toValue(value) : value
    ])
  )
}

/** Turns "12" into 12 but keeps "007" and "1e999" as text. */
export function toValue(text: string): string | number | boolean {
  const trimmed = text.trim()
  if (/^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  return trimmed
}
