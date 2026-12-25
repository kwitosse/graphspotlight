import type { GraphEdge, GraphNode } from '@graphspotlight/core'

/** A date, or any number that grows with time, such as a year or a step. */
export type GraphTime = number | Date

/** `from` is included, `to` is not. Leave one out for an open end. */
export interface GraphTimeSpan {
  readonly from?: GraphTime | null
  readonly to?: GraphTime | null
}

/**
 * When an item exists: the moment it appears, a span, or several spans. Null
 * and undefined mean that nothing is known.
 */
export type GraphItemTime =
  GraphTime | GraphTimeSpan | readonly GraphTimeSpan[] | null | undefined

export interface GraphTimeSource<NodeData = unknown, EdgeData = unknown> {
  /**
   * When a node exists. Without it, or without a value, a node exists as long
   * as one of its edges that has a time.
   */
  readonly nodeTime?: (node: GraphNode<NodeData>) => GraphItemTime
  /**
   * When an edge exists. It never shows without both of its nodes. Without a
   * value, it exists as long as both nodes do.
   */
  readonly edgeTime?: (edge: GraphEdge<EdgeData>) => GraphItemTime
}

/** Start and end, start and end. Null for an item that always exists. */
type Spans = readonly number[] | null

export interface GraphTimes {
  readonly nodes: ReadonlyMap<string, Spans>
  readonly edges: ReadonlyMap<string, Spans>
  /** Every moment at which something appears or disappears, in order. */
  readonly moments: readonly number[]
  readonly dates: boolean
}

/** Larger numbers are milliseconds since 1970. As a year or step they are rare. */
const SMALLEST_TIMESTAMP = 1e11

export function readGraphTimes<NodeData, EdgeData>(
  { nodeTime, edgeTime }: GraphTimeSource<NodeData, EdgeData>,
  graphNodes: readonly GraphNode<NodeData>[],
  graphEdges: readonly GraphEdge<EdgeData>[]
): GraphTimes {
  let dates = false
  const moments: number[] = []
  const read = (value: GraphItemTime, type: string, id: unknown): Spans => {
    if (value === null || value === undefined) return null
    const number = (time: GraphTime | null | undefined, open: number) => {
      if (time === null || time === undefined) return open
      const result = time instanceof Date ? time.getTime() : time
      if (typeof result !== 'number' || !Number.isFinite(result))
        throw new TypeError(
          `The time of ${type} ${JSON.stringify(id)} is not a valid number or Date.`
        )
      dates ||= time instanceof Date
      moments.push(result)
      return result
    }
    const spans =
      typeof value === 'object' && !(value instanceof Date)
        ? Array.isArray(value)
          ? (value as readonly GraphTimeSpan[])
          : [value as GraphTimeSpan]
        : [{ from: value }]
    return spans.flatMap(({ from, to }) => [
      number(from, -Infinity),
      number(to, Infinity)
    ])
  }

  const edges = new Map<string, Spans>()
  const fromEdges = new Map<string, number[]>()
  for (const edge of edgeTime ? graphEdges : []) {
    const spans = read(edgeTime!(edge), 'edge', edge.id)
    edges.set(edge.key, spans)
    for (const key of spans ? [edge.sourceKey, edge.targetKey] : []) {
      const list = fromEdges.get(key)
      if (list) list.push(...spans!)
      else fromEdges.set(key, [...spans!])
    }
  }
  const nodes = new Map<string, Spans>()
  for (const node of graphNodes)
    nodes.set(
      node.key,
      read(nodeTime?.(node), 'node', node.id) ?? fromEdges.get(node.key) ?? null
    )

  moments.sort((a, b) => a - b)
  return {
    nodes,
    edges,
    moments,
    dates: dates || (moments[0] ?? 0) >= SMALLEST_TIMESTAMP
  }
}

export function existsAt(spans: Spans | undefined, time: number): boolean {
  if (!spans) return true
  for (let i = 0; i < spans.length; i += 2)
    if (spans[i] <= time && time < spans[i + 1]) return true
  return false
}

export function sameTimes(a: GraphTimes, b: GraphTimes): boolean {
  const same = (
    left: ReadonlyMap<string, Spans>,
    right: ReadonlyMap<string, Spans>
  ) => {
    if (left.size !== right.size) return false
    for (const [key, spans] of right) {
      const old = left.get(key)
      if (
        old === undefined ||
        old?.length !== spans?.length ||
        !(spans?.every((time, index) => time === old?.[index]) ?? true)
      )
        return false
    }
    return true
  }
  return a.dates === b.dates && same(a.nodes, b.nodes) && same(a.edges, b.edges)
}

/** How many moments are not later than `time`. */
export function momentsUntil(moments: readonly number[], time: number): number {
  let low = 0
  let high = moments.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (moments[middle] <= time) low = middle + 1
    else high = middle
  }
  return low
}

/** Shows years and steps as they are, and dates as precisely as the range. */
export function createTimeFormat(
  { moments, dates }: GraphTimes,
  [start, end]: readonly [number, number]
): (time: number) => string {
  const day = 86_400_000
  if (!dates) {
    const digits =
      moments.every(Number.isInteger) || end - start > 100
        ? 0
        : end - start > 1
          ? 1
          : 3
    return (time) =>
      digits === 0 ? String(Math.floor(time)) : time.toFixed(digits)
  }
  const format = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    ...(end - start < 3 * day && { timeStyle: 'short' }),
    // Days without a time of day are UTC, and must not shift to the day before.
    ...(moments.every((time) => time % day === 0) && { timeZone: 'UTC' })
  })
  return (time) => format.format(time)
}
