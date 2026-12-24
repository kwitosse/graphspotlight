import type { Run } from './run'

/** Each moment gets at least this long, so that nothing happens at once. */
const SHORTEST = 130
const LONGEST = 1500
/** A long session still plays in about two minutes. */
const MAX_LENGTH = 120_000
/** The finished graph stays a moment before playback ends. */
const TAIL = 1200

/**
 * Agents wait a lot. Playback keeps the order and the feel of the real times
 * but shortens every pause, so a run of an hour takes two minutes to watch.
 */
export interface Timeline {
  /** Playback length in milliseconds. */
  length: number
  /** When each step appears and ends, in playback time. */
  start: readonly number[]
  end: readonly number[]
  /** Time in the real run at a moment of the playback. */
  realTime(at: number): number
  /** How many steps have started. */
  started(at: number): number
  /** How many steps are over. */
  ended(at: number): number
}

export function createTimeline(run: Run): Timeline {
  const events = run.steps
    .flatMap((step, index) => [
      { time: step.start, index, isStart: true },
      { time: step.end, index, isStart: false }
    ])
    // At the same moment, a step ends before the next one starts. A step
    // never ends before its own start.
    .sort(
      (a, b) =>
        a.time - b.time ||
        (a.index === b.index
          ? Number(b.isStart) - Number(a.isStart)
          : Number(a.isStart) - Number(b.isStart) || a.index - b.index)
    )
  const start = run.steps.map(() => 0)
  const end = run.steps.map(() => 0)
  const real = [0]
  const played = [0]
  // The first step is there from the start.
  let at = -SHORTEST
  let time = 0
  for (const event of events) {
    const step = run.steps[event.index]!
    const instant = step.start === step.end
    if (event.isStart || !instant)
      at += Math.min(LONGEST, SHORTEST + (event.time - time) * 0.25)
    time = event.time
    ;(event.isStart ? start : end)[event.index] = at
    real.push(time)
    played.push(at)
  }
  // People need time to read the task and the messages.
  const scale = Math.min(1, MAX_LENGTH / Math.max(1, at))
  const scaled = (values: number[]) => values.map((value) => value * scale)
  const starts = scaled(start)
  const moments = scaled(played)
  const ends = scaled(end).map((value, index) =>
    Math.max(value, starts[index]!)
  )
  const sortedEnds = ends.toSorted((a, b) => a - b)
  return {
    length: at * scale + TAIL,
    start: starts,
    end: ends,
    realTime(moment) {
      const next = upperBound(moments, moment)
      if (next === 0) return 0
      if (next >= moments.length) return real.at(-1)!
      const from = moments[next - 1]!
      const share = (moment - from) / (moments[next]! - from)
      return real[next - 1]! + share * (real[next]! - real[next - 1]!)
    },
    started: (moment) => upperBound(starts, moment),
    ended: (moment) => upperBound(sortedEnds, moment)
  }
}

/** The index of the first value above `limit` in a sorted list. */
function upperBound(values: readonly number[], limit: number): number {
  let low = 0
  let high = values.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (values[middle]! <= limit) low = middle + 1
    else high = middle
  }
  return low
}
