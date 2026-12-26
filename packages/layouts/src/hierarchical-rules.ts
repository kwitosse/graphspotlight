import type { GraphId } from '@graphspotlight/core'

import {
  edgesLeadingBack,
  type PreviousPicture
} from './hierarchical-previous.js'

/** The options of the hierarchical layout that name nodes. */
export interface HierarchicalRuleOptions {
  readonly firstLayer: readonly GraphId[]
  readonly lastLayer: readonly GraphId[]
  readonly sameLayer: readonly (readonly GraphId[])[]
  readonly nodeOrder: readonly (readonly GraphId[])[]
  readonly mainPath: readonly GraphId[]
}

/** The rules for the nodes of one graph, by node key. */
export interface NodeRules {
  /** One node that stands for all nodes that have to share its layer. */
  readonly layerOf: (key: string) => string
  readonly first: string | undefined
  readonly last: string | undefined
  readonly order: readonly (readonly string[])[]
  readonly mainPath: readonly string[]
  /** Nodes that need one picture, although no edge may connect them. */
  readonly together: readonly (readonly string[])[]
}

export type RulePair<T> = readonly [before: T, after: T]

/** Copies the rules and rejects those that contradict each other. */
export function normalizeRules(
  options: Partial<HierarchicalRuleOptions>
): HierarchicalRuleOptions {
  const rules = {
    firstLayer: idList(options.firstLayer, 'firstLayer'),
    lastLayer: idList(options.lastLayer, 'lastLayer'),
    sameLayer: idLists(options.sameLayer, 'sameLayer'),
    nodeOrder: idLists(options.nodeOrder, 'nodeOrder'),
    mainPath: idList(options.mainPath, 'mainPath')
  }
  const layerOf = joinLayers(rules)
  const last = new Set(rules.lastLayer.map((id) => layerOf(String(id))))
  for (const id of rules.firstLayer)
    if (last.has(layerOf(String(id))))
      throw new Error(
        `Hierarchical layout rules put node ${JSON.stringify(id)} into the first and the last layer.`
      )
  if (new Set(rules.mainPath.map(String)).size < rules.mainPath.length)
    throw new Error('Hierarchical layout mainPath must not repeat a node.')
  const circle = findCircle(
    rules.nodeOrder.flatMap((ids) => neighbors(ids.map(String)))
  )
  if (circle !== undefined)
    throw new Error(
      `Hierarchical layout nodeOrder contradicts itself at node ${JSON.stringify(circle)}.`
    )
  return Object.freeze(rules)
}

/** Returns undefined when no rule names a node of the graph. */
export function resolveRules(
  options: HierarchicalRuleOptions,
  nodes: readonly { readonly id: GraphId; readonly key: string }[]
): NodeRules | undefined {
  const { firstLayer, lastLayer, sameLayer, nodeOrder, mainPath } = options
  if (
    [firstLayer, lastLayer, sameLayer, nodeOrder, mainPath].every(
      (rule) => rule.length === 0
    )
  )
    return undefined
  const keys = new Map(nodes.map(({ id, key }) => [String(id), key]))
  const known = (ids: readonly GraphId[]) => [
    ...new Set(ids.flatMap((id) => keys.get(String(id)) ?? []))
  ]
  const rules = {
    firstLayer: known(firstLayer),
    lastLayer: known(lastLayer),
    sameLayer: sameLayer.map(known),
    nodeOrder: nodeOrder.map(known),
    mainPath: known(mainPath)
  }
  const together = [
    rules.firstLayer,
    rules.lastLayer,
    ...rules.sameLayer,
    ...rules.nodeOrder,
    rules.mainPath
  ].filter((list) => list.length > 0)
  if (together.length === 0) return undefined
  const layerOf = joinLayers(rules)
  const layerOfFirst = (list: readonly string[]) =>
    list.length > 0 ? layerOf(list[0]) : undefined
  return {
    layerOf,
    first: layerOfFirst(rules.firstLayer),
    last: layerOfFirst(rules.lastLayer),
    order: rules.nodeOrder.filter((list) => list.length > 1),
    mainPath: rules.mainPath,
    together
  }
}

