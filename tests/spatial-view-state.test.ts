import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  createSpatialScene,
  defaultSpatialCamera,
  fitCamera,
  MAX_SPATIAL_VIEW_STATE_LENGTH,
  parseSpatialViewState,
  pickSpatialNodes,
  presetCamera,
  projectScene,
  serializeSpatialViewState,
  type SpatialViewState
} from '@graphspotlight/spatial'

const state: SpatialViewState = {
  format: 'graphora-spatial-view',
  version: 1,
  sceneKind: 'xyz',
  camera: {
    ...defaultSpatialCamera,
    target: { x: 1, y: 2, z: 3 },
    distance: 42
  },
  selection: 'leaf-c'
}

describe('spatial saved view state', () => {
  it('round-trips camera, projection and selection only', () => {
    const text = serializeSpatialViewState(state)
    expect(text.length).toBeLessThan(400)
    const parsed = parseSpatialViewState(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.state.camera.target).toEqual({ x: 1, y: 2, z: 3 })
    expect(parsed.state.camera.distance).toBe(42)
    expect(parsed.state.selection).toBe('leaf-c')
  })

  it('fails safe on malformed, foreign, future or oversized input', () => {
    expect(parseSpatialViewState('{').ok).toBe(false)
    expect(parseSpatialViewState('{"format":"other"}')).toMatchObject({
      ok: false,
      reason: 'not-a-spatial-view'
    })
    expect(
      parseSpatialViewState(JSON.stringify({ ...state, version: 2 }))
    ).toMatchObject({
      ok: false,
      reason: 'unsupported-version'
    })
    expect(
      parseSpatialViewState(
        JSON.stringify({ ...state, camera: { ...state.camera, distance: -1 } })
      )
    ).toMatchObject({ ok: false, reason: 'invalid-camera' })
    expect(
      parseSpatialViewState(
        JSON.stringify({
          ...state,
          camera: { ...state.camera, projection: 'fisheye' }
        })
      )
    ).toMatchObject({ ok: false, reason: 'invalid-camera' })
    expect(
      parseSpatialViewState(JSON.stringify({ ...state, selection: { id: 1 } }))
    ).toMatchObject({
      ok: false,
      reason: 'invalid-selection'
    })
    expect(
      parseSpatialViewState('x'.repeat(MAX_SPATIAL_VIEW_STATE_LENGTH + 1))
    ).toMatchObject({
      ok: false,
      reason: 'too-large'
    })
    expect(() =>
      serializeSpatialViewState({
        ...state,
        selection: 'x'.repeat(MAX_SPATIAL_VIEW_STATE_LENGTH)
      })
    ).toThrow(/size limit/)
  })
})

describe('stacked hit disambiguation', () => {
  it('returns every node under the pointer front to back', () => {
    const store = createGraphStore({
      nodes: [0, 4, 8].map((z) => ({
        id: `floor-${z}`,
        attributes: { x: 0, y: 0, z }
      }))
    })
    const scene = createSpatialScene(store.snapshot(), {
      kind: 'xyz',
      units: 'm',
      coordinates: attributeCoordinates('x', 'y', 'z')
    })
    const viewport = { width: 400, height: 300 }
    const camera = presetCamera(
      fitCamera(defaultSpatialCamera, scene.bounds, viewport),
      'top'
    )
    const projected = projectScene(scene, camera, viewport)
    const top = projected.byKey.get(scene.nodes[2]!.key)!
    const hits = pickSpatialNodes(projected, { x: top.x, y: top.y })
    expect(hits.map((hit) => hit.id)).toEqual(['floor-8', 'floor-4', 'floor-0'])
    expect(pickSpatialNodes(projected, { x: 1, y: 1 })).toEqual([])
  })
})
