import { firstFrom, type Events } from './events.js'

/** Narrower than this, events would touch each other. */
const MIN_BUCKET = 28
/** Each event with a line of its own needs this much room. */
const SINGLE_WIDTH = 8
/** Between two events of almost the same moment. */
const SINGLE_GAP = 7
/** Long events that started before the axis. More would only be a wall. */
const MOST_CARRIED = 400

export interface TimeRange {
  readonly start: number
  readonly end: number
}

/** One event with a line of its own. */
export interface Single {
  readonly x: number
  readonly index: number
  readonly source: number
  readonly target: number
  readonly active: boolean
}
/** Several events of one row, drawn as a number. */
export interface Bubble {
  readonly x: number
  readonly row: number
  readonly count: number
  /** How many of them the selection or the pointer brings out. */
  readonly active: number
  /** The events of the bucket, also those of other rows. */
  readonly from: number
  readonly to: number
}
/** Rows that events of a bucket connect. */
export interface Link {
  readonly x: number
  readonly from: number
  readonly to: number
  readonly active: boolean
}
export interface Marks {
  readonly singles: readonly Single[]
  readonly bubbles: readonly Bubble[]
  readonly links: readonly Link[]
}

/** A part of the time that is drawn together. */
export interface Bucket {
  readonly from: number
  readonly to: number
  readonly center: number
  readonly dense: boolean
}

/**
 * The parts double in length instead of growing with every step of a zoom, and
 * they do not depend on where the axis starts. So numbers stay in their places
 * while people move along the axis.
 */
export const bucketSize = ({ start, end }: TimeRange, width: number): number =>
  2 ** Math.ceil(Math.log2((MIN_BUCKET * (end - start)) / Math.max(1, width)))

/** How many events of a bucket have room for lines of their own. */
export const mostSingles = (
  size: number,
  { start, end }: TimeRange,
  width: number
): number => Math.floor((size * width) / (end - start) / SINGLE_WIDTH)

export function* readBuckets(
  { starts }: Events,
  { start, end }: TimeRange,
  size: number,
  most: number
): Generator<Bucket> {
  let from = firstFrom(starts, Math.floor(start / size) * size)
  while (from < starts.length && starts[from]! <= end) {
    const place = Math.floor(starts[from]! / size)
    let to = from + 1
    // Most buckets are short, or the search would take longer than counting.
    while (
      to < starts.length &&
      to - from <= 32 &&
      starts[to]! < (place + 1) * size
    )
      to++
    if (to - from > 32) to = Math.max(to, firstFrom(starts, (place + 1) * size))
    yield {
      from,
      to,
      center: (place + 0.5) * size,
      dense: to - from > most
    }
    from = to
  }
}

/** What to draw for the rows in sight. */
export function layOutMarks(
  events: Events,
  /** Row of each node of the view. */
  rowOf: Int32Array,
  rowCount: number,
  isInSight: (row: number) => boolean,
  range: TimeRange,
  width: number,
  isActive: ((index: number) => boolean) | null
): Marks {
  const singles: Single[] = []
  const bubbles: Bubble[] = []
  const links: Link[] = []
  const { starts, ends, sources, targets, longest } = events
  const scale = width / (range.end - range.start)
  const toX = (time: number) => (time - range.start) * scale
  const size = bucketSize(range, width)
  const most = mostSingles(size, range, width)
  let lastX = -Infinity
  const addSingle = (index: number, active: boolean) => {
    const x = Math.max(toX(starts[index]!), lastX + SINGLE_GAP)
    lastX = x
    singles.push({
      x,
      index,
      source: rowOf[sources[index]!]!,
      target: rowOf[targets[index]!]!,
      active
    })
  }

  if (longest > 0) {
    const first = firstFrom(starts, Math.floor(range.start / size) * size)
    for (
      let index = firstFrom(starts, range.start - longest);
      index < first && singles.length < MOST_CARRIED;
      index++
    )
      if (ends[index]! >= range.start) {
        lastX = -Infinity
        addSingle(index, isActive?.(index) ?? false)
      }
    lastX = -Infinity
  }

  const counts = new Uint32Array(rowCount)
  const activeCounts = new Uint32Array(rowCount)
  // How many lines begin or end at a row, to know which rows they pass.
  const steps = new Int32Array(rowCount + 1)
  const activeSteps = new Int32Array(rowCount + 1)
  const addLinks = (changes: Int32Array, x: number, active: boolean) => {
    let depth = 0
    let from = 0
    for (let row = 0; row < rowCount; row++) {
      const next = depth + changes[row]!
      if (depth === 0 && next > 0) from = row
      if (depth > 0 && next === 0) links.push({ x, from, to: row, active })
      depth = next
    }
    changes.fill(0)
  }

  for (const { from, to, center, dense } of readBuckets(
    events,
    range,
    size,
    most
  )) {
    if (!dense) {
      for (let index = from; index < to; index++)
        addSingle(index, isActive?.(index) ?? false)
      continue
    }
    let activeTotal = 0
    if (isActive)
      for (let index = from; index < to; index++)
        if (isActive(index)) activeTotal++
    const showsActive = activeTotal > 0 && activeTotal <= most
    for (let index = from; index < to; index++) {
      const source = rowOf[sources[index]!]!
      const target = rowOf[targets[index]!]!
      const active = activeTotal > 0 && isActive!(index)
      counts[source]!++
      if (target !== source) counts[target]!++
      const low = Math.min(source, target)
      const high = Math.max(source, target)
      steps[low]!++
      steps[high]!--
      if (!active) continue
      if (showsActive) {
        addSingle(index, true)
        continue
      }
      activeCounts[source]!++
      if (target !== source) activeCounts[target]!++
      activeSteps[low]!++
      activeSteps[high]!--
    }
    const x = toX(center)
    addLinks(steps, x, false)
    if (activeTotal > most) addLinks(activeSteps, x, true)
    for (let row = 0; row < rowCount; row++) {
      if (counts[row]! > 0 && isInSight(row))
        bubbles.push({
          x,
          row,
          count: counts[row]!,
          active: activeCounts[row]!,
          from,
          to
        })
    }
    counts.fill(0)
    activeCounts.fill(0)
  }
  return { singles, bubbles, links }
}

/** The marks of one row over the whole time, for the keyboard. */
export function marksOfRow(
  events: Events,
  rowOf: Int32Array,
  row: number,
  size: number,
  most: number
): readonly (readonly number[])[] {
  const found: number[][] = []
  const everything = { start: events.starts[0] ?? 0, end: Infinity }
  for (const { from, to, dense } of readBuckets(
    events,
    everything,
    size,
    most
  )) {
    const own: number[] = []
    for (let index = from; index < to; index++)
      if (
        rowOf[events.sources[index]!] === row ||
        rowOf[events.targets[index]!] === row
      )
        own.push(index)
    if (own.length === 0) continue
    if (dense) found.push(own)
    else found.push(...own.map((index) => [index]))
  }
  return found
}
