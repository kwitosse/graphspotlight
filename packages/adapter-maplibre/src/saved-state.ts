import { MERCATOR_LATITUDE_LIMIT } from './anchors.js'

/** Portable presentation only; no provider, Engine or DOM declaration dependency. */
export interface GeoSavedCamera {
  readonly center: { readonly longitude: number; readonly latitude: number }
  readonly zoom: number
  readonly padding: {
    readonly top: number
    readonly right: number
    readonly bottom: number
    readonly left: number
  }
}
export interface GeoSavedState {
  readonly version: 1
  readonly sourceScopeId: string
  readonly providerId: string
  readonly styleId: string
  readonly bindingId: string
  readonly mode: 'geo'
  readonly camera: GeoSavedCamera
}
export class GeoSavedStateError extends Error {
  constructor(
    readonly kind: 'input' | 'limit' | 'unsupported',
    message: string
  ) {
    super(message)
    this.name = 'GeoSavedStateError'
  }
}
function fail(field: string): never {
  throw new GeoSavedStateError(
    'input',
    `Invalid geographic saved state ${field}.`
  )
}
function record(
  input: unknown,
  fields: readonly string[]
): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    fail('record')
  const keys = Reflect.ownKeys(input)
  if (keys.length !== fields.length) fail('fields')
  const output: Record<string, unknown> = Object.create(null)
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(input, key)
    if (
      typeof key !== 'string' ||
      !fields.includes(key) ||
      !property ||
      !('value' in property) ||
      !property.enumerable
    )
      fail('own fields')
    output[key] = property.value
  }
  return output
}
export function geoSavedIdentifier(input: unknown): string {
  if (
    typeof input !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(input)
  )
    fail('identity')
  return input
}
function number(
  input: unknown,
  min: number,
  max: number,
  field: string
): number {
  if (
    typeof input !== 'number' ||
    !Number.isFinite(input) ||
    input < min ||
    input > max
  )
    fail(field)
  return Object.is(input, -0) ? 0 : input
}
export function parseGeoSavedCamera(input: unknown): GeoSavedCamera {
  const camera = record(input, ['center', 'zoom', 'padding'])
  const center = record(camera.center, ['longitude', 'latitude'])
  const padding = record(camera.padding, ['top', 'right', 'bottom', 'left'])
  return Object.freeze({
    center: Object.freeze({
      longitude: number(center.longitude, -180, 180, 'longitude'),
      latitude: number(
        center.latitude,
        -MERCATOR_LATITUDE_LIMIT,
        MERCATOR_LATITUDE_LIMIT,
        'latitude'
      )
    }),
    zoom: number(camera.zoom, -2, 24, 'zoom'),
    padding: Object.freeze({
      top: number(padding.top, 0, 4096, 'padding.top'),
      right: number(padding.right, 0, 4096, 'padding.right'),
      bottom: number(padding.bottom, 0, 4096, 'padding.bottom'),
      left: number(padding.left, 0, 4096, 'padding.left')
    })
  })
}
/** The byte ceiling is for this new payload only, not a complete legacy SavedView. */
export function parseGeoSavedState(input: unknown): GeoSavedState {
  if (typeof input === 'string') {
    if (
      input.length > 8192 ||
      new TextEncoder().encode(input).byteLength > 8192
    )
      throw new GeoSavedStateError(
        'limit',
        'Geographic saved state exceeds8192 UTF-8 bytes.'
      )
    input = JSON.parse(input) as unknown
  }
  const value = record(input, [
    'version',
    'sourceScopeId',
    'providerId',
    'styleId',
    'bindingId',
    'mode',
    'camera'
  ])
  if (value.version !== 1)
    throw new GeoSavedStateError(
      'unsupported',
      'Unknown geographic saved state version.'
    )
  if (value.mode !== 'geo') fail('mode')
  return Object.freeze({
    version: 1,
    sourceScopeId: geoSavedIdentifier(value.sourceScopeId),
    providerId: geoSavedIdentifier(value.providerId),
    styleId: geoSavedIdentifier(value.styleId),
    bindingId: geoSavedIdentifier(value.bindingId),
    mode: 'geo',
    camera: parseGeoSavedCamera(value.camera)
  })
}
