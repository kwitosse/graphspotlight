import type { GraphId } from '@graphspotlight/core'
import {
  defaultSpatialCamera,
  normalizeCamera,
  type SpatialCamera
} from './camera.js'
import type { SpatialRenderer } from './renderer.js'
import type { SpatialScene } from './scene.js'

/**
 * Versioned, serializable spatial view: camera, projection, binding kind and
 * selected source id. It contains no node data or positions, so it is small
 * enough for a URL and never alters the graph when applied.
 *
 * @experimental
 */
export interface SpatialViewState {
  readonly format: 'graphora-spatial-view'
  readonly version: 1
  readonly sceneKind: SpatialScene['kind']
  readonly camera: SpatialCamera
  readonly selection: GraphId | null
}

/** @experimental */
export type SpatialViewStateResult =
  | { readonly ok: true; readonly state: SpatialViewState }
  | {
      readonly ok: false
      readonly reason:
        | 'invalid-json'
        | 'not-a-spatial-view'
        | 'unsupported-version'
        | 'invalid-camera'
        | 'invalid-selection'
        | 'too-large'
      readonly message: string
    }

/**
 * Upper bound for serialized views so they stay safe to put in URLs.
 *
 * @experimental
 */
export const MAX_SPATIAL_VIEW_STATE_LENGTH = 2048

/** @experimental */
export function captureSpatialViewState(
  renderer: Pick<SpatialRenderer, 'getCamera' | 'getSelection' | 'getScene'>
): SpatialViewState {
  return Object.freeze({
    format: 'graphora-spatial-view' as const,
    version: 1 as const,
    sceneKind: renderer.getScene().kind,
    camera: renderer.getCamera(),
    selection: renderer.getSelection()?.id ?? null
  })
}

/** @experimental */
export function serializeSpatialViewState(state: SpatialViewState): string {
  const text = JSON.stringify(state)
  if (text.length > MAX_SPATIAL_VIEW_STATE_LENGTH)
    throw new RangeError('Spatial view state exceeds the size limit.')
  return text
}

function fail(
  reason: Extract<SpatialViewStateResult, { ok: false }>['reason'],
  message: string
): SpatialViewStateResult {
  return Object.freeze({ ok: false as const, reason, message })
}

/**
 * Parses and validates a serialized view. Never throws: unknown versions or
 * malformed values are reported so the caller can keep its current view.
 *
 * @experimental
 */
export function parseSpatialViewState(text: string): SpatialViewStateResult {
  if (typeof text !== 'string' || text.length > MAX_SPATIAL_VIEW_STATE_LENGTH)
    return fail('too-large', 'Spatial view state is missing or too large.')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return fail('invalid-json', 'Spatial view state is not valid JSON.')
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as { format?: unknown }).format !== 'graphora-spatial-view'
  )
    return fail('not-a-spatial-view', 'This is not a Graphora spatial view.')
  const record = value as Record<string, unknown>
  if (record.version !== 1)
    return fail(
      'unsupported-version',
      `Spatial view version ${String(record.version)} is not supported; the current view was kept.`
    )
  if (record.sceneKind !== 'xyz' && record.sceneKind !== 'layers')
    return fail('not-a-spatial-view', 'Unknown spatial scene kind.')
  let camera: SpatialCamera
  try {
    const raw = record.camera as Partial<SpatialCamera> | undefined
    if (
      typeof raw !== 'object' ||
      raw === null ||
      typeof raw.target !== 'object'
    )
      throw new Error('missing')
    camera = normalizeCamera({
      ...defaultSpatialCamera,
      target: {
        x: Number(raw.target?.x),
        y: Number(raw.target?.y),
        z: Number(raw.target?.z)
      },
      yaw: Number(raw.yaw),
      pitch: Number(raw.pitch),
      distance: Number(raw.distance),
      fovY:
        raw.fovY === undefined ? defaultSpatialCamera.fovY : Number(raw.fovY),
      projection: raw.projection as SpatialCamera['projection']
    })
    if (!(Number(raw.distance) > 0)) throw new Error('distance')
  } catch {
    return fail('invalid-camera', 'Spatial view camera is invalid.')
  }
  const selection = record.selection
  if (
    selection !== null &&
    typeof selection !== 'string' &&
    !(typeof selection === 'number' && Number.isFinite(selection))
  )
    return fail('invalid-selection', 'Spatial view selection is invalid.')
  return Object.freeze({
    ok: true as const,
    state: Object.freeze({
      format: 'graphora-spatial-view' as const,
      version: 1 as const,
      sceneKind: record.sceneKind,
      camera,
      selection: selection as GraphId | null
    })
  })
}

/** @experimental */
export interface ApplySpatialViewStateResult {
  readonly camera: boolean
  /** False when the saved selection no longer exists in the scene. */
  readonly selection: boolean
  /** True when the saved view was taken for another binding kind. */
  readonly sceneKindChanged: boolean
}

/**
 * Applies camera and selection; a missing node only clears the selection.
 *
 * @experimental
 */
export function applySpatialViewState(
  renderer: Pick<
    SpatialRenderer,
    'setCamera' | 'select' | 'getSelection' | 'getScene'
  >,
  state: SpatialViewState
): ApplySpatialViewStateResult {
  renderer.setCamera(state.camera)
  renderer.select(state.selection)
  return Object.freeze({
    camera: true,
    selection:
      state.selection === null ||
      renderer.getSelection()?.id === state.selection,
    sceneKindChanged: renderer.getScene().kind !== state.sceneKind
  })
}
