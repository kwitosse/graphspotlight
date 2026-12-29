import {
  validateRawGraph,
  type GraphBatchOperation,
  type GraphId,
  type GraphNode,
  type Point,
  type RawEdge,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import { prepareLayoutTransition } from './layout-transition.js'
import { roomOptions } from './pin-props.js'
import { createGraphPositionMemory } from './position-memory.js'

/** What `load` returns: neighbors of one node and the edges to them. */
export interface GraphNeighbors<NodeData = unknown, EdgeData = unknown> {
  /**
   * The most important ones first. The node itself and nodes that the graph
   * already has may be among them. What the graph shows of those stays.
   */
  readonly nodes: readonly RawNode<NodeData>[]
  /** Each needs an `id`, so that no edge appears twice. */
  readonly edges?: readonly RawEdge<EdgeData>[]
  /**
   * Set this when your server has more. The next call of `load` gets it back,
   * for example a page number or a cursor.
   */
  readonly next?: unknown
  /** How many neighbors the server still has, if it knows. */
  readonly remaining?: number
}

/** One node whose neighbors someone asked for. */
export interface Opened<N, E> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: Map<string, RawNode<N>>
  readonly edges: Map<string, RawEdge<E>>
  /** Keys of nodes in the order in which they appeared. */
  order: readonly string[]
  /** So many of them belong to the graph while it is open. */
  shown: number
  isOpen: boolean
  isLoaded: boolean
  /** What asks the server for more. Null when it has no more. */
  next: unknown
  remaining: number | undefined
  request: AbortController | null
  error: string | null
}

/** What the engine needs to know of them. */
export type OpenNeighbors<N, E> = Pick<
  LoadedNeighbors<N, E>,
  'merge' | 'getNodes' | 'has'
>

interface Collected<N, E> {
  readonly nodes: Map<string, RawNode<N>>
  readonly edges: Map<string, RawEdge<E>>
  /** Opened nodes that nothing brings into the graph any more. */
  readonly lost: readonly Opened<N, E>[]
}

const NOTHING: ReadonlySet<string> = new Set()

/**
 * Everything that was loaded, and which of it is in the graph right now. The
 * data of the app always comes first: a loaded node never replaces its own.
 */
export class LoadedNeighbors<N, E> {
  readonly entries = new Map<string, Opened<N, E>>()
  /** Keys of nodes and edges that are in the graph only because of `entries`. */
  private nodes = NOTHING
  private edges = NOTHING
  private isApplying = false

  constructor(private readonly engine: GraphEngine<N, E>) {}

  entry(id: GraphId): Opened<N, E> {
    const key = String(id)
    let entry = this.entries.get(key)
    if (!entry) {
      entry = {
        id,
        key,
        nodes: new Map(),
        edges: new Map(),
        order: [],
        shown: 0,
        isOpen: false,
        isLoaded: false,
        next: undefined,
        remaining: undefined,
        request: null,
        error: null
      }
      this.entries.set(key, entry)
    }
    return entry
  }

  /** Adds an answer. Throws before anything changes when it is not usable. */
  add(entry: Opened<N, E>, answer: GraphNeighbors<N, E>): void {
    if (!Array.isArray(answer?.nodes))
      throw new TypeError(
        '`load` must return an object with a list of `nodes`.'
      )
    const { nodes, edges = [], next = null, remaining } = answer
    // Checks everything that a graph checks, with the nodes that it names.
    const known = new Set(nodes.map((node) => String(node?.id)))
    for (const edge of edges) {
      if (!isId(edge?.id))
        throw new TypeError(
          `\`load\` returned the edge from ${JSON.stringify(edge?.source)} to ${JSON.stringify(edge?.target)} without an \`id\`. Give each edge one, so that it does not appear twice.`
        )
    }
    if (next === null)
      for (const { id, source, target } of [...entry.edges.values(), ...edges])
        for (const end of [source, target])
          if (
            !known.has(String(end)) &&
            !entry.nodes.has(String(end)) &&
            !this.engine.store.getNode(end)
          )
            throw new TypeError(
              `\`load\` returned the edge ${JSON.stringify(id)}, but not its node ${JSON.stringify(end)}.`
            )
    validateRawGraph({ nodes, edges: [] })
    for (const node of nodes) entry.nodes.set(String(node.id), node)
    for (const edge of edges) entry.edges.set(String(edge.id), edge)
    entry.next = next
    entry.remaining = remaining
    entry.isLoaded = true
  }

