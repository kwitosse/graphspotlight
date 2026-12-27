import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  type EdgeGroups,
  type GraphAttributes,
  type Point
} from '@graphspotlight/core'
import { DiagramError, Issues, type Settings } from './issues.js'
import type {
  DiagramDirection,
  DiagramGroup,
  DiagramResult,
  DiagramValues
} from './types.js'

/** Style attribute read by the renderer. Named here to keep Core the only dependency. */
const STYLE_ATTRIBUTE = 'graphora:style'
// A short text can stand for much more: defaults for every node, or lists that
// connect everything with everything. Ordinary files stay far below this.
const MAX_WORK = 50_000_000

export interface Item {
  /** Empty when the text asks for no label. Undefined when it names none. */
  label?: string | undefined
  readonly data: Record<string, string>
  readonly style: GraphAttributes
}
export interface Node extends Item {
  readonly id: string
  position?: Point | undefined
}
export interface Edge extends Item {
  readonly id: string
  source: string
  target: string
  directed: boolean
  /** The groups at whose boxes it ends. */
  groups?: EdgeGroups
}

interface Group {
  readonly id: string
  label: string
  parentId?: string | undefined
  nodeIds: string[]
}

/** An open subgraph. Plain ones hold statements together but draw nothing. */
interface Frame {
  readonly mentioned: Set<string>
  readonly inside: Group[]
}

/** Collects the parts both languages have in common. */
export class Builder {
  readonly nodes = new Map<string, Node>()
  edges: Edge[] = []
  readonly issues: Issues
  title: string | undefined
  direction: DiagramDirection | undefined
  /** By the id of the subgraph. */
  readonly groupDirections = new Map<string, DiagramDirection>()
  private readonly edgeIds = new Set<string>()
  private readonly nodeLines = new Map<string, number[]>()
  private readonly edgeLines = new Map<string, number>()
  private readonly groups = new Map<string, Group>()
  private readonly owners = new Map<string, Group>()
  private readonly repeats = new Map<string, number>()
  private readonly frames: Frame[] = [{ mentioned: new Set(), inside: [] }]

  constructor(private readonly settings: Settings) {
    this.issues = new Issues(settings.maxIssues)
  }

  /** Counts what the text repeats without writing it out. */
  spend(amount: number): void {
    this.work += amount
    if (this.work > MAX_WORK)
      throw new DiagramError(
        'DIAGRAM_LIMIT',
        'The lists and defaults of this diagram stand for too much content.'
      )
  }
  private work = 0

  /** The node with this ID, and whether this mention created it. */
  node(id: string, line: number): { node: Node; isNew: boolean } {
    let node = this.nodes.get(id)
    const isNew = !node
    if (!node) {
      if (this.nodes.size >= this.settings.maxNodes)
        throw new DiagramError(
          'DIAGRAM_LIMIT',
          `The diagram has more than ${this.settings.maxNodes} nodes.`,
          { line }
        )
      node = { id, data: {}, style: {} }
      this.nodes.set(id, node)
    }
    const lines = this.nodeLines.get(id)
    if (!lines) this.nodeLines.set(id, [line])
    else if (lines.at(-1) !== line) lines.push(line)
    this.frames.at(-1)!.mentioned.add(id)
    return { node, isNew }
  }

  edge(source: string, target: string, line: number, wanted?: string): Edge {
    if (this.edges.length >= this.settings.maxEdges)
      throw new DiagramError(
        'DIAGRAM_LIMIT',
        `The diagram has more than ${this.settings.maxEdges} edges.`,
        { line }
      )
    // Readable, and the same after an edit elsewhere in the text.
    const base = wanted ?? `${source}-${target}`
    this.spend(base.length)
    let id = base
    for (
      let count = this.repeats.get(base) ?? 2;
      this.edgeIds.has(id);
      count++
    ) {
      id = `${base}-${count}`
      this.repeats.set(base, count + 1)
    }
    this.edgeIds.add(id)
    this.edgeLines.set(id, line)
    const edge: Edge = {
      id,
      source,
      target,
      directed: true,
      data: {},
      style: {}
    }
    this.edges.push(edge)
    return edge
  }

  open(): Frame {
    const frame = { mentioned: new Set<string>(), inside: [] }
    this.frames.push(frame)
    return frame
  }

