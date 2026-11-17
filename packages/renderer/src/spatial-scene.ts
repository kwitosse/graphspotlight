import type { RenderSnapshot } from './contract.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import { nodeExtent } from './node-shapes.js'
import { worldToScreen, type ScreenPoint } from './viewport.js'

export interface ScreenBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** A bounded uniform grid; large rectangles use the overflow path. */
export class ScreenIndex {
  private readonly buckets = new Map<string, number[]>()
  private readonly overflow: number[] = []
  private readonly envelope: ScreenBounds
  constructor(private readonly bounds: readonly ScreenBounds[]) {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    bounds.forEach((box, index) => {
      minX = Math.min(minX, box.minX)
      minY = Math.min(minY, box.minY)
      maxX = Math.max(maxX, box.maxX)
      maxY = Math.max(maxY, box.maxY)
      const left = cell(box.minX),
        right = cell(box.maxX)
      const top = cell(box.minY),
        bottom = cell(box.maxY)
      if (
        ![left, right, top, bottom].every(Number.isSafeInteger) ||
        (right - left + 1) * (bottom - top + 1) > 16
      ) {
        this.overflow.push(index)
        return
      }
      for (let x = left; x <= right; x += 1)
        for (let y = top; y <= bottom; y += 1) {
          const key = `${x}:${y}`
          const bucket = this.buckets.get(key)
          if (bucket === undefined) this.buckets.set(key, [index])
          else bucket.push(index)
        }
    })
    this.envelope = { minX, minY, maxX, maxY }
  }

  query(point: ScreenPoint): readonly number[] {
    if (!contains(this.envelope, point)) return []
    const candidates = [
      ...(this.buckets.get(`${cell(point.x)}:${cell(point.y)}`) ?? []),
      ...this.overflow
    ]
    return candidates
      .filter((index) => contains(this.bounds[index], point))
      .sort((a, b) => a - b)
  }
}

export interface SpatialScene {
  readonly geometries: ReadonlyMap<string, EdgePathGeometry>
  readonly nodeBounds: readonly ScreenBounds[]
  readonly edgeBounds: readonly ScreenBounds[]
  readonly nodes: ScreenIndex
  readonly edges: ScreenIndex
}

export function createSpatialScene<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  overrides: {
    readonly geometries?: ReadonlyMap<string, EdgePathGeometry>
    readonly nodeBounds?: ReadonlyMap<string, ScreenBounds>
    readonly edgeBounds?: ReadonlyMap<string, ScreenBounds>
  } = {}
): SpatialScene {
  const geometries = overrides.geometries ?? resolveEdgeGeometries(snapshot)
  const nodeBounds = snapshot.nodes.map((node) => {
    const custom = overrides.nodeBounds?.get(node.key)
    if (custom) return custom
    const center = worldToScreen(snapshot.viewport, node.position)
    const extent = nodeExtent(node)
    const padding =
      Math.max(0, node.style.strokeWidth / 2) *
        (node.style.shape === 'diamond' ? Math.SQRT2 : 1) +
      1
    return {
      minX: center.x - extent.x * snapshot.viewport.zoom - padding,
      maxX: center.x + extent.x * snapshot.viewport.zoom + padding,
      minY: center.y - extent.y * snapshot.viewport.zoom - padding,
      maxY: center.y + extent.y * snapshot.viewport.zoom + padding
    }
  })
  const edgeBounds = snapshot.edges.map((edge) => {
    const custom = overrides.edgeBounds?.get(edge.key)
    if (custom) return custom
    const geometry = geometries.get(edge.key)!
    const padding =
      Math.max(6, edge.style.strokeWidth * 5, edge.style.arrow.size) + 1
    if (geometry.kind === 'loop') {
      const radius = geometry.radius + padding
      return {
        minX: geometry.center.x - radius,
        maxX: geometry.center.x + radius,
        minY: geometry.center.y - radius,
        maxY: geometry.center.y + radius
      }
    }
    const points =
      geometry.kind === 'polyline'
        ? geometry.points
        : geometry.kind === 'quadratic'
          ? [geometry.source, geometry.control, geometry.target]
          : [geometry.source, geometry.target]
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (const point of points) {
      minX = Math.min(minX, point.x)
      minY = Math.min(minY, point.y)
      maxX = Math.max(maxX, point.x)
      maxY = Math.max(maxY, point.y)
    }
    return {
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding
    }
  })
  let nodes: ScreenIndex | undefined
  let edges: ScreenIndex | undefined
  return {
    geometries,
    nodeBounds,
    edgeBounds,
    get nodes() {
      return (nodes ??= new ScreenIndex(nodeBounds))
    },
    get edges() {
      return (edges ??= new ScreenIndex(edgeBounds))
    }
  }
}

export function inViewport(
  bounds: ScreenBounds,
  width: number,
  height: number
): boolean {
  return (
    bounds.maxX >= 0 &&
    bounds.maxY >= 0 &&
    bounds.minX <= width &&
    bounds.minY <= height
  )
}

function contains(bounds: ScreenBounds, point: ScreenPoint): boolean {
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  )
}

function cell(value: number): number {
  return Math.floor(value / 256)
}