  /** The nodes that are in the graph only because of what is open. */
  getNodes(): readonly GraphNode<N>[] {
    return [...this.nodes].flatMap(
      (key) => this.engine.store.getNode(key) ?? []
    )
  }

  /** Whether an item is in the graph only because of what is open. */
  has(type: 'node' | 'edge', key: string): boolean {
    return (type === 'node' ? this.nodes : this.edges).has(key)
  }

  /** How many neighbors are not in the graph. NaN: some, but nobody knows. */
  countLeft(entry: Opened<N, E>): number {
    const { store } = this.engine
    let waiting = 0
    for (const key of entry.nodes.keys()) if (!store.getNode(key)) waiting++
    return entry.next === null ? waiting : waiting + (entry.remaining ?? NaN)
  }

  /** How many neighbors would appear without asking the server. */
  countReady(entry: Opened<N, E>): number {
    const { store } = this.engine
    const shown = new Set(entry.order.slice(0, entry.shown))
    let ready = 0
    for (const key of entry.nodes.keys())
      if (!shown.has(key) && !store.getNode(key)) ready++
    return ready
  }

  /** True when closing it would take something out of the graph. */
  canClose(entry: Opened<N, E>): boolean {
    return (
      entry.isOpen &&
      (entry.order.slice(0, entry.shown).some((key) => this.nodes.has(key)) ||
        [...entry.edges.keys()].some((key) => this.edges.has(key)))
    )
  }

  /** Shows up to so many neighbors that are not in the graph yet. */
  showMore(entry: Opened<N, E>, count: number): void {
    const { store } = this.engine
    const order = entry.order.slice(0, entry.shown)
    const shown = new Set(order)
    let room = count
    for (const key of entry.nodes.keys()) {
      if (shown.has(key)) continue
      // A node that is there already belongs to this one as well now.
      if (!store.getNode(key) && room-- <= 0) continue
      order.push(key)
    }
    entry.order = order
    entry.shown = order.length
    entry.isOpen = true
  }

  /** Goes back or forward to a state from before. */
  restore(entry: Opened<N, E>, shown: number): void {
    // More than ever appeared, for example after the page was loaded again.
    if (shown > entry.order.length) {
      const order = new Set([...entry.order, ...entry.nodes.keys()])
      entry.order = [...order]
    }
    entry.shown = Math.min(shown, entry.order.length)
    entry.isOpen = true
  }

  /** What belongs into the graph next to the nodes and edges of the app. */
  private collect(
    baseNodes: ReadonlySet<string>,
    baseEdges: ReadonlySet<string>,
    /** Nodes and edges that the app has just removed. */
    gone = { nodes: NOTHING, edges: NOTHING }
  ): Collected<N, E> {
    const nodes = new Map<string, RawNode<N>>()
    const edges = new Map<string, RawEdge<E>>()
    const has = (key: string) => baseNodes.has(key) || nodes.has(key)
    let left = [...this.entries.values()].filter(({ isOpen }) => isOpen)
    // An opened node counts once something else brings it into the graph.
    for (let found = true; found;) {
      found = false
      left = left.filter((entry) => {
        if (!has(entry.key)) return true
        found = true
        for (const key of entry.order.slice(0, entry.shown))
          if (!has(key) && !gone.nodes.has(key))
            nodes.set(key, entry.nodes.get(key)!)
        return false
      })
    }
    for (const entry of this.entries.values())
      if (entry.isOpen && has(entry.key))
        for (const [key, edge] of entry.edges)
          if (
            !baseEdges.has(key) &&
            !gone.edges.has(key) &&
            has(String(edge.source)) &&
            has(String(edge.target))
          )
            edges.set(key, edge)
    return { nodes, edges, lost: left }
  }

