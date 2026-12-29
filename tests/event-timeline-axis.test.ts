import { describe, expect, it } from 'vitest'

import {
  bucketSize,
  layOutMarks
} from '../packages/event-timeline/src/marks.js'
import { shortNumber } from '../packages/event-timeline/src/paint.js'
import { createTicks } from '../packages/event-timeline/src/ticks.js'
import type { Events } from '../packages/event-timeline/src/events.js'

const at = (text: string) => Date.parse(text)
const DAY = 86_400_000

describe('ticks of the event timeline', () => {
  const ticks = (start: string, end: string, width = 800) => {
    const [from, to] = [at(start), at(end)]
    return createTicks(from, to, (84 / width) * (to - from), true, true)
  }

  it('follows the calendar from years down to thousandths of a second', () => {
    const cases: readonly (readonly [string, string, string, string])[] = [
      ['1990-05-01', '2026-02-01', '1995', '2000'],
      ['2024-11-10', '2025-06-20', 'Dec', '2025'],
      ['2025-01-05', '2025-02-20', 'Jan 6', 'Jan 11'],
      ['2025-03-03T05:00Z', '2025-03-04T07:00Z', '06:00 AM', '09:00 AM'],
      ['2025-03-03T05:00Z', '2025-03-03T05:01Z', '05:00:00 AM', '05:00:10 AM'],
      [
        '2025-03-03T05:00:00.000Z',
        '2025-03-03T05:00:00.900Z',
        '00:00.000',
        '00:00.100'
      ]
    ]
    for (const [start, end, first, second] of cases) {
      const found = ticks(start, end)
      expect(found.slice(0, 2).map(({ text }) => text)).toEqual([first, second])
      expect(found.length).toBeGreaterThan(3)
      expect(found.length).toBeLessThan(12)
    }
  })

  it('keeps the distance at the end of a month', () => {
    for (const width of [300, 500, 800, 1300]) {
      const found = ticks('2025-01-20', '2025-04-20', width)
      const least = (84 / width) * 90 * DAY
      for (let index = 1; index < found.length; index++)
        expect(found[index]!.time - found[index - 1]!.time).toBeGreaterThan(
          least * 0.55
        )
    }
  })

  it('marks where a larger unit starts', () => {
    const found = ticks('2025-03-03T18:00Z', '2025-03-04T18:00Z')
    expect(found.filter(({ major }) => major)).toEqual([
      { time: at('2025-03-04'), text: 'Mar 4', major: true }
    ])
  })

  it('reads years before 100', () => {
    const start = Date.UTC(2000, 0) - 1950 * 365.25 * DAY
    const found = createTicks(
      start,
      start + 100 * 365.25 * DAY,
      DAY * 5000,
      true,
      true
    )
    expect(found.length).toBeGreaterThan(2)
  })

  it('counts plain numbers in round steps', () => {
    const texts = createTicks(0, 1, 0.09, false, false).map(({ text }) => text)
    expect(texts.slice(0, 4)).toEqual(['0.0', '0.1', '0.2', '0.3'])
    expect(createTicks(5, 5, 1, false, false)).toEqual([])
  })
})

describe('marks of the event timeline', () => {
  const create = (
    list: readonly (readonly [time: number, source: number, target: number])[]
  ): Events => ({
    count: list.length,
    starts: Float64Array.from(list, ([time]) => time),
    ends: Float64Array.from(list, ([time]) => time),
    sources: Int32Array.from(list, ([, source]) => source),
    targets: Int32Array.from(list, ([, , target]) => target),
    lines: Int32Array.from(list, (_, index) => index),
    records: [],
    longest: 0,
    dates: false,
    days: false
  })
  const layOut = (
    events: Events,
    start: number,
    end: number,
    isActive: ((index: number) => boolean) | null = null
  ) =>
    layOutMarks(
      events,
      Int32Array.from([0, 1, 2]),
      3,
      () => true,
      { start, end },
      800,
      isActive
    )
  const crowd = create(
    Array.from({ length: 40 }, (_, index) => [
      500 + index / 100,
      0,
      index % 2 ? 1 : 2
    ])
  )

  it('joins a crowd to one number per row, and opens it in a zoom', () => {
    const far = layOut(crowd, 0, 1000)
    expect(far.singles).toEqual([])
    expect(far.bubbles.map(({ row, count }) => [row, count])).toEqual([
      [0, 40],
      [1, 20],
      [2, 20]
    ])
    expect(far.links).toEqual([
      { x: far.bubbles[0]!.x, from: 0, to: 2, active: false }
    ])
    const near = layOut(crowd, 499.99, 500.41)
    expect(near.bubbles).toEqual([])
    expect(near.singles).toHaveLength(40)
  })

  it('counts every event once in every zoom', () => {
    const list = Array.from(
      { length: 500 },
      (_, index) => [(index * 7919) % 1000, index % 3, (index + 1) % 3] as const
    ).sort((a, b) => a[0] - b[0])
    const events = create(list)
    for (const end of [1000, 600, 300, 90, 10]) {
      const { singles, bubbles } = layOut(events, 0, end)
      const ends =
        2 * singles.length + bubbles.reduce((sum, { count }) => sum + count, 0)
      // A bucket at the edge also holds events shortly after it.
      const size = bucketSize({ start: 0, end }, 800)
      const limit = (Math.floor(end / size) + 1) * size
      const least = list.filter(([time]) => time <= end - size).length
      const most = list.filter(([time]) => time < limit).length
      expect(ends).toBeGreaterThanOrEqual(2 * least)
      expect(ends).toBeLessThanOrEqual(2 * most)
    }
  })

  it('keeps numbers in place while people move along the axis', () => {
    const times = (start: number) =>
      layOut(crowd, start, start + 1000).bubbles.map(
        ({ x, count }) => [Math.round(start + (x / 800) * 1000), count] as const
      )
    expect(times(13)).toEqual(times(0))
    expect(times(200)).toEqual(times(0))
  })

  it('takes single events of a selection out of a crowd', () => {
    const { singles, bubbles } = layOut(crowd, 0, 1000, (index) => index === 3)
    expect(singles.map(({ index, active }) => [index, active])).toEqual([
      [3, true]
    ])
    expect(bubbles.every(({ active }) => active === 0)).toBe(true)
  })

  it('shortens large numbers', () => {
    expect([999, 1000, 1234, 12_345, 999_700].map(shortNumber)).toEqual([
      '999',
      '1k',
      '1.2k',
      '12k',
      '1M'
    ])
  })
})
