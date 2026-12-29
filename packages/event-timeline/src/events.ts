import type { GraphEdge } from '@graphspotlight/core'
import type {
  GraphItemTime,
  GraphTime,
  GraphTimeSpan,
  GraphViewSnapshot
} from '@graphspotlight/engine'

/** Larger numbers are milliseconds since 1970. As a year or step they are rare. */
const SMALLEST_TIMESTAMP = 1e11
const DAY = 86_400_000

/** When each edge happens, in the order of the edges. */
export interface EventTimes {
  /** Place of the edge, start and end of each event, one after the other. */
  readonly values: readonly number[]
  readonly dates: boolean
}

/** The events of the edges on screen, in the order of time. */
export interface Events<EdgeData = unknown> {
  readonly count: number
  readonly starts: Float64Array
  /** The same as the start for an event that is only a moment. */
  readonly ends: Float64Array
  /** Places of both nodes in the view. */
  readonly sources: Int32Array
  readonly targets: Int32Array
  /** Place of the edge in the view, or -1 for one inside a closed group. */
  readonly lines: Int32Array
  readonly records: readonly GraphEdge<EdgeData>[]
  /** No event is longer. */
  readonly longest: number
  readonly dates: boolean
  /** Every event starts and ends at midnight UTC, so only the day is known. */
  readonly days: boolean
}

type EdgeTime<EdgeData> = (edge: GraphEdge<EdgeData>) => GraphItemTime

const ISO_DATE = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d.*)?$/
const parseDate = (value: unknown): number => {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number')
    return value >= SMALLEST_TIMESTAMP ? value : NaN
  return typeof value === 'string' && ISO_DATE.test(value)
    ? Date.parse(value)
    : NaN
}

/**
 * Finds the field with the date in the data of the edges, for an app that names
 * none: the one that most edges have.
 */