  private accept({ nodes, edges, lost }: Collected<N, E>): void {
    this.nodes = new Set(nodes.keys())
    this.edges = new Set(edges.keys())
    for (const entry of lost) close(entry)
  }

  /** Brings the graph in line with `entries`. Returns the keys of new nodes. */
  apply(makeRoom: boolean): ReadonlySet<string> {
    const { engine } = this
    const { store } = engine
    const source = engine.snapshot()
    const others = (
      items: readonly { readonly key: string }[],
      ours: ReadonlySet<string>
    ) => new Set(items.flatMap(({ key }) => (ours.has(key) ? [] : key)))
    const collected = this.collect(
      others(source.nodes, this.nodes),
      others(source.edges, this.edges)
    )
    const { nodes, edges } = collected
    const operations: GraphBatchOperation<N, E>[] = []
    for (const { id, key } of source.edges)
      if (this.edges.has(key) && !edges.has(key))
        operations.push({ type: 'remove-edge', id })
    for (const { id, key } of source.nodes)
      if (this.nodes.has(key) && !nodes.has(key))
        operations.push({ type: 'remove-node', id })
    const newNodes = [...nodes.values()].filter(({ id }) => !store.getNode(id))
    const newEdges = [...edges.values()].filter(({ id }) => !store.getEdge(id!))
    if (operations.length + newNodes.length + newEdges.length === 0) {
      this.accept(collected)
      return NOTHING
    }
    const places = this.findPlaces(newNodes, newEdges, makeRoom)
    for (const { id, key, position } of source.nodes) {
      const place = places.get(key)
      if (place && (place.x !== position?.x || place.y !== position.y))
        operations.push({ type: 'update-node-position', id, position: place })
    }
    for (const node of newNodes) {
      const position = places.get(String(node.id))
      operations.push({
        type: 'add-node',
        node: position ? { ...node, position } : node
      })
    }
    for (const edge of newEdges) operations.push({ type: 'add-edge', edge })
    // New nodes grow out of the opened one.
    const transition =
      newNodes.length > 0
        ? prepareLayoutTransition(engine['state'], true)
        : null
    this.isApplying = true
    try {
      store.applyBatch(operations)
      this.accept(collected)
    } finally {
      this.isApplying = false
    }
    transition?.start()
    return new Set(newNodes.map(({ id }) => String(id)))
  }

  private findPlaces(
    newNodes: readonly RawNode<N>[],
    newEdges: readonly RawEdge<E>[],
    makeRoom: boolean
  ): ReadonlyMap<string, Point> {
    const { engine } = this
    let source = engine.snapshot()
    const [first, ...others] = source.nodes
    // No layout runs for a single node. It is drawn at the origin, so it stays.
    if (first && others.length === 0 && !first.position)
      source = { ...source, nodes: [{ ...first, position: { x: 0, y: 0 } }] }
    if (
      newNodes.length === 0 ||
      // The first layout is about to place them all.
      !source.nodes.some(({ position }) => position)
    )
      return new Map()
    const memory = createGraphPositionMemory()
    memory.capture(source, engine.getNodeSizes())
    const groups =
      // A person chose what groups the nodes, so the new ones have groups too.
      engine['state'].grouping?.forGraph({
        nodes: [...source.nodes, ...newNodes] as readonly RawNode<N>[]
      }) ?? engine.getViewConfiguration().grouping
    const { nodes } = memory.prepare<unknown, unknown>(
      {
        nodes: [
          ...source.nodes.map(({ id, label, attributes }) => ({
            id,
            ...(label !== undefined && { label }),
            attributes
          })),
          ...newNodes
        ],
        edges: [...source.edges, ...newEdges].map(
          ({ id, source, target, directed }) => ({
            ...(id !== undefined && { id }),
            source,
            target,
            ...(directed !== undefined && { directed })
          })
        )
      },
      {
        ...roomOptions(engine, { nodes: [] }, makeRoom),
        groups,
        view: engine.viewSnapshot(),
        otherNodes: undefined
      }
    )
    return new Map(
      nodes.flatMap(({ id, position }) =>
        position ? [[String(id), position] as const] : []
      )
    )
  }

