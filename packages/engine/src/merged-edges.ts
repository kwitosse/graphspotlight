import type {
  GraphAttributes,
  GraphEdge,
  GraphNode
} from '@graphspotlight/core'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import { haveSameKeys, isSameList } from './group-index.js'
import {
  sourceEdgeProvenance,
  sourceNodeProvenance
} from './source-provenance.js'
import type { GraphViewProvenance, ViewEdgeProvenance } from './view.js'

/** Several edges between the same two nodes that are drawn as one line. */
export interface GraphMergedEdge<EdgeData = unknown> {
  /** The id of the line. It stays the same while the edges in it change. */
  readonly id: string
  /** The edges of your graph that the line stands for. */
  readonly edges: readonly GraphEdge<EdgeData>[]
  /** What `amount` gives for all of them together, or their number. */
  readonly amount: number
  /** What `by` gives for each of them. */
  readonly value?: string | number | boolean
  /** Whether each edge is drawn on its own for now. */
  readonly isOpen: boolean
}

export interface EdgeMergeRules<EdgeData = unknown> {
  readonly by?: (
    edge: GraphEdge<EdgeData>
  ) => string | number | boolean | null | undefined
  readonly amount?: (edge: GraphEdge<EdgeData>) => number | null | undefined
  readonly label?:
    false | ((merged: GraphMergedEdge<EdgeData>) => string | undefined)
  readonly data?: (merged: GraphMergedEdge<EdgeData>) => EdgeData | undefined
  readonly bothWays: boolean
  readonly minEdges: number
  readonly showAmount: boolean
}

export interface EdgeMerging<EdgeData = unknown> {
  readonly rules: EdgeMergeRules<EdgeData>
  /** The ids of the lines that show each edge on its own. */
  readonly open: ReadonlySet<string>
  /** Always `mergeEdges`. Only apps that merge edges download it this way. */
  readonly merge: typeof mergeEdges
}

/** The last picture, for the parts of the next one that stay the same. */
export interface MergedPicture<N = unknown, E = unknown> {
  readonly merging: EdgeMerging<E>
  readonly from: {
    readonly nodes: readonly GraphNode<N>[]
    readonly edges: readonly GraphEdge<E>[]
    /** What groups and hidden paths tell about the nodes and edges. */
    readonly provenance: Partial<GraphViewProvenance> | undefined
    /** All edges of the graph, for lines that already stand for some. */
    readonly source: readonly GraphEdge<E>[]
  }
  readonly edges: readonly GraphEdge<E>[]
  readonly provenance: GraphViewProvenance
  readonly merged: ReadonlyMap<string, GraphMergedEdge<E>>
  readonly lines: ReadonlyMap<string, GraphEdge<E>>
  /** Whether anything looks different than without merging. */
  readonly hasLines: boolean
  readonly sorted: SortedEdges<E>
}

/** The edges by line. Sorting them costs the most, so it happens once. */
interface SortedEdges<E> {
  /** What `by` and `amount` gave for each edge. */
  readonly values: readonly Bundle<E>['value'][]
  readonly amounts: readonly number[]
  readonly derived: ReadonlyMap<string, ViewEdgeProvenance>
  readonly order: readonly (GraphEdge<E> | Bundle<E> | GroupLine<E>)[]
  /** The largest amount of a line. */
  readonly most: number
}

interface Bundle<E> {
  /** Empty for edges that have a line for themselves. */
  id: string
  readonly from: string
  readonly to: string
  readonly first: GraphEdge<E>
  /** What stands for the direction in the id of the line. */
  readonly direction: boolean | 'both'
  readonly value: string | number | boolean | undefined
  readonly edges: GraphEdge<E>[]
  amount: number
}

/** A line that a closed group already draws for several edges. */
interface GroupLine<E> {
  readonly line: GraphEdge<E>
  /** With `bothWays`, also the lines between the same two nodes. */
  readonly lines: GraphEdge<E>[]
  edges: readonly GraphEdge<E>[]
  amount: number
}

