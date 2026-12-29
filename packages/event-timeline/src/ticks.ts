const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type Unit = 'ms' | 'second' | 'minute' | 'hour' | 'day' | 'month' | 'year'

export interface Tick {
  readonly time: number
  readonly text: string
  /** A larger unit starts here, such as a day between hours. */
  readonly major: boolean
}

const SIZES: readonly (readonly [Unit, number, readonly number[]])[] = [
  ['ms', 1, [1, 2, 5, 10, 20, 50, 100, 200, 500]],
  ['second', SECOND, [1, 2, 5, 10, 15, 30]],
  ['minute', MINUTE, [1, 2, 5, 10, 15, 30]],
  ['hour', HOUR, [1, 2, 3, 6, 12]],
  ['day', DAY, [1, 2, 5, 10, 15]],
  ['month', 30.4375 * DAY, [1, 2, 3, 6]]
]
const YEAR = 365.25 * DAY
const PLACE: Readonly<Record<Unit, number>> = {
  year: 0,
  month: 1,
  day: 2,
  hour: 3,
  minute: 4,
  second: 5,
  ms: 6
}

/** 1, 2 or 5 with zeros, and at least `least`. */
function roundStep(least: number): number {
  const power = 10 ** Math.floor(Math.log10(least))
  const digit = least / power
  return power * (digit <= 1 ? 1 : digit <= 2 ? 2 : digit <= 5 ? 5 : 10)
}

type Fields = [
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number
]

function toFields(time: number, utc: boolean): Fields {
  const date = new Date(time)
  return utc
    ? [
        date.getUTCFullYear(),
        date.getUTCMonth(),
        date.getUTCDate(),
        date.getUTCHours(),
        date.getUTCMinutes(),
        date.getUTCSeconds(),
        date.getUTCMilliseconds()
      ]
    : [
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        date.getHours(),
        date.getMinutes(),
        date.getSeconds(),
        date.getMilliseconds()
      ]
}

/** Works for years before 100 as well, which `new Date(year)` does not. */
function toTime(fields: Fields, utc: boolean): number {
  const [year, month, day, ...clock] = fields
  const date = new Date(0)
  if (utc) {
    date.setUTCFullYear(year, month, day)
    return date.setUTCHours(...clock)
  }
  date.setFullYear(year, month, day)
  return date.setHours(...clock)
}

const formats = new Map<string, Intl.DateTimeFormat>()
/** Creating a format takes far longer than using it. */
export function dateFormat(
  options: Intl.DateTimeFormatOptions,
  utc: boolean
): Intl.DateTimeFormat {
  const all = utc ? { ...options, timeZone: 'UTC' } : options
  const key = JSON.stringify(all)
  let format = formats.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(undefined, all)
    formats.set(key, format)
  }
  return format
}

function tickText(
  time: number,
  unit: Unit,
  utc: boolean
): { readonly text: string; readonly major: boolean } {
  const [, month, day, hour, minute, second, ms] = toFields(time, utc)
  const isMidnight = hour + minute + second + ms === 0
  const write = (options: Intl.DateTimeFormatOptions) =>
    dateFormat(options, utc).format(time)
  if (unit === 'year') return { text: write({ year: 'numeric' }), major: false }
  if (isMidnight && day === 1 && month === 0)
    return { text: write({ year: 'numeric' }), major: true }
  if (unit === 'month') return { text: write({ month: 'short' }), major: false }
  if (isMidnight)
    return {
      text: write({ day: 'numeric', month: 'short' }),
      major: unit !== 'day' || day === 1
    }
  if (unit === 'ms')
    return {
      text: write({
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 3
      }),
      major: ms === 0
    }
  return {
    text: write({
      hour: '2-digit',
      minute: '2-digit',
      ...(unit === 'second' && { second: '2-digit' })
    }),
    major: false
  }
}

