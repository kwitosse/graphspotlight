import type { GeoAnchorBinding, GeoAnchorLimits } from './anchors.js'
import { MERCATOR_LATITUDE_LIMIT } from './anchors.js'
import {
  GeoAdapterError,
  type GeoCoordinate,
  type GeoPresentationLimits
} from './maplibre-types.js'
import { presentationBudgets } from './maplibre-presentation.js'
export function ownRecord(
  input: unknown,
  allowed: readonly string[]
): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    throw new GeoAdapterError('options', 'Expected a plain own-data record.')
  const out = Object.create(null) as Record<string, unknown>
  for (const key of Reflect.ownKeys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)!
    if (typeof key !== 'string' || !allowed.includes(key))
      throw new GeoAdapterError(
        'options',
        `Unknown option ${JSON.stringify(String(key))}. Allowed: ${allowed.join(', ')}.`
      )
    if (!Object.hasOwn(descriptor, 'value'))
      throw new GeoAdapterError(
        'options',
        `The option ${JSON.stringify(key)} must be a plain value, without an accessor.`
      )
    out[key] = descriptor.value
  }
  return out
}
export function bindingConfig<N>(
  input: GeoAnchorBinding<N>
): GeoAnchorBinding<N> {
  const value = ownRecord(input, ['id', 'read'])
  if (
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    value.id.length > 1024 ||
    typeof value.read !== 'function'
  )
    throw new GeoAdapterError(
      'options',
      'A bounded binding ID and pure reader are required.'
    )
  return Object.freeze({
    id: value.id,
    read: value.read as GeoAnchorBinding<N>['read']
  })
}
const anchorBudgets = {
  maxNodes: [20000, 100000],
  maxEdges: [100000, 250000],
  maxDiagnosticItems: [100, 1000],
  maxIdentityUnits: [1048576, 8388608]
} as const
function budgets<T extends object>(
  input: T | undefined,
  limits: Readonly<Record<string, readonly [number, number]>>
): Required<T> {
  const raw = ownRecord(input === undefined ? {} : input, Object.keys(limits)),
    out = Object.create(null) as Record<string, number>
  for (const [name, [usual, most]] of Object.entries(limits)) {
    const value = raw[name] === undefined ? usual : raw[name]
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > most
    )
      throw new GeoAdapterError(
        'options',
        'Work limit exceeds its hard ceiling.'
      )
    out[name] = value
  }
  return Object.freeze(out) as Required<T>
}
export const anchorConfig = (input: GeoAnchorLimits | undefined) =>
  budgets(input, anchorBudgets)
export const presentationConfig = (input: GeoPresentationLimits | undefined) =>
  budgets(input, presentationBudgets)
export function layerConfig(
  input: readonly string[] | undefined
): ReadonlySet<string> {
  if (input === undefined) return new Set()
  if (!Array.isArray(input) || input.length > 256)
    throw new GeoAdapterError(
      'options',
      'At most256 explicit Geo layer IDs are allowed.'
    )
  const out = new Set<string>()
  for (let i = 0; i < input.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(i)),
      id = descriptor?.value
    if (
      !descriptor ||
      !Object.hasOwn(descriptor, 'value') ||
      typeof id !== 'string' ||
      !id.trim() ||
      id.length > 1024 ||
      out.has(id)
    )
      throw new GeoAdapterError(
        'options',
        'Geo layer IDs must be distinct own bounded strings.'
      )
    out.add(id)
  }
  return out
}
export function coordinate(input: unknown, mercator = true): GeoCoordinate {
  const point = ownRecord(input, ['longitude', 'latitude']),
    lng = point.longitude,
    lat = point.latitude
  if (
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    Math.abs(lng) > 180 ||
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90
  )
    throw new GeoAdapterError(
      'input',
      'Finite WGS84 longitude/latitude required.'
    )
  if (mercator && Math.abs(lat) > MERCATOR_LATITUDE_LIMIT)
    throw new GeoAdapterError('unsupported', 'mercator-latitude')
  return Object.freeze({ longitude: lng, latitude: lat })
}