/** The direction of a line for these edges, seen from one of its nodes. */
function directionOf(
  edges: readonly GraphEdge[],
  from: string
): {
  readonly isTurned: boolean
  readonly isBoth: boolean
  readonly directed: boolean
} {
  let leadsOut = false
  let leadsIn = false
  for (const { directed, sourceKey } of edges)
    if (directed)
      if (sourceKey === from) leadsOut = true
      else leadsIn = true
  const isBoth = leadsOut && leadsIn
  return {
    isTurned: leadsIn && !leadsOut,
    isBoth,
    // An edge that leads both ways has no direction for paths and highlights.
    directed: leadsOut !== leadsIn
  }
}

/** Arrowheads at both ends, as an own style in the attributes. */
function withArrowheads(
  attributes: Readonly<GraphAttributes>
): Readonly<GraphAttributes> {
  const own = attributes[GRAPHORA_STYLE_ATTRIBUTE] as object | undefined
  return Object.freeze({
    ...attributes,
    [GRAPHORA_STYLE_ATTRIBUTE]: Object.freeze({
      ...own,
      arrow: BOTH_ENDS
    })
  })
}

const BOTH_ENDS = Object.freeze({ both: true })

const WIDEST = 8
const NARROWEST = 1.5

/** The area of a line grows with its amount, so the largest stays in bounds. */
function lineWidth(amount: number, most: number, isCount: boolean): number {
  const width = isCount
    ? NARROWEST + Math.log2(Math.max(1, amount))
    : NARROWEST + (WIDEST - NARROWEST) * Math.sqrt(most > 0 ? amount / most : 0)
  return Math.round(Math.min(WIDEST, width) * 100) / 100
}

function withWidth(
  attributes: Readonly<GraphAttributes>,
  strokeWidth: number
): Readonly<GraphAttributes> {
  const own = attributes[GRAPHORA_STYLE_ATTRIBUTE]
  return Object.freeze({
    ...attributes,
    [GRAPHORA_STYLE_ATTRIBUTE]: Object.freeze({
      strokeWidth,
      ...(typeof own === 'object' && own)
    })
  })
}

/** The lines of closed groups between two nodes as one. */
function joinLines<E>(lines: readonly GraphEdge<E>[]): GraphEdge<E> {
  const [line] = lines
  const { isTurned, isBoth, directed } = directionOf(lines, line.sourceKey)
  const attributes = isBoth ? withArrowheads(line.attributes) : line.attributes
  return Object.freeze({
    ...line,
    ...(isTurned && {
      source: line.target,
      target: line.source,
      sourceKey: line.targetKey,
      targetKey: line.sourceKey
    }),
    directed,
    attributes
  })
}

function joinEntries(
  entries: readonly ViewEdgeProvenance[]
): ViewEdgeProvenance {
  return Object.freeze({
    kind: 'aggregate',
    visibleKey: entries[0].visibleKey,
    sourceNodeKeys: Object.freeze([]) as readonly [],
    sourceEdgeKeys: Object.freeze(
      entries.flatMap(({ sourceEdgeKeys }) => sourceEdgeKeys)
    )
  })
}

function readAmount<E>(
  edge: GraphEdge<E>,
  amount: EdgeMergeRules<E>['amount']
): number {
  if (!amount) return 1
  const value = amount(edge) ?? 0
  if (typeof value !== 'number' || !(value >= 0 && value < Infinity))
    throw new TypeError(
      `The amount of edge ${JSON.stringify(edge.id)} must be a number from 0, or undefined without one. It is ${String(value)}.`
    )
  return value
}

function readValue<E>(
  edge: GraphEdge<E>,
  by: EdgeMergeRules<E>['by']
): string | number | boolean | undefined {
  const value = by?.(edge) ?? undefined
  if (value !== undefined && typeof value === 'object')
    throw new TypeError(
      `Merge edges \`by\` a text, a number or a boolean. Edge ${JSON.stringify(edge.id)} gives an object.`
    )
  return value
}

/** `Transfer ×12`, or `×12` when the edges have different labels. */
function countedLabel<E>(edges: readonly GraphEdge<E>[]): string {
  const { label } = edges[0]
  const isShared = !!label && edges.every((edge) => edge.label === label)
  return isShared ? `${label} ×${edges.length}` : `×${edges.length}`
}

