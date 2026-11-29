import { describe, expect, it, vi } from 'vitest'
import {
  parseGeoSavedState,
  parseGeoSavedCamera,
  GeoSavedStateError,
  MERCATOR_LATITUDE_LIMIT
} from '@graphspotlight/adapter-maplibre'

const camera = () => ({
  center: { longitude: 7, latitude: 50 },
  zoom: 4,
  padding: { top: 0, right: 0, bottom: 0, left: 0 }
})
const state = () => ({
  version: 1,
  sourceScopeId: 'services',
  providerId: 'company-map',
  styleId: 'day',
  bindingId: 'service-locations',
  mode: 'geo',
  camera: camera()
})

describe('provider-free portable geographic checkpoints', () => {
  it('roundtrips copied frozen own data without retaining or freezing the caller', () => {
    const input = state()
    const result = parseGeoSavedState(input)
    expect(parseGeoSavedState(JSON.stringify(result))).toEqual(result)
    expect(result.camera).not.toBe(input.camera)
    expect(Object.isFrozen(result.camera.padding)).toBe(true)
    expect(Object.isFrozen(input.camera)).toBe(false)
    input.camera.center.longitude = 9
    expect(result.camera.center.longitude).toBe(7)
    expect(Object.keys(result)).toEqual([
      'version',
      'sourceScopeId',
      'providerId',
      'styleId',
      'bindingId',
      'mode',
      'camera'
    ])
  })
  it('accepts geographic bounds and zoom zero independently of topology zoom', () => {
    const value = camera()
    value.center = { longitude: -180, latitude: -MERCATOR_LATITUDE_LIMIT }
    value.zoom = -2
    expect(parseGeoSavedCamera(value)).toEqual(value)
    value.center = { longitude: 180, latitude: MERCATOR_LATITUDE_LIMIT }
    value.zoom = 24
    value.padding.top = 4096
    expect(parseGeoSavedCamera(value)).toEqual(value)
    value.zoom = -0
    value.center.longitude = -0
    value.padding.left = -0
    const normalized = parseGeoSavedCamera(value)
    expect(Object.is(normalized.zoom, -0)).toBe(false)
    expect(Object.is(normalized.center.longitude, -0)).toBe(false)
    expect(Object.is(normalized.padding.left, -0)).toBe(false)
  })
  it.each([NaN, Infinity, -Infinity, '7', null, true])(
    'rejects nonportable scalar %s',
    (invalid) => {
      const value = camera()
      expect(() => parseGeoSavedCamera({ ...value, zoom: invalid })).toThrow(
        GeoSavedStateError
      )
      expect(() =>
        parseGeoSavedCamera({
          ...value,
          center: { longitude: invalid, latitude: 0 }
        })
      ).toThrow(GeoSavedStateError)
      expect(() =>
        parseGeoSavedCamera({
          ...value,
          padding: { ...value.padding, left: invalid }
        })
      ).toThrow(GeoSavedStateError)
    }
  )
  it.each([
    { center: { longitude: 180.1, latitude: 0 } },
    { center: { longitude: 0, latitude: 86 } },
    { zoom: 24.1 },
    { zoom: -2.1 },
    { padding: { top: -1, right: 0, bottom: 0, left: 0 } }
  ])('rejects out of subset %j', (invalid) => {
    expect(() => parseGeoSavedCamera({ ...camera(), ...invalid })).toThrow(
      GeoSavedStateError
    )
  })
  it.each(['', 'https://tiles.example', 'with space', 'x'.repeat(129)])(
    'rejects nonopaque identity %s',
    (invalid) => {
      expect(() =>
        parseGeoSavedState({ ...state(), providerId: invalid })
      ).toThrow(GeoSavedStateError)
    }
  )
  it('rejects unknown versions, missing/unknown fields and provider resources before retention', () => {
    expect(() => parseGeoSavedState({ ...state(), version: 2 })).toThrow(
      /version/
    )
    for (const field of ['token', 'style', 'map', 'csp', 'url', 'coordinates'])
      expect(() =>
        parseGeoSavedState({ ...state(), [field]: 'private' })
      ).toThrow(GeoSavedStateError)
    const { camera: omitted, ...missing } = state()
    void omitted
    expect(() => parseGeoSavedState(missing)).toThrow(GeoSavedStateError)
  })
  it('does not execute accessors, toJSON or inherited records', () => {
    const getter = vi.fn(() => camera()),
      toJSON = vi.fn(() => state())
    expect(() =>
      parseGeoSavedState(
        Object.defineProperty(state(), 'camera', {
          enumerable: true,
          get: getter
        })
      )
    ).toThrow(GeoSavedStateError)
    expect(() => parseGeoSavedState({ ...state(), toJSON })).toThrow(
      GeoSavedStateError
    )
    expect(() => parseGeoSavedState(Object.create(state()))).toThrow(
      GeoSavedStateError
    )
    expect(getter).not.toHaveBeenCalled()
    expect(toJSON).not.toHaveBeenCalled()
  })
  it('checks new JSON bytes before parse and never adds an alternate string language', () => {
    expect(() => parseGeoSavedState(' '.repeat(8193))).toThrow(/8192/)
    expect(() =>
      parseGeoSavedState(' '.repeat(4096) + '😀'.repeat(2048))
    ).toThrow(/8192/)
    expect(() => parseGeoSavedState('not json')).toThrow(SyntaxError)
  })
})