  /** Closes the innermost subgraph. Without a group its content moves up. */
  close(group?: { id: string; label: string | undefined }): Frame {
    const frame = this.frames.pop()!
    const outer = this.frames.at(-1)!
    for (const id of frame.mentioned) outer.mentioned.add(id)
    if (!group) {
      for (const child of frame.inside) outer.inside.push(child)
      return frame
    }
    let known = this.groups.get(group.id)
    if (!known) {
      known = { id: group.id, label: group.label ?? group.id, nodeIds: [] }
      this.groups.set(group.id, known)
      outer.inside.push(known)
    } else if (group.label !== undefined) known.label = group.label
    // The subgraph that closes first keeps a node, so the innermost one does.
    for (const id of frame.mentioned)
      if (!this.owners.has(id)) {
        this.owners.set(id, known)
        known.nodeIds.push(id)
      }
    for (const child of frame.inside)
      if (!this.isWithin(known, child.id)) child.parentId = known.id
    return frame
  }

  private isWithin(group: Group, id: string): boolean {
    for (
      let at: Group | undefined = group;
      at;
      at = at.parentId === undefined ? undefined : this.groups.get(at.parentId)
    ) {
      this.spend(1)
      if (at.id === id) return true
    }
    return false
  }

  /** Whether nothing is in the innermost open subgraph so far. */
  get isEmpty(): boolean {
    const { mentioned, inside } = this.frames.at(-1)!
    return mentioned.size === 0 && inside.length === 0
  }

  hasGroup(id: string): boolean {
    return this.groups.has(id)
  }

  /**
   * Edges that name a group end at its box, and a node inside holds that end.
   * The node that the text seemed to mention disappears. It stays, and stands
   * in for the group, when an edge leads from a group to its own content or
   * when nothing else is in the group.
   */
  connectGroups(): void {
    const named = [...this.groups.values()].filter(({ id }) =>
      this.nodes.has(id)
    )
    if (named.length === 0) return
    const chains = new Map<string, ReadonlySet<string>>()
    /** The groups around a node or, for its name, a group and those around. */
    const around = (id: string): ReadonlySet<string> => {
      let chain = chains.get(id)
      if (chain) return chain
      const found = new Set<string>()
      for (
        let at = this.groups.get(id) ?? this.owners.get(id);
        at && !found.has(at.id);
        at =
          at.parentId === undefined ? undefined : this.groups.get(at.parentId)
      )
        found.add(at.id)
      this.spend(found.size)
      chains.set(id, (chain = found))
      return chain
    }
    const names = new Set(named.map(({ id }) => id))
    const members = new Map<string, string[]>()
    for (const { nodeIds } of this.groups.values())
      for (const id of nodeIds)
        if (!names.has(id)) {
          this.spend(around(id).size)
          for (const outer of around(id)) {
            const known = members.get(outer)
            if (known) known.push(id)
            else members.set(outer, [id])
          }
        }
    const standIns = new Set([...names].filter((id) => !members.has(id)))
    const leaves = new Set<string>()
    const enters = new Set<string>()
    for (const { source, target } of this.edges) {
      if (names.has(source) && around(target).has(source)) standIns.add(source)
      if (names.has(target) && around(source).has(target)) standIns.add(target)
      // Which nodes are neither the first nor the last ones of a group.
      if (names.has(source) || names.has(target)) continue
      const outside = around(target)
      this.spend(around(source).size)
      for (const id of around(source))
        if (names.has(id) && outside.has(id)) {
          leaves.add(`${id}\n${source}`)
          enters.add(`${id}\n${target}`)
        }
    }
    /** Edges leave at the end of the flow in a group and enter at its start. */
    const memberOf = (
      id: string,
      inner: ReadonlySet<string>,
      connected: ReadonlySet<string>
    ): string => {
      const nodes = members.get(id)!
      this.spend(nodes.length)
      const free = nodes.filter((node) => !inner.has(`${id}\n${node}`))
      return (
        free.find((node) => connected.has(`${id}\n${node}`)) ??
        free[0] ??
        nodes[0]!
      )
    }
    const isBox = (id: string) => names.has(id) && !standIns.has(id)
    const starts = new Map<string, string>()
    const ends = new Map<string, string>()
    for (const id of names)
      if (isBox(id)) {
        starts.set(id, memberOf(id, leaves, enters))
        ends.set(id, memberOf(id, enters, leaves))
      }
    for (const edge of this.edges) {
      const { source, target } = edge
      const [first, last] = [starts.get(source), ends.get(target)]
      if (first === undefined && last === undefined) continue
      edge.source = first ?? source
      edge.target = last ?? target
      edge.groups = Object.freeze({
        ...(first !== undefined && { source }),
        ...(last !== undefined && { target })
      })
    }
    for (const group of named)
      if (isBox(group.id)) {
        this.nodes.delete(group.id)
        this.nodeLines.delete(group.id)
      } else {
        this.nodes.get(group.id)!.label ??= group.label
        this.issues.info(
          'DIAGRAM_CHANGED',
          'An edge can only end at a group with content, and not come from inside it. A node with the name of the group takes its place inside the group.',
          this.nodeLines.get(group.id)![0]
        )
      }
    for (const group of this.groups.values()) {
      const others = group.nodeIds.filter((id) => !names.has(id))
      group.nodeIds = standIns.has(group.id) ? [group.id, ...others] : others
    }
  }