function hasSameFields(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const [one, other] = [a, b] as Record<string, unknown>[]
  const names = Object.keys(one)
  return (
    names.length === Object.keys(other).length &&
    names.every((name) => Object.is(one[name], other[name]))
  )
}

const hasSameText = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

/**
 * The edges behind each line at a closed group. Paths through hidden nodes and
 * summaries that the app asked for have a meaning and a label of their own.
 */
function findGroupLines<E>(
  derived: ReadonlyMap<string, ViewEdgeProvenance>,
  source: readonly GraphEdge<E>[]
): ReadonlyMap<string, readonly GraphEdge<E>[]> {
  const found = new Map<string, readonly GraphEdge<E>[]>()
  let byKey: ReadonlyMap<string, GraphEdge<E>> | undefined
  for (const [key, entry] of derived) {
    if (entry.kind !== 'aggregate' || entry.aggregation || entry.projections)
      continue
    byKey ??= new Map(source.map((edge) => [edge.key, edge]))
    found.set(
      key,
      entry.sourceEdgeKeys.flatMap((member) => byKey!.get(member) ?? [])
    )
  }
  return found
}

function sortEdges<E>(
  edges: readonly GraphEdge<E>[],
  provenance: readonly ViewEdgeProvenance[] | undefined,
  source: readonly GraphEdge<E>[],
  rules: EdgeMergeRules<E>,
  last: SortedEdges<E> | undefined
): SortedEdges<E> {
  /** Edges that stand for something else already keep what they stand for. */
  const derived =
    last?.derived ??
    new Map(
      provenance
        ?.filter(({ kind }) => kind !== 'source')
        .map((entry) => [entry.visibleKey, entry])
    )
  const isOwn = ({ key }: GraphEdge<E>) => derived.size > 0 && derived.has(key)
  const values = edges.map((edge) =>
    isOwn(edge) ? undefined : readValue(edge, rules.by)
  )
  const groupLines = findGroupLines(derived, source)
  const amounts = edges.map((edge) =>
    isOwn(edge)
      ? (groupLines.get(edge.key) ?? []).reduce(
          (sum, member) => sum + readAmount(member, rules.amount),
          0
        )
      : readAmount(edge, rules.amount)
  )
  // A component passes new functions each time that it renders.
  if (
    last &&
    isSameList(last.values, values) &&
    isSameList(last.amounts, amounts)
  )
    return last

  const pairOf = ({ directed, sourceKey, targetKey }: GraphEdge<E>) => {
    let [a, b] = [sourceKey, targetKey]
    if ((rules.bothWays || !directed) && a > b) [a, b] = [b, a]
    // Node keys can hold any text, so the length tells where the first one ends.
    return `${a.length}${directed && !rules.bothWays ? '>' : '-'}${a}${b}`
  }
  const bundles = new Map<string, Map<unknown, Bundle<E>>>()
  const groupPairs = new Map<string, GroupLine<E>>()
  const order: (GraphEdge<E> | Bundle<E> | GroupLine<E>)[] = []
  let most = 0
  edges.forEach((edge, index) => {
    if (isOwn(edge)) {
      const members = groupLines.get(edge.key)
      const amount = amounts[index]!
      const other = members && rules.bothWays && groupPairs.get(pairOf(edge))
      if (other) {
        other.lines.push(edge)
        other.edges = [...other.edges, ...members]
        other.amount += amount
        most = Math.max(most, other.amount)
        return
      }
      most = Math.max(most, amount)
      if (!members) {
        order.push(edge)
        return
      }
      const line = { line: edge, lines: [edge], edges: members, amount }
      groupPairs.set(pairOf(edge), line)
      order.push(line)
      return
    }
    const value = values[index]
    const direction = rules.bothWays ? 'both' : edge.directed
    const { sourceKey, targetKey } = edge
    const [a, b] =
      direction !== true && sourceKey > targetKey
        ? [targetKey, sourceKey]
        : [sourceKey, targetKey]
    const pair = pairOf(edge)
    let lines = bundles.get(pair)
    if (!lines) bundles.set(pair, (lines = new Map()))
    let bundle = lines.get(value)
    if (!bundle) {
      bundle = {
        id: '',
        from: a,
        to: b,
        first: edge,
        direction,
        value,
        edges: [],
        amount: 0
      }
      lines.set(value, bundle)
      order.push(bundle)
    }
    bundle.edges.push(edge)
    bundle.amount += amounts[index]!
  })
  for (const lines of bundles.values())
    for (const { amount } of lines.values()) most = Math.max(most, amount)
  return { values, amounts, derived, order, most }
}

