import type { Neo4jValue } from './types.js'

export type Fields = Readonly<Record<string, unknown>>

export function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null
}

/** Typed JSON of the Query API wraps every value as `{ $type, _value }`. */
export function isTyped(
  value: unknown
): value is { readonly $type: string; readonly _value: unknown } {
  return isObject(value) && typeof value.$type === 'string' && '_value' in value
}

/**
 * Converts one value from a result to plain JSON data, for example a `count(*)`
 * column. Integers become numbers while that is exact and text otherwise.
 * Temporal values become ISO 8601 text and points `{ srid, x, y, z }`.
 */
export function neo4jValue(value: unknown): Neo4jValue {
  switch (typeof value) {
    case 'string':
    case 'boolean':
    case 'number':
      return value
    case 'bigint':
      return exactNumber(value)
    case 'object':
      break
    default:
      return null
  }
  if (value === null) return null
  if (Array.isArray(value)) return value.map(neo4jValue)
  if (ArrayBuffer.isView(value))
    return value instanceof DataView
      ? null
      : Array.from(value as unknown as ArrayLike<unknown>, neo4jValue)
  if (isTyped(value)) return typedValue(value.$type, value._value)
  const fields = value as Fields
  if (isInteger(fields)) return exactNumber(integerBits(fields))
  if (isObject(fields._typedArray) && typeof fields._type === 'string')
    return neo4jValue(fields._typedArray) // Vector of the driver
  if (typeof fields.srid !== 'undefined' && 'x' in fields && 'y' in fields)
    return point(fields)
  const temporal = temporalText(fields)
  if (temporal !== undefined) return temporal
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value.toISOString()
  // Other driver classes, such as UUID, know how to print themselves.
  if (!isPlain(value)) return String(value)
  return Object.fromEntries(
    Object.entries(fields).map(([key, item]) => [key, neo4jValue(item)])
  )
}

export function toProperties(value: unknown): Record<string, Neo4jValue> {
  if (!isObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, neo4jValue(item)])
  )
}

function isPlain(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === null || Object.getPrototypeOf(prototype) === null
}

/** The driver's Integer class, or the same after `JSON.stringify`. */
function isInteger(value: Fields): boolean {
  return (
    typeof value.low === 'number' &&
    typeof value.high === 'number' &&
    Object.keys(value).length === 2
  )
}

function integerBits(value: Fields): bigint {
  return (
    (BigInt(value.high as number) << 32n) |
    BigInt.asUintN(32, BigInt(value.low as number))
  )
}

function exactNumber(value: bigint): number | string {
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : String(value)
}

function typedValue(type: string, value: unknown): Neo4jValue {
  switch (type) {
    case 'Integer':
      return exactNumber(BigInt(value as string))
    case 'Float':
      return Number(value)
    case 'Map':
      return toProperties(value)
    case 'Point':
      return pointFromText(String(value))
    case 'Vector':
      return isObject(value) && Array.isArray(value.coordinates)
        ? value.coordinates.map((item) =>
            String(value.coordinatesType).startsWith('INT')
              ? exactNumber(BigInt(item as string))
              : Number(item)
          )
        : null
    default:
      return neo4jValue(value)
  }
}

function point(value: Fields): Neo4jValue {
  const result: Record<string, Neo4jValue> = {}
  for (const key of ['srid', 'x', 'y', 'z'])
    if (value[key] !== undefined && value[key] !== null)
      result[key] = neo4jValue(value[key])
  return result
}

/** "SRID=4326;POINT (12.5 41.9)" or "SRID=4979;POINT Z (12.5 41.9 20.0)" */
function pointFromText(text: string): Neo4jValue {
  const match = /^SRID=(\d+);\s*POINT\s*Z?\s*\(([^)]+)\)$/i.exec(text)
  if (!match) return text
  const [x, y, z] = match[2]!.trim().split(/\s+/).map(Number)
  return point({ srid: Number(match[1]), x, y, z })
}

const temporalKeys = [
  ['year', 'month', 'day'],
  ['hour', 'minute', 'second', 'nanosecond'],
  ['months', 'days', 'seconds', 'nanoseconds']
] as const

/** Works on the driver's classes and on what `JSON.stringify` leaves of them. */
function temporalText(value: Fields): string | undefined {
  const [date, time, duration] = temporalKeys.map((keys) => {
    const parts = keys.map((key) => value[key])
    return parts.includes(undefined)
      ? undefined
      : parts.map((part) => Number(neo4jValue(part)))
  })
  if (duration) return durationText(duration)
  if (!date && !time) return undefined
  const zone =
    typeof value.timeZoneId === 'string' ? `[${value.timeZoneId}]` : ''
  const offset =
    value.timeZoneOffsetSeconds === undefined ||
    value.timeZoneOffsetSeconds === null
      ? ''
      : offsetText(Number(neo4jValue(value.timeZoneOffsetSeconds)))
  return (
    [date && dateText(date), time && timeText(time)].filter(Boolean).join('T') +
    offset +
    zone
  )
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

function dateText(parts: number[]): string {
  const [year, month, day] = parts as [number, number, number]
  const sign = year < 0 ? '-' : year > 9999 ? '+' : ''
  return `${sign}${pad(Math.abs(year), 4)}-${pad(month)}-${pad(day)}`
}

function timeText(parts: number[]): string {
  const [hour, minute, second, nanosecond] = parts as [
    number,
    number,
    number,
    number
  ]
  return `${pad(hour)}:${pad(minute)}:${pad(second)}${fraction(nanosecond)}`
}

function fraction(nanoseconds: number): string {
  return nanoseconds === 0 ? '' : '.' + pad(nanoseconds, 9).replace(/0+$/, '')
}

function offsetText(seconds: number): string {
  if (seconds === 0) return 'Z'
  const absolute = Math.abs(seconds)
  const rest = absolute % 60
  return (
    (seconds < 0 ? '-' : '+') +
    pad(Math.floor(absolute / 3600)) +
    ':' +
    pad(Math.floor(absolute / 60) % 60) +
    (rest ? ':' + pad(rest) : '')
  )
}

function durationText(parts: number[]): string {
  const [months, days, wholeSeconds, nanoseconds] = parts as [
    number,
    number,
    number,
    number
  ]
  // -0.5 seconds arrives as -1 second plus 500,000,000 nanoseconds.
  const borrow = wholeSeconds < 0 && nanoseconds > 0
  const total = borrow ? wholeSeconds + 1 : wholeSeconds
  const seconds = total % 60
  const rest = fraction(borrow ? 1_000_000_000 - nanoseconds : nanoseconds)
  const unit = (value: number, name: string) =>
    value === 0 ? '' : `${value}${name}`
  const time =
    unit(Math.trunc(total / 3600), 'H') +
    unit(Math.trunc((total % 3600) / 60), 'M') +
    (seconds === 0 && rest === ''
      ? ''
      : `${borrow && seconds === 0 ? '-' : ''}${Math.abs(seconds) === 0 ? 0 : seconds}${rest}S`)
  const text =
    unit(Math.trunc(months / 12), 'Y') +
    unit(months % 12, 'M') +
    unit(days, 'D') +
    (time && `T${time}`)
  return `P${text || 'T0S'}`
}
