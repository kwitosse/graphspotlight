import type { GraphId } from '@graphspotlight/core'
import {
  compareKeys,
  type StructuralArc,
  type StructuralGraph
} from './structural.js'
import type { LayoutInput } from './types.js'

const SPANNING_HINT = "Pass mode: 'spanning' to draw this graph."

export type TreeTraversal = 'outgoing' | 'incoming' | 'undirected'
export interface HierarchyOptions {
  readonly mode?: 'strict' | 'spanning'
  readonly traversal?: TreeTraversal
  readonly rootIds?: readonly GraphId[]
}
export type ResolvedHierarchyOptions = Required<HierarchyOptions>
export interface Hierarchy {
  readonly roots: string[]
  /** Every node, parents before their children. */
  readonly queue: readonly string[]
  readonly depth: ReadonlyMap<string, number>
  readonly children: ReadonlyMap<string, readonly string[]>
  readonly treeEdges: ReadonlySet<string>
  /** Edges that are not part of the hierarchy. */
  readonly references: string[]
  readonly componentOf: ReadonlyMap<string, number>
}

export function normalizeHierarchyOptions(
  options: HierarchyOptions
): ResolvedHierarchyOptions {
  const mode = options.mode ?? 'strict',
    traversal = options.traversal ?? 'outgoing',
    roots = options.rootIds ?? []
  if (
    !['strict', 'spanning'].includes(mode) ||
    !['outgoing', 'incoming', 'undirected'].includes(traversal)
  )
    throw new TypeError('Invalid tree mode, traversal or direction.')
  if (
    !Array.isArray(roots) ||
    roots.length > 20000 ||
    roots.some(
      (id) =>
        (typeof id !== 'string' && typeof id !== 'number') ||
        (typeof id === 'number' && !Number.isFinite(id))
    )
  )
    throw new TypeError(
      'Tree root IDs must be a bounded array of finite numbers or strings.'
    )
  return Object.freeze({
    mode,
    traversal,
    rootIds: Object.freeze([
      ...new Map(roots.map((id) => [String(id), id])).values()
    ])
  })
}

/** Reads parents and children from the edges, without recursion. */
export function resolveHierarchy<N, E>(
  snapshot: LayoutInput<N, E>,
  graph: StructuralGraph<N, E>,
  options: ResolvedHierarchyOptions,
  /** The order of children and roots. */
  compare: (a: string, b: string) => number = compareKeys
): Hierarchy {
  const keyById = new Map(
    graph.nodes.map((node) => [String(node.source.id), node.source.key])
  )
  const explicit = options.rootIds.map((id) => {
    const key = keyById.get(String(id))
    if (key === undefined)
      throw new Error(`Tree root ${String(id)} is not in the active graph.`)
    return key
  })
  const adjacency = new Map(
      graph.nodes.map((node) => [node.source.key, [] as StructuralArc[]])
    ),
    parents = new Map(graph.nodes.map((node) => [node.source.key, 0]))
  const componentOf = new Map<string, number>()
  graph.components.forEach((component, index) => {
    for (const key of component) componentOf.set(key, index)
  })
  for (const edge of [...snapshot.edges].sort((a, b) =>
    compareKeys(a.key, b.key)
  )) {
    if (options.traversal !== 'undirected' && !edge.directed)
      throw new Error(
        'Directed tree traversal rejects undirected or mixed edges; choose undirected traversal explicitly.'
      )
    if (options.mode === 'strict' && edge.sourceKey === edge.targetKey)
      throw new Error(
        `Strict tree rejects self-loop ${edge.key}. ${SPANNING_HINT}`
      )
    const source =
        options.traversal === 'incoming' ? edge.targetKey : edge.sourceKey,
      target =
        options.traversal === 'incoming' ? edge.sourceKey : edge.targetKey
    adjacency.get(source)!.push({ nodeKey: target, edgeKey: edge.key })
    parents.set(target, parents.get(target)! + 1)
    if (options.traversal === 'undirected' && source !== target)
      adjacency.get(target)!.push({ nodeKey: source, edgeKey: edge.key })
    if (
      options.mode === 'strict' &&
      options.traversal !== 'undirected' &&
      parents.get(target)! > 1
    )
      throw new Error(
        `Strict tree rejects multiple parents or parallel structural edges at ${target} (${edge.key}). ${SPANNING_HINT}`
      )
  }
  for (const arcs of adjacency.values())
    arcs.sort(
      (a, b) =>
        compare(a.nodeKey, b.nodeKey) || compareKeys(a.edgeKey, b.edgeKey)
    )
  if (options.mode === 'strict' && options.traversal !== 'undirected')
    for (const key of explicit)
      if (parents.get(key)! > 0)
        throw new Error(`Strict directed root ${key} has an existing parent.`)
  const seen = new Set<string>(),
    roots: string[] = [],
    queue: string[] = [],
    depth = new Map<string, number>(),
    children = new Map(
      graph.nodes.map((node) => [node.source.key, [] as string[]])
    ),
    treeEdges = new Set<string>()
  const addRoot = (key: string) => {
    if (seen.has(key)) return
    seen.add(key)
    roots.push(key)
    queue.push(key)
    depth.set(key, 0)
  }
  if (options.mode === 'strict' && options.traversal === 'undirected') {
    const specified = new Map<number, string>()
    for (const key of explicit) {
      const component = componentOf.get(key)!
      if (specified.has(component))
        throw new Error(
          'Strict undirected forest accepts at most one explicit root per component.'
        )
      specified.set(component, key)
      addRoot(key)
    }
    graph.components.forEach((component, index) => {
      if (!specified.has(index)) addRoot(component[0])
    })
  } else {
    for (const key of explicit) addRoot(key)
    if (options.traversal !== 'undirected')
      for (const key of [...parents.keys()].sort(compare))
        if (parents.get(key) === 0) addRoot(key)
  }
  let cursor = 0
  const traverse = () => {
    while (cursor < queue.length) {
      const key = queue[cursor++]
      for (const arc of adjacency.get(key)!) {
        if (!seen.has(arc.nodeKey)) {
          seen.add(arc.nodeKey)
          queue.push(arc.nodeKey)
          depth.set(arc.nodeKey, depth.get(key)! + 1)
          children.get(key)!.push(arc.nodeKey)
          treeEdges.add(arc.edgeKey)
        } else if (
          options.mode === 'strict' &&
          options.traversal === 'undirected' &&
          !treeEdges.has(arc.edgeKey)
        )
          throw new Error(
            `Strict undirected tree rejects cycle or parallel edge ${arc.edgeKey}. ${SPANNING_HINT}`
          )
      }
    }
  }
  traverse()
  if (options.mode === 'strict' && seen.size !== graph.nodes.length)
    throw new Error(
      `Strict directed tree rejects a cycle with no valid root. ${SPANNING_HINT}`
    )
  if (options.mode === 'spanning')
    for (const node of graph.nodes)
      if (!seen.has(node.source.key)) {
        addRoot(node.source.key)
        traverse()
      }
  const references = snapshot.edges
    .map((edge) => edge.key)
    .filter((key) => !treeEdges.has(key))
    .sort(compareKeys)
  if (options.mode === 'strict' && references.length)
    throw new Error('Strict tree contains non-tree structural edges.')
  return {
    roots,
    queue,
    depth,
    children,
    treeEdges,
    references,
    componentOf
  }
}