/** Draws edges between the same two nodes as one line. */
export function mergeEdges<N, E>(
  nodes: readonly GraphNode<N>[],
  edges: readonly GraphEdge<E>[],
  /** What groups tell, or only the edges of hidden paths and summaries. */
  derived:
    Partial<GraphViewProvenance> | readonly ViewEdgeProvenance[] | undefined,
  source: readonly GraphEdge<E>[],
  merging: EdgeMerging<E>,
  last?: MergedPicture<N, E>
): MergedPicture<N, E> {
  const provenance =
    derived && 'length' in derived ? { edges: derived } : derived
  const from = { nodes, edges, provenance, source }
  const hasSameNodes = !!last && haveSameKeys(last.from.nodes, nodes)
  const hasSameEdges =
    !!last &&
    last.from.provenance?.edges === provenance?.edges &&
    isSameList(last.from.edges, edges) &&
    (last.sorted.derived.size === 0 || isSameList(last.from.source, source))
  // Most often, only places changed.
  if (
    hasSameNodes &&
    hasSameEdges &&
    last.merging === merging &&
    last.from.provenance?.nodes === provenance?.nodes
  )
    return { ...last, from }

  const { rules, open } = merging
  const sorted = sortEdges(
    edges,
    provenance?.edges,
    source,
    rules,
    hasSameEdges && last.merging.rules.bothWays === rules.bothWays
      ? last.sorted
      : undefined
  )
  const { order, derived: standsFor, most } = sorted
  if (
    hasSameNodes &&
    sorted === last.sorted &&
    last.from.provenance?.nodes === provenance?.nodes &&
    open === last.merging.open &&
    (['label', 'data', 'minEdges', 'showAmount'] as const).every(
      (name) => rules[name] === last.merging.rules[name]
    )
  )
    return { ...last, merging, from }
  const isCount = !rules.amount
  const output: GraphEdge<E>[] = []
  const entries: ViewEdgeProvenance[] = []
  const merged = new Map<string, GraphMergedEdge<E>>()
  const lines = new Map<string, GraphEdge<E>>()
  const known = new Map(
    last?.provenance.edges.map((entry) => [entry.visibleKey, entry])
  )
  const add = (edge: GraphEdge<E>, entry: ViewEdgeProvenance) => {
    output.push(edge)
    entries.push(entry)
  }
  const addSource = (edge: GraphEdge<E>, line = edge) => {
    const before = known.get(edge.key)
    add(
      line,
      before?.kind === 'source' ? before : sourceEdgeProvenance(edge.key)
    )
  }
  // A single large amount must not look like a small one, and its label tells the
  // same as those beside it.
  const showsEach = (!isCount && rules.showAmount) || !!rules.label
  /** A line that keeps what it stands for, with the look of the others. */
  const restyle = (
    edge: GraphEdge<E>,
    members: readonly GraphEdge<E>[],
    amount: number,
    value?: Bundle<E>['value']
  ): GraphEdge<E> => {
    const attributes =
      rules.showAmount && (!isCount || members.length > 1)
        ? withWidth(edge.attributes, lineWidth(amount, most, isCount))
        : edge.attributes
    const isMerged = members.length > 1
    const bundle = {
      id: edge.key,
      edges: members,
      amount,
      ...(value !== undefined && { value }),
      isOpen: false
    }
    const label = rules.label
      ? rules.label(bundle)
      : !isMerged
        ? edge.label
        : rules.label === false
          ? undefined
          : countedLabel(members)
    const data = isMerged ? (rules.data?.(bundle) ?? edge.data) : edge.data
    const before = last?.lines.get(edge.key)
    const line =
      before &&
      before.sourceKey === edge.sourceKey &&
      before.targetKey === edge.targetKey &&
      before.directed === edge.directed &&
      hasSameFields(before.data, data) &&
      before.label === label &&
      hasSameText(before.attributes, attributes)
        ? before
        : Object.freeze({ ...edge, attributes, label, data })
    lines.set(edge.key, line)
    return line
  }
  for (const item of order) {
    if ('line' in item) {
      const { lines: parts, edges: members, amount } = item
      const line = parts.length > 1 ? joinLines(parts) : item.line
      add(
        members.length > 1 || showsEach ? restyle(line, members, amount) : line,
        parts.length > 1
          ? joinEntries(parts.map(({ key }) => standsFor.get(key)!))
          : standsFor.get(line.key)!
      )
      continue
    }
    if (!('first' in item)) {
      add(item, standsFor.get(item.key)!)
      continue
    }
    const { first, direction, value, amount, from: start, to: end } = item
    if (item.edges.length < rules.minEdges) {
      for (const edge of item.edges)
        addSource(
          edge,
          showsEach
            ? restyle(edge, [edge], readAmount(edge, rules.amount), value)
            : edge
        )
      continue
    }
    const id = (item.id ||= JSON.stringify([
      'graphora',
      'merged-edge',
      start,
      end,
      direction,
      ...(value === undefined ? [] : [value])
    ]))
    const isOpen = open.has(id)
    const old = last?.merged.get(id)
    const bundle: GraphMergedEdge<E> =
      old?.isOpen === isOpen &&
      old.amount === amount &&
      isSameList(old.edges, item.edges)
        ? old
        : Object.freeze({
            id,
            edges: Object.freeze(item.edges),
            amount,
            ...(value !== undefined && { value }),
            isOpen
          })
    merged.set(id, bundle)
    if (isOpen) {
      for (const edge of item.edges) addSource(edge)
      continue
    }
    const label =
      rules.label === false
        ? undefined
        : rules.label
          ? rules.label(bundle)
          : countedLabel(item.edges)
    const data = rules.data?.(bundle)
    const width = rules.showAmount
      ? lineWidth(amount, most, isCount)
      : undefined
    const before = last?.lines.get(id)
    const { isTurned, isBoth, directed } = directionOf(item.edges, start)
    const [from, to] = isTurned ? [end, start] : [start, end]
    const idOf = (key: string) =>
      first.sourceKey === key ? first.source : first.target
    const styled =
      width === undefined ? Object.freeze({}) : withWidth({}, width)
    const attributes = isBoth ? withArrowheads(styled) : styled
    const line: GraphEdge<E> =
      before &&
      before.label === label &&
      before.sourceKey === from &&
      before.directed === directed &&
      hasSameFields(before.data, data) &&
      hasSameText(before.attributes, attributes)
        ? before
        : Object.freeze({
            id,
            key: id,
            source: idOf(from),
            target: idOf(to),
            sourceKey: from,
            targetKey: to,
            directed,
            generatedId: false,
            index: output.length,
            attributes,
            ...(label !== undefined && { label }),
            ...(data !== undefined && { data })
          })
    lines.set(id, line)
    const entry = known.get(id)
    add(
      line,
      entry?.kind === 'aggregate' && old === bundle
        ? entry
        : Object.freeze({
            kind: 'aggregate',
            visibleKey: id,
            sourceNodeKeys: Object.freeze([]) as readonly [],
            sourceEdgeKeys: Object.freeze(item.edges.map(({ key }) => key))
          })
    )
  }

  const isSame =
    hasSameNodes &&
    isSameList(last.edges, output) &&
    isSameList(last.provenance.edges, entries)
  return {
    merging,
    from,
    edges: isSame ? last.edges : Object.freeze(output),
    provenance:
      isSame && last.from.provenance?.nodes === provenance?.nodes
        ? last.provenance
        : Object.freeze({
            nodes:
              provenance?.nodes ??
              Object.freeze(nodes.map(({ key }) => sourceNodeProvenance(key))),
            edges: Object.freeze(entries)
          }),
    merged:
      last?.merged.size === merged.size &&
      [...merged].every(([id, bundle]) => last.merged.get(id) === bundle)
        ? last.merged
        : merged,
    lines,
    hasLines: merged.size + lines.size > 0,
    sorted
  }
}