  /** Whether a group or one inside it holds this node. */
  isInGroup(groupId: string, nodeId: string): boolean {
    const owner = this.owners.get(nodeId)
    return owner !== undefined && this.isWithin(owner, groupId)
  }

  removeEdges(edges: ReadonlySet<Edge>): void {
    if (!edges.size) return
    for (const { id } of edges) this.edgeLines.delete(id)
    this.edges = this.edges.filter((edge) => !edges.has(edge))
  }

  finish(): DiagramResult {
    // An empty subgraph is a node, which has no direction.
    const turned = [...this.groupDirections].filter(([id]) =>
      this.groups.has(id)
    )
    return Object.freeze({
      ok: true,
      document: Object.freeze({
        graph: {
          nodes: [...this.nodes.values()].map(({ id, position, ...item }) => ({
            id,
            ...(item.label === '' ? {} : { label: item.label ?? id }),
            ...parts(item),
            ...(position ? { position } : {})
          })),
          edges: this.edges.map(
            ({ id, source, target, directed, groups, ...item }) => ({
              id,
              source,
              target,
              directed,
              ...(item.label ? { label: item.label } : {}),
              ...parts(item, groups)
            })
          )
        },
        groups: Object.freeze(this.sortedGroups()),
        ...(this.direction ? { direction: this.direction } : {}),
        ...(turned.length > 0 && {
          groupDirections: Object.freeze(Object.fromEntries(turned))
        }),
        ...(this.title ? { title: this.title } : {}),
        lines: Object.freeze({ nodes: this.nodeLines, edges: this.edgeLines })
      }),
      ...this.issues.result()
    })
  }

  private sortedGroups(): DiagramGroup[] {
    const children = new Map<string | undefined, Group[]>()
    for (const group of this.groups.values()) {
      const list = children.get(group.parentId)
      if (list) list.push(group)
      else children.set(group.parentId, [group])
    }
    const out: DiagramGroup[] = []
    const open = [...(children.get(undefined) ?? [])].reverse()
    for (let group = open.pop(); group; group = open.pop()) {
      const { id, label, parentId, nodeIds } = group
      out.push(
        Object.freeze({
          id,
          label,
          ...(parentId === undefined ? {} : { parentId }),
          nodeIds: Object.freeze([...nodeIds])
        })
      )
      for (const child of [...(children.get(id) ?? [])].reverse())
        open.push(child)
    }
    return out
  }
}

function parts(
  { data, style }: Item,
  groups?: EdgeGroups
): {
  data?: DiagramValues
  attributes?: GraphAttributes
} {
  return {
    ...(Object.keys(data).length ? { data: Object.freeze(data) } : {}),
    ...(Object.keys(style).length || groups
      ? {
          attributes: {
            ...(Object.keys(style).length ? { [STYLE_ATTRIBUTE]: style } : {}),
            ...(groups ? { [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: groups } : {})
          }
        }
      : {})
  }
}

/** Sets a key from the text, also one like `__proto__`. */
export function setValue(
  data: Record<string, string>,
  key: string,
  value: string
): void {
  Object.defineProperty(data, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  })
}