interface Edge {
  readonly sourceKey: string
  readonly targetKey: string
}

/**
 * Decides which edges lead back, so that the others contain no cycle, also
 * when nodes of one layer count as one. Rules for layers win over the
 * direction of an edge. Edges inside a layer have no direction at all.
 */
export function directEdges<E extends Edge>(
  nodes: readonly { readonly key: string }[],
  edges: readonly E[],
  { layerOf, first, last, mainPath }: NodeRules,
  previous: PreviousPicture | undefined
): { readonly level: ReadonlySet<E>; readonly back: ReadonlySet<E> } {
  const level = new Set<E>()
  const back = new Set<E>()
  const open: (Edge & { readonly edge: E })[] = []
  for (const edge of edges) {
    if (edge.sourceKey === edge.targetKey) continue
    const sourceKey = layerOf(edge.sourceKey)
    const targetKey = layerOf(edge.targetKey)
    if (sourceKey === targetKey) level.add(edge)
    else if (targetKey === first || sourceKey === last) back.add(edge)
    else open.push({ sourceKey, targetKey, edge })
  }
  // The main path decides the direction of a cycle, then the order of the input.
  const layers = [
    ...new Set([...mainPath, ...nodes.map(({ key }) => key)].map(layerOf))
  ].map((key) => ({ key }))
  if (previous !== undefined) {
    const known = new Map<string, string>()
    for (const { key } of nodes)
      if (previous.along(key) !== undefined && !known.has(layerOf(key)))
        known.set(layerOf(key), key)
    const along = (key: string) => previous.along(known.get(key) ?? key)
    for (const { edge } of edgesLeadingBack(layers, open, {
      ...previous,
      along
    }))
      back.add(edge)
    return { level, back }
  }
  const next = new Map(layers.map(({ key }) => [key, [] as typeof open]))
  for (const edge of open) next.get(edge.sourceKey)!.push(edge)
  mainPath.slice(1).forEach((key, index) => {
    const follower = layerOf(key)
    next
      .get(layerOf(mainPath[index]))!
      .sort(
        (a, b) =>
          Number(b.targetKey === follower) - Number(a.targetKey === follower)
      )
  })
  // An edge to a node on the current path closes a cycle.
  const state = new Map<string, 'open' | 'done'>()
  for (const { key: start } of layers) {
    if (state.has(start)) continue
    state.set(start, 'open')
    const path = [{ key: start, at: 0 }]
    while (path.length > 0) {
      const step = path[path.length - 1]
      const edge = next.get(step.key)![step.at++]
      if (edge === undefined) {
        state.set(step.key, 'done')
        path.pop()
      } else if (state.get(edge.targetKey) === 'open') back.add(edge.edge)
      else if (!state.has(edge.targetKey)) {
        state.set(edge.targetKey, 'open')
        path.push({ key: edge.targetKey, at: 0 })
      }
    }
  }
  return { level, back }
}

/**
 * Moves items as little as possible until every pair is in order. The pairs
 * must not contradict each other. Pairs with an unknown item have no effect.
 */
export function keepPairs<T>(
  items: readonly T[],
  pairs: readonly RulePair<T>[]
): T[] {
  const places = new Map(items.map((item, at) => [item, at]))
  const after = new Map<T, T[]>()
  const waiting = new Map<T, number>()
  let isKept = true
  for (const [first, second] of pairs) {
    if (!places.has(first) || !places.has(second)) continue
    if (places.get(first)! > places.get(second)!) isKept = false
    const list = after.get(first)
    if (list) list.push(second)
    else after.set(first, [second])
    waiting.set(second, (waiting.get(second) ?? 0) + 1)
    if (!waiting.has(first)) waiting.set(first, 0)
  }
  if (isKept) return [...items]
  // Both ends of a wrong pair move, so that they meet in the middle.
  const sequence = [...waiting.keys()].filter((item) => !waiting.get(item))
  const right = new Map(places)
  const left = new Map(places)
  const depth = new Map<T, number>()
  for (const item of sequence)
    for (const other of after.get(item) ?? []) {
      right.set(other, Math.max(right.get(other)!, right.get(item)!))
      depth.set(other, Math.max(depth.get(other) ?? 0, depthOf(item) + 1))
      waiting.set(other, waiting.get(other)! - 1)
      if (waiting.get(other) === 0) sequence.push(other)
    }
  for (const item of [...sequence].reverse())
    for (const other of after.get(item) ?? [])
      left.set(item, Math.min(left.get(item)!, left.get(other)!))
  return [...items].sort(
    (a, b) =>
      right.get(a)! + left.get(a)! - right.get(b)! - left.get(b)! ||
      depthOf(a) - depthOf(b) ||
      places.get(a)! - places.get(b)!
  )

  function depthOf(item: T): number {
    return depth.get(item) ?? 0
  }
}

