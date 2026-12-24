import type { SpatialBounds } from './scene.js'
import { add, cross, dot, normalize, scale, sub, type Vec3 } from './vector.js'

/** @experimental */
export type SpatialProjection = 'orthographic' | 'perspective'

/**
 * Orbit camera around a target. Kept separate from the 2D viewport
 * (`center`/`zoom`); a spatial camera never changes 2D camera state.
 *
 * - `yaw`: rotation around world Z in radians, 0 looks from +X towards the target.
 * - `pitch`: elevation in radians, clamped to ±89°; π/2 looks straight down.
 * - `distance`: world units from target to eye. In orthographic projection it
 *   sets the visible height (`2 · distance · tan(fovY / 2)`), so switching
 *   projection keeps the apparent size at the target.
 *
 * @experimental
 */
export interface SpatialCamera {
  readonly target: Vec3
  readonly yaw: number
  readonly pitch: number
  readonly distance: number
  readonly projection: SpatialProjection
  readonly fovY: number
}

/**
 * Size of the drawing surface in CSS pixels.
 *
 * @experimental
 */
export interface SpatialViewport {
  readonly width: number
  readonly height: number
}

/**
 * Projected screen position in CSS pixels relative to the viewport.
 *
 * @experimental
 */
export interface ScreenProjection {
  readonly x: number
  readonly y: number
  /** Distance along the view direction; larger is farther away. */
  readonly depth: number
  /** CSS pixels per world unit at this point. */
  readonly pixelsPerUnit: number
  /** False when the point is behind the eye (perspective only). */
  readonly visible: boolean
}

/** @experimental */
export interface SpatialRay {
  readonly origin: Vec3
  readonly direction: Vec3
}

/** @experimental */
export interface CameraFrame {
  readonly eye: Vec3
  readonly forward: Vec3
  readonly right: Vec3
  readonly up: Vec3
  readonly viewport: SpatialViewport
  readonly camera: SpatialCamera
  /** Focal length in pixels (perspective) or pixels per unit (orthographic). */
  readonly focal: number
}

export const MAX_PITCH = (89 * Math.PI) / 180
export const MIN_DISTANCE = 1e-3
const NEAR = 1e-3

/** @experimental */
export const defaultSpatialCamera: SpatialCamera = Object.freeze({
  target: Object.freeze({ x: 0, y: 0, z: 0 }),
  yaw: -Math.PI / 4,
  pitch: Math.PI / 6,
  distance: 100,
  projection: 'orthographic',
  fovY: Math.PI / 4
})

function clampPitch(pitch: number): number {
  return Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch))
}

/**
 * Normalises and validates a camera; throws on non-finite values.
 *
 * @experimental
 */
export function normalizeCamera(camera: SpatialCamera): SpatialCamera {
  const { target, yaw, pitch, distance, fovY, projection } = camera
  if (
    ![target.x, target.y, target.z, yaw, pitch, distance, fovY].every(
      Number.isFinite
    )
  )
    throw new RangeError('Spatial camera values must be finite numbers.')
  if (projection !== 'orthographic' && projection !== 'perspective')
    throw new RangeError(`Unknown spatial projection "${String(projection)}".`)
  if (fovY <= 0 || fovY >= Math.PI)
    throw new RangeError('Spatial camera fovY must be between 0 and π.')
  return Object.freeze({
    target: Object.freeze({ x: target.x, y: target.y, z: target.z }),
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch: clampPitch(pitch),
    distance: Math.max(MIN_DISTANCE, distance),
    projection,
    fovY
  })
}

/** @experimental */
export function cameraFrame(
  camera: SpatialCamera,
  viewport: SpatialViewport
): CameraFrame {
  const width = Math.max(1, viewport.width)
  const height = Math.max(1, viewport.height)
  const cosPitch = Math.cos(camera.pitch)
  const offset: Vec3 = {
    x: cosPitch * Math.cos(camera.yaw),
    y: cosPitch * Math.sin(camera.yaw),
    z: Math.sin(camera.pitch)
  }
  const eye = add(camera.target, scale(offset, camera.distance))
  const forward = normalize(scale(offset, -1))
  const right = normalize(cross(forward, { x: 0, y: 0, z: 1 }))
  const up = cross(right, forward)
  const tanHalf = Math.tan(camera.fovY / 2)
  const focal =
    camera.projection === 'perspective'
      ? height / 2 / tanHalf
      : height / 2 / (camera.distance * tanHalf)
  return {
    eye,
    forward,
    right,
    up,
    viewport: { width, height },
    camera,
    focal
  }
}