  /**
   * The new graph of the app, together with what is open in it. Call `accept`
   * once it is loaded.
   */
  merge(
    graph: RawGraphInput<N, E>,
    /** The graph lacks places, but its nodes stay where they are. */
    keepsPlaces: boolean
  ): { graph: RawGraphInput<N, E>; accept: () => void } | null {
    // The graph itself says what is wrong with it.
    if (!Array.isArray(graph?.nodes) || !Array.isArray(graph.edges ?? []))
      return null
    const { store } = this.engine
    const inNodes = new Set(graph.nodes.map((node) => String(node?.id)))
    const inEdges = new Set(
      (graph.edges ?? []).flatMap((edge) =>
        isId(edge?.id) ? String(edge.id) : []
      )
    )
    const removed = (
      items: readonly { readonly key: string }[],
      ours: ReadonlySet<string>,
      left: ReadonlySet<string>
    ) =>
      new Set(
        items.flatMap(({ key }) => (ours.has(key) || left.has(key) ? [] : key))
      )
    const before = store.snapshot()
    const gone = {
      nodes: removed(before.nodes, this.nodes, inNodes),
      edges: removed(before.edges, this.edges, inEdges)
    }
    const collected = this.collect(inNodes, inEdges, gone)
    const { nodes, edges } = collected
    const accept = () => {
      this.accept(collected)
      for (const entry of this.entries.values()) {
        if (!store.getNode(entry.key)) this.forget(entry)
        else {
          for (const key of gone.nodes) drop(entry, key)
          for (const key of gone.edges) entry.edges.delete(key)
        }
      }
    }
    if (nodes.size + edges.size === 0) return { graph, accept }
    const placed = keepsPlaces || graph.nodes.some(({ position }) => position)
    const place = (node: RawNode<N>): RawNode<N> => {
      const position = placed && store.getNode(node.id)?.position
      return position ? { ...node, position } : node
    }
    return {
      graph: {
        ...graph,
        nodes: [
          ...(keepsPlaces
            ? graph.nodes.map((node) => (node.position ? node : place(node)))
            : graph.nodes),
          // Where someone moved it counts more than where it came in.
          ...[...nodes.values()].map(place)
        ],
        edges: [...(graph.edges ?? []), ...edges.values()]
      },
      accept
    }
  }

  /** Someone else changed the data. What they deleted must not come back. */
  follow(): void {
    if (this.isApplying || this.entries.size === 0) return
    const { store } = this.engine
    for (const entry of this.entries.values()) {
      if (!store.getNode(entry.key)) {
        this.forget(entry)
        continue
      }
      if (!entry.isOpen) continue
      const shown = entry.order.slice(0, entry.shown)
      for (const key of shown) if (!store.getNode(key)) drop(entry, key)
      for (const [key, { source, target }] of entry.edges)
        if (
          this.edges.has(key) &&
          !store.getEdge(key) &&
          store.getNode(source) &&
          store.getNode(target)
        )
          entry.edges.delete(key)
    }
    const { nodes, edges } = this
    this.nodes = new Set([...nodes].filter((key) => store.getNode(key)))
    this.edges = new Set([...edges].filter((key) => store.getEdge(key)))
  }

  /** The node left the graph. A late answer must not bring it back. */
  private forget(entry: Opened<N, E>): void {
    close(entry)
    this.entries.delete(entry.key)
  }
}

/** Keeps what was loaded, so that it can open again at once. */
export function close<N, E>(entry: Opened<N, E>): void {
  entry.request?.abort()
  entry.request = null
  entry.error = null
  entry.isOpen = false
}

function drop<N, E>(entry: Opened<N, E>, key: string): void {
  entry.nodes.delete(key)
  const place = entry.order.indexOf(key)
  if (place < 0) return
  if (place < entry.shown) entry.shown--
  entry.order = entry.order.filter((other) => other !== key)
}

const isId = (id: unknown): id is GraphId =>
  typeof id === 'string' || typeof id === 'number'