/** Round moments of a calendar between `start` and `end`. */
function dateTicks(
  start: number,
  end: number,
  least: number,
  utc: boolean
): readonly Tick[] {
  let unit: Unit = 'year'
  let step = Math.max(1, roundStep(least / YEAR))
  search: for (const [name, size, steps] of SIZES)
    for (const candidate of steps)
      if (candidate * size >= least) {
        unit = name
        step = candidate
        break search
      }

  const place = PLACE[unit]
  const first = place === 1 || place === 0 ? 0 : place === 2 ? 1 : 0
  const fields = toFields(start, utc)
  for (let later = place + 1; later < 7; later++)
    fields[later] = later === 2 ? 1 : 0
  fields[place] =
    fields[place]! - ((((fields[place]! - first) % step) + step) % step)

  const ticks: Tick[] = []
  // A change of the clock can give the same moment twice.
  let before = -Infinity
  for (let count = 0; count < 1000; count++) {
    const time = toTime(fields, utc)
    if (!(time <= end)) break
    if (time >= start && time > before)
      ticks.push({ time, ...tickText(time, unit, utc) })
    before = Math.max(before, time)
    fields[place]! += step
    if (unit !== 'day') continue
    // Months differ in length, so the last days would crowd the next month.
    const [year, month, day] = fields
    const length = toFields(
      toTime([year, month + 1, 0, 0, 0, 0, 0], utc),
      utc
    )[2]
    if (day + step / 2 > length + 1 || day > length) {
      fields[1]++
      fields[2] = 1
    }
  }
  return ticks
}

/**
 * Round moments for the axis, with at least `least` between two of them. Dates
 * follow the calendar, from years down to thousandths of a second.
 */
export function createTicks(
  start: number,
  end: number,
  least: number,
  dates: boolean,
  utc: boolean,
  format?: (time: number) => string
): readonly Tick[] {
  if (!(end > start) || !(least > 0)) return []
  if (dates) {
    const ticks = dateTicks(start, end, least, utc)
    return format
      ? ticks.map((tick) => ({ ...tick, text: format(tick.time) }))
      : ticks
  }
  const step = roundStep(least)
  const digits = Math.max(0, -Math.floor(Math.log10(step)))
  const ticks: Tick[] = []
  for (let at = Math.ceil(start / step); at * step <= end; at++) {
    const time = Number((at * step).toFixed(digits))
    ticks.push({
      time,
      text: format ? format(time) : time.toFixed(digits),
      major: false
    })
  }
  return ticks
}

export interface TimeText {
  at(time: number): string
  /** One moment, or the first and the last one. */
  span(start: number, end: number): string
}

const plainText = (at: (time: number) => string): TimeText => ({
  at,
  span(start, end) {
    const [first, last] = [at(start), at(end)]
    return first === last ? first : `${first} – ${last}`
  }
})

/** Writes a moment as exactly as the events need it. */
export function createTimeText(
  times: readonly Float64Array[],
  dates: boolean,
  days: boolean,
  format?: (time: number) => string
): TimeText {
  if (format) return plainText(format)
  if (!dates) {
    const isWhole = times.every((list) => list.every(Number.isInteger))
    return plainText((time) =>
      String(isWhole ? Math.round(time) : Number(time.toPrecision(6)))
    )
  }
  const isRough = times.every((list) =>
    list.every((time) => time % 60_000 === 0)
  )
  const written = days
    ? dateFormat({ dateStyle: 'medium' }, true)
    : dateFormat(
        { dateStyle: 'medium', timeStyle: isRough ? 'short' : 'medium' },
        false
      )
  return {
    at: (time) => written.format(time),
    // Names the day only once.
    span: (start, end) => written.formatRange(start, end)
  }
}

/** Names the part of the axis in sight, as exactly as its length needs. */
export function rangeText(
  start: number,
  end: number,
  dates: boolean,
  utc: boolean,
  text: TimeText
): string {
  if (!dates) return text.span(start, end)
  const length = end - start
  const options: Intl.DateTimeFormatOptions =
    length > 3 * YEAR
      ? { year: 'numeric', month: 'short' }
      : length > 3 * DAY || utc
        ? { dateStyle: 'medium' }
        : {
            dateStyle: 'medium',
            timeStyle: length >= HOUR / 6 ? 'short' : 'medium'
          }
  return dateFormat(options, utc).formatRange(start, end)
}