/** @experimental */
export function projectPoint(
  frame: CameraFrame,
  point: Vec3
): ScreenProjection {
  const relative = sub(point, frame.eye)
  const cx = dot(relative, frame.right)
  const cy = dot(relative, frame.up)
  const depth = dot(relative, frame.forward)
  const halfW = frame.viewport.width / 2
  const halfH = frame.viewport.height / 2
  if (frame.camera.projection === 'perspective') {
    if (depth <= NEAR)
      return { x: NaN, y: NaN, depth, pixelsPerUnit: 0, visible: false }
    const pixelsPerUnit = frame.focal / depth
    return {
      x: halfW + cx * pixelsPerUnit,
      y: halfH - cy * pixelsPerUnit,
      depth,
      pixelsPerUnit,
      visible: true
    }
  }
  return {
    x: halfW + cx * frame.focal,
    y: halfH - cy * frame.focal,
    depth,
    pixelsPerUnit: frame.focal,
    visible: true
  }
}

/**
 * World ray through a viewport pixel; the inverse of {@link projectPoint}.
 *
 * @experimental
 */
export function screenRay(
  frame: CameraFrame,
  screen: { readonly x: number; readonly y: number }
): SpatialRay {
  const sx = (screen.x - frame.viewport.width / 2) / frame.focal
  const sy = -(screen.y - frame.viewport.height / 2) / frame.focal
  if (frame.camera.projection === 'perspective')
    return {
      origin: frame.eye,
      direction: normalize(
        add(frame.forward, add(scale(frame.right, sx), scale(frame.up, sy)))
      )
    }
  return {
    origin: add(frame.eye, add(scale(frame.right, sx), scale(frame.up, sy))),
    direction: frame.forward
  }
}

/**
 * Rotates around the target. Angles in radians.
 *
 * @experimental
 */
export function orbitCamera(
  camera: SpatialCamera,
  deltaYaw: number,
  deltaPitch: number
): SpatialCamera {
  return normalizeCamera({
    ...camera,
    yaw: camera.yaw + deltaYaw,
    pitch: camera.pitch + deltaPitch
  })
}

/**
 * Moves the target so the scene follows a pointer drag of `dx`/`dy` CSS pixels.
 *
 * @experimental
 */
export function panCamera(
  camera: SpatialCamera,
  viewport: SpatialViewport,
  dx: number,
  dy: number
): SpatialCamera {
  const frame = cameraFrame(camera, viewport)
  const pixelsPerUnit =
    camera.projection === 'perspective'
      ? frame.focal / camera.distance
      : frame.focal
  const move = add(
    scale(frame.right, -dx / pixelsPerUnit),
    scale(frame.up, dy / pixelsPerUnit)
  )
  return normalizeCamera({ ...camera, target: add(camera.target, move) })
}

/**
 * `factor > 1` zooms in.
 *
 * @experimental
 */
export function zoomCamera(
  camera: SpatialCamera,
  factor: number
): SpatialCamera {
  if (!Number.isFinite(factor) || factor <= 0)
    throw new RangeError('Zoom factor must be a positive finite number.')
  return normalizeCamera({ ...camera, distance: camera.distance / factor })
}

/**
 * Centers the bounds and chooses a distance so that all eight bounding-box
 * corners are inside the viewport for the camera's current orientation.
 *
 * @experimental
 */
export function fitCamera(
  camera: SpatialCamera,
  bounds: SpatialBounds | null,
  viewport: SpatialViewport,
  padding = 1.1
): SpatialCamera {
  if (bounds === null) return normalizeCamera(camera)
  const centered = normalizeCamera({ ...camera, target: bounds.center })
  const frame = cameraFrame({ ...centered, distance: 1 }, viewport)
  const aspect = frame.viewport.width / frame.viewport.height
  const tanHalf = Math.tan(camera.fovY / 2)
  let distance = MIN_DISTANCE
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const relative = sub({ x, y, z }, bounds.center)
        const horizontal =
          (Math.abs(dot(relative, frame.right)) * padding) / aspect
        const vertical = Math.abs(dot(relative, frame.up)) * padding
        const needed = Math.max(horizontal, vertical, 1e-6) / tanHalf
        // Perspective: a corner nearer to the eye needs extra distance.
        const towardEye = -dot(relative, frame.forward)
        distance = Math.max(
          distance,
          camera.projection === 'perspective' ? needed + towardEye : needed
        )
      }
  return normalizeCamera({ ...centered, distance })
}

/** @experimental */
export type SpatialViewPreset = 'top' | 'front' | 'side' | 'isometric'

/**
 * Named orientations; target and distance are kept.
 *
 * @experimental
 */
export function presetCamera(
  camera: SpatialCamera,
  preset: SpatialViewPreset
): SpatialCamera {
  const angles: Record<SpatialViewPreset, [number, number]> = {
    top: [-Math.PI / 2, MAX_PITCH],
    front: [-Math.PI / 2, 0],
    side: [0, 0],
    isometric: [-Math.PI / 4, Math.atan(1 / Math.SQRT2)]
  }
  const [yaw, pitch] = angles[preset]
  return normalizeCamera({ ...camera, yaw, pitch })
}