/** Each item with the one after it. */
export function neighbors<T>(list: readonly T[]): RulePair<T>[] {
  return list.slice(1).map((item, index) => [list[index], item])
}

/** Leaves out every pair that would contradict the pairs before it. */
export function withoutContradictions<T>(
  pairs: readonly RulePair<T>[]
): RulePair<T>[] {
  const after = new Map<T, T[]>()
  return pairs.filter(([first, second]) => {
    if (after.get(first)?.includes(second)) return false
    const open = [second]
    const seen = new Set(open)
    for (const item of open) {
      if (item === first) return false
      for (const other of after.get(item) ?? [])
        if (!seen.has(other)) {
          seen.add(other)
          open.push(other)
        }
    }
    const list = after.get(first)
    if (list) list.push(second)
    else after.set(first, [second])
    return true
  })
}

/** Returns an item that would have to come before itself. */
function findCircle<T>(pairs: readonly RulePair<T>[]): T | undefined {
  const after = new Map<T, T[]>()
  const waiting = new Map<T, number>()
  for (const [first, second] of pairs) {
    const list = after.get(first)
    if (list) list.push(second)
    else after.set(first, [second])
    waiting.set(second, (waiting.get(second) ?? 0) + 1)
  }
  const ready = [...after.keys()].filter((item) => !waiting.has(item))
  for (const item of ready)
    for (const other of after.get(item) ?? []) {
      const count = waiting.get(other)! - 1
      if (count > 0) waiting.set(other, count)
      else {
        waiting.delete(other)
        ready.push(other)
      }
    }
  return waiting.keys().next().value
}

/** Joins the lists that share a node into one layer each. */
function joinLayers({
  firstLayer,
  lastLayer,
  sameLayer
}: Pick<HierarchicalRuleOptions, 'firstLayer' | 'lastLayer' | 'sameLayer'>): (
  key: string
) => string {
  const parents = new Map<string, string>()
  const layerOf = (key: string): string => {
    let top = key
    for (let next = parents.get(top); next !== undefined;)
      next = parents.get((top = next))
    // Shorten the way for the next time.
    for (let at = key; at !== top;) {
      const next = parents.get(at)!
      parents.set(at, top)
      at = next
    }
    return top
  }
  for (const list of [firstLayer, lastLayer, ...sameLayer])
    for (const id of list.slice(1)) {
      const top = layerOf(String(list[0]))
      const other = layerOf(String(id))
      if (top !== other) parents.set(other, top)
    }
  return layerOf
}

function idLists(
  value: readonly (readonly GraphId[])[] | undefined,
  name: string
): readonly (readonly GraphId[])[] {
  if (value === undefined) return Object.freeze([])
  if (!Array.isArray(value))
    throw new TypeError(
      `Hierarchical layout ${name} must be an array of arrays of node ids.`
    )
  return Object.freeze(
    value.map((list: readonly GraphId[]) => idList(list, `${name} entry`))
  )
}

function idList(
  value: readonly GraphId[] | undefined,
  name: string
): readonly GraphId[] {
  if (value === undefined) return Object.freeze([])
  if (
    !Array.isArray(value) ||
    !value.every((id) => typeof id === 'string' || Number.isFinite(id))
  )
    throw new TypeError(
      `Hierarchical layout ${name} must be an array of node ids.`
    )
  return Object.freeze([...(value as readonly GraphId[])])
}
