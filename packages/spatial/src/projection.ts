import type { GraphId, InternalGraphId } from '@graphspotlight/core'
import {
  cameraFrame,
  projectPoint,
  screenRay,
  type CameraFrame,
  type SpatialCamera,
  type SpatialRay,
  type SpatialViewport
} from './camera.js'
import type { SpatialScene, SpatialSceneNode } from './scene.js'
import type { Vec3 } from './vector.js'

/** @experimental */
export interface ProjectedSpatialNode {
  readonly node: SpatialSceneNode
  readonly x: number
  readonly y: number
  readonly depth: number
  /** Drawn and picked radius in CSS pixels. */
  readonly radius: number
  readonly visible: boolean
}

/**
 * Screen geometry shared by drawing and picking for one camera, viewport and
 * scene version. Rendering and hit testing must use the same instance so
 * that what is drawn is exactly what can be picked.
 *
 * @experimental
 */
export interface ProjectedSpatialScene {
  readonly scene: SpatialScene
  readonly frame: CameraFrame
  /** Sorted far to near (painter's order). */
  readonly nodes: readonly ProjectedSpatialNode[]
  readonly byKey: ReadonlyMap<InternalGraphId, ProjectedSpatialNode>
  readonly depthRange: { readonly near: number; readonly far: number }
}

/** @experimental */
export interface ProjectSceneOptions {
  /** Node radius in CSS pixels at the camera target distance. Default 6. */
  readonly nodeRadius?: number
  /** Perspective size change is clamped to this factor range. Default [0.5, 2]. */
  readonly perspectiveScaleRange?: readonly [number, number]
}

/** @experimental */
export function projectScene(
  scene: SpatialScene,
  camera: SpatialCamera,
  viewport: SpatialViewport,
  options: ProjectSceneOptions = {}
): ProjectedSpatialScene {
  const frame = cameraFrame(camera, viewport)
  const baseRadius = options.nodeRadius ?? 6
  const [minScale, maxScale] = options.perspectiveScaleRange ?? [0.5, 2]
  const nodes: ProjectedSpatialNode[] = []
  let near = Infinity,
    far = -Infinity
  for (const node of scene.nodes) {
    const screen = projectPoint(frame, node.position)
    let radius = baseRadius
    if (camera.projection === 'perspective' && screen.visible) {
      const factor = camera.distance / screen.depth
      radius = baseRadius * Math.min(maxScale, Math.max(minScale, factor))
    }
    if (screen.visible) {
      near = Math.min(near, screen.depth)
      far = Math.max(far, screen.depth)
    }
    nodes.push(
      Object.freeze({
        node,
        x: screen.x,
        y: screen.y,
        depth: screen.depth,
        radius,
        visible: screen.visible
      })
    )
  }
  nodes.sort((a, b) => b.depth - a.depth)
  if (near === Infinity) {
    near = 0
    far = 0
  }
  return Object.freeze({
    scene,
    frame,
    nodes: Object.freeze(nodes),
    byKey: new Map(nodes.map((entry) => [entry.node.key, entry])),
    depthRange: Object.freeze({ near, far })
  })
}

/** @experimental */
export interface SpatialHit {
  readonly kind: 'node'
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly node: SpatialSceneNode
  /** Node position in world units (the source coordinates, unchanged). */
  readonly worldPoint: Vec3
  readonly screenPoint: { readonly x: number; readonly y: number }
  readonly depth: number
  /** Pixel distance from the query point to the node center. */
  readonly distance: number
  /** World ray through the query pixel, for callers that need one. */
  readonly ray: SpatialRay
}

/**
 * Returns the front-most node whose drawn disc contains the point (plus
 * `tolerance` pixels), or `null`. Front-most wins over closest-to-center so
 * that an occluded node is never picked through the one in front of it.
 *
 * @experimental
 */
export function pickSpatialNode(
  projected: ProjectedSpatialScene,
  point: { readonly x: number; readonly y: number },
  tolerance = 3
): SpatialHit | null {
  let best: ProjectedSpatialNode | null = null
  let bestDistance = Infinity
  for (let index = projected.nodes.length - 1; index >= 0; index -= 1) {
    const entry = projected.nodes[index]!
    if (!entry.visible) continue
    const distance = Math.hypot(entry.x - point.x, entry.y - point.y)
    if (distance > entry.radius + tolerance) continue
    if (
      best === null ||
      entry.depth < best.depth - 1e-9 ||
      (Math.abs(entry.depth - best.depth) <= 1e-9 && distance < bestDistance)
    ) {
      best = entry
      bestDistance = distance
    }
  }
  if (best === null) return null
  return Object.freeze({
    kind: 'node' as const,
    id: best.node.id,
    key: best.node.key,
    node: best.node,
    worldPoint: best.node.position,
    screenPoint: Object.freeze({ x: best.x, y: best.y }),
    depth: best.depth,
    distance: bestDistance,
    ray: screenRay(projected.frame, point)
  })
}

/**
 * All nodes whose drawn disc contains the point, front to back. Use it to
 * disambiguate stacked or overlapping nodes (for example by cycling through
 * the hits on repeated clicks or listing them in a chooser).
 *
 * @experimental
 */
export function pickSpatialNodes(
  projected: ProjectedSpatialScene,
  point: { readonly x: number; readonly y: number },
  tolerance = 3
): SpatialHit[] {
  const ray = screenRay(projected.frame, point)
  const hits: SpatialHit[] = []
  for (const entry of projected.nodes) {
    if (!entry.visible) continue
    const distance = Math.hypot(entry.x - point.x, entry.y - point.y)
    if (distance > entry.radius + tolerance) continue
    hits.push(
      Object.freeze({
        kind: 'node' as const,
        id: entry.node.id,
        key: entry.node.key,
        node: entry.node,
        worldPoint: entry.node.position,
        screenPoint: Object.freeze({ x: entry.x, y: entry.y }),
        depth: entry.depth,
        distance,
        ray
      })
    )
  }
  return hits.sort((a, b) => a.depth - b.depth || a.distance - b.distance)
}