function findTimeField(edges: readonly GraphEdge[]): string | null {
  const counts = new Map<string, number>()
  const every = Math.ceil(edges.length / 1000)
  for (let place = 0; place < edges.length; place += every) {
    const { data } = edges[place]!
    if (typeof data !== 'object' || data === null) continue
    for (const [name, value] of Object.entries(data))
      if (!Number.isNaN(parseDate(value)))
        counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  let best: string | null = null
  for (const [name, count] of counts)
    if (best === null || count > counts.get(best)!) best = name
  return best
}

export function readTimes<EdgeData>(
  edges: readonly GraphEdge<EdgeData>[],
  edgeTime: EdgeTime<EdgeData> | undefined
): EventTimes {
  const field = edgeTime ? null : findTimeField(edges)
  const read: EdgeTime<EdgeData> =
    edgeTime ??
    ((edge) => {
      const data = edge.data as Record<string, unknown> | null | undefined
      const time = field === null ? NaN : parseDate(data?.[field])
      return Number.isNaN(time) ? null : new Date(time)
    })
  const values: number[] = []
  let dates = false
  let latest = -Infinity
  const toNumber = (time: GraphTime, edge: GraphEdge): number => {
    const result = time instanceof Date ? time.getTime() : time
    if (typeof result !== 'number' || !Number.isFinite(result))
      throw new TypeError(
        `The time of edge ${JSON.stringify(edge.id)} is not a valid number or Date.` +
          (typeof time === 'string' ? ' Pass new Date(text) for a text.' : '')
      )
    dates ||= time instanceof Date
    latest = Math.max(latest, result)
    return result
  }
  const add = (
    place: number,
    part: GraphTime | GraphTimeSpan,
    edge: GraphEdge
  ) => {
    if (typeof part === 'object' && !(part instanceof Date)) {
      const { from, to } = part
      // With an open end, only the other end is something that happens.
      const start = from ?? to
      if (start === null || start === undefined) return
      const first = toNumber(start, edge)
      const last = toNumber(to ?? start, edge)
      values.push(place, Math.min(first, last), Math.max(first, last))
    } else {
      const moment = toNumber(part, edge)
      values.push(place, moment, moment)
    }
  }
  edges.forEach((edge, place) => {
    const time = read(edge)
    if (time === null || time === undefined) return
    if (Array.isArray(time))
      for (const part of time as readonly (GraphTime | GraphTimeSpan)[])
        add(place, part, edge)
    else add(place, time as GraphTime | GraphTimeSpan, edge)
  })
  return { values, dates: dates || latest >= SMALLEST_TIMESTAMP }
}

export const sameTimes = (a: EventTimes, b: EventTimes): boolean =>
  a.dates === b.dates &&
  a.values.length === b.values.length &&
  a.values.every((value, index) => value === b.values[index])

/** Leaves out the events of edges that the graph does not show clearly. */
export function readEvents<NodeData, EdgeData>(
  edges: readonly GraphEdge<EdgeData>[],
  { values, dates }: EventTimes,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  isClear: (type: 'node' | 'edge', key: string) => boolean
): Events<EdgeData> {
  const nodePlaces = new Map<string, number>()
  const linePlaces = new Map<string, number>()
  view.provenance.nodes.forEach((item, place) => {
    if (!isClear('node', item.visibleKey)) return
    for (const key of item.sourceNodeKeys) nodePlaces.set(key, place)
    for (const key of item.sourceEdgeKeys) linePlaces.set(key, -1)
  })
  // Without filters and closed groups, every edge stands for itself. Asking for
  // the edges behind each of them would take most of the time.
  const isPlain =
    view.edges.length === edges.length &&
    view.edges.every((edge, place) => edge === edges[place])
  if (!isPlain)
    view.provenance.edges.forEach((item, place) => {
      if (!isClear('edge', item.visibleKey)) return
      for (const key of item.sourceEdgeKeys) linePlaces.set(key, place)
    })

  const found: number[] = []
  const foundLines: number[] = []
  const foundEnds: number[] = []
  let isSorted = true
  for (let at = 0; at < values.length; at += 3) {
    const { key, sourceKey, targetKey } = edges[values[at]!]!
    const place = values[at]!
    const line = !isPlain
      ? linePlaces.get(key)
      : isClear('edge', key)
        ? place
        : undefined
    const source = nodePlaces.get(sourceKey)
    const target = nodePlaces.get(targetKey)
    if (line === undefined || source === undefined || target === undefined)
      continue
    isSorted &&= !(values[at + 1]! < values[found.at(-1)! + 1]!)
    found.push(at)
    foundLines.push(line)
    foundEnds.push(source, target)
  }
  const count = found.length
  const order = Uint32Array.from(found, (_, index) => index)
  if (!isSorted) {
    const keys = Float64Array.from(found, (at) => values[at + 1]!)
    order.sort((a, b) => keys[a]! - keys[b]! || a - b)
  }

  const starts = new Float64Array(count)
  const ends = new Float64Array(count)
  const sources = new Int32Array(count)
  const targets = new Int32Array(count)
  const lines = new Int32Array(count)
  let longest = 0
  let days = dates
  const records = Array.from(order, (own, index) => {
    const at = found[own]!
    const start = values[at + 1]!
    const end = values[at + 2]!
    starts[index] = start
    ends[index] = end
    sources[index] = foundEnds[2 * own]!
    targets[index] = foundEnds[2 * own + 1]!
    lines[index] = foundLines[own]!
    longest = Math.max(longest, end - start)
    days &&= start % DAY === 0 && end % DAY === 0
    return edges[values[at]!]!
  })
  return {
    count,
    starts,
    ends,
    sources,
    targets,
    lines,
    records,
    longest,
    dates,
    days
  }
}

/** The first event that starts at `time` or later. */
export function firstFrom(starts: Float64Array, time: number): number {
  let low = 0
  let high = starts.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (starts[middle]! < time) low = middle + 1
    else high = middle
  }
  return low
}
