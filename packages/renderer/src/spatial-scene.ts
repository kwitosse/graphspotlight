import type { RenderSnapshot } from './contract.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import { nodeExtent } from './node-shapes.js'
import { worldToScreen, type ScreenPoint } from './viewport.js'
import {
  resolveEdgeCrossings,
  type EdgeCrossingOptions,
  type EdgeCrossingReport,
  type EdgeCrossingDisplay
} from './edge-crossings.js'
import type { LabelPlacementContext } from './label-placement.js'
import {
  resolveEdgeMarkerGeometries,
  type EdgeMarkerGeometry
} from './edge-decorations.js'

export interface ScreenBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** Bounded grid with one-axis buckets for long, narrow rectangles. */
export class ScreenIndex {
  private readonly buckets = new Map<string, number[]>()
  private columns?: Map<number, number[]>
  private rows?: Map<number, number[]>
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
      if (![left, right, top, bottom].every(Number.isSafeInteger)) {
        this.overflow.push(index)
        return
      }
      const columns = right - left + 1
      const rows = bottom - top + 1
      if (columns * rows > 16) {
        // A route can cross many grid cells while staying within a few rows or
        // columns. Index only the shorter axis and still test both coordinates.
        if (columns <= rows && columns <= 4) {
          this.columns ??= new Map()
          for (let x = left; x <= right; x++)
            addToBucket(this.columns, x, index)
        } else if (rows <= 4) {
          this.rows ??= new Map()
          for (let y = top; y <= bottom; y++) addToBucket(this.rows, y, index)
        } else this.overflow.push(index)
        return
      }
      for (let x = left; x <= right; x += 1)
        for (let y = top; y <= bottom; y += 1)
          addToBucket(this.buckets, `${x}:${y}`, index)
    })
    this.envelope = { minX, minY, maxX, maxY }
  }

  query(point: ScreenPoint): readonly number[] {
    if (!contains(this.envelope, point)) return []
    const x = cell(point.x)
    const y = cell(point.y)
    const result: number[] = []
    let contributingLists = 0
    for (const bucket of [
      this.buckets.get(`${x}:${y}`),
      this.columns?.get(x),
      this.rows?.get(y),
      this.overflow
    ]) {
      if (!bucket?.length) continue
      const previousLength = result.length
      for (const index of bucket) {
        if (contains(this.bounds[index], point)) result.push(index)
      }
      if (result.length > previousLength) contributingLists++
    }
    // Each list is already in scene order. Merge order matters only when
    // several lists contribute, because equal-distance ties favor later edges.
    if (contributingLists > 1) result.sort((a, b) => a - b)
    return result
  }
}

function addToBucket<Key>(
  buckets: Map<Key, number[]>,
  key: Key,
  index: number
): void {
  const bucket = buckets.get(key)
  if (bucket) bucket.push(index)
  else buckets.set(key, [index])
}

export interface SpatialScene {
  readonly geometries: ReadonlyMap<string, EdgePathGeometry>
  readonly edgeMarkers: ReadonlyMap<string, readonly EdgeMarkerGeometry[]>
  readonly crossings: EdgeCrossingReport
  readonly crossingDisplays: ReadonlyMap<string, EdgeCrossingDisplay>
  readonly labelContext: LabelPlacementContext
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
    readonly crossings?: EdgeCrossingOptions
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
  const edgeMarkers = new Map<string, readonly EdgeMarkerGeometry[]>()
  const edgeBounds = snapshot.edges.map((edge) => {
    const custom = overrides.edgeBounds?.get(edge.key)
    if (custom) return custom
    const geometry = geometries.get(edge.key)!
    const padding = Math.max(6, edge.style.strokeWidth * 5) + 1
    const markers = resolveEdgeMarkerGeometries(
      edge,
      geometry,
      snapshot.displayDetail?.arrows ?? true
    )
    edgeMarkers.set(edge.key, markers)
    const decorated = (bounds: ScreenBounds): ScreenBounds => {
      const result = { ...bounds }
      for (const marker of markers) {
        result.minX = Math.min(result.minX, marker.bounds.minX - 1)
        result.minY = Math.min(result.minY, marker.bounds.minY - 1)
        result.maxX = Math.max(result.maxX, marker.bounds.maxX + 1)
        result.maxY = Math.max(result.maxY, marker.bounds.maxY + 1)
      }
      return result
    }
    if (geometry.kind === 'loop') {
      const radius = geometry.radius + padding
      return decorated({
        minX: geometry.center.x - radius,
        maxX: geometry.center.x + radius,
        minY: geometry.center.y - radius,
        maxY: geometry.center.y + radius
      })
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
    return decorated({
      minX: minX - padding,
      minY: minY - padding,
      maxX: maxX + padding,
      maxY: maxY + padding
    })
  })
  const crossings = resolveEdgeCrossings(
    snapshot,
    geometries,
    overrides.crossings,
    { nodeBounds, markers: edgeMarkers, excludedEdgeKeys: overrides.edgeBounds }
  )
  const crossingDisplays = new Map(
    crossings.displays.map((display) => [display.edgeKey, display])
  )
  for (const display of crossings.displays) {
    const bounds = edgeBounds[display.edgeIndex]
    edgeBounds[display.edgeIndex] = {
      minX: Math.min(bounds.minX, display.bounds.minX),
      maxX: Math.max(bounds.maxX, display.bounds.maxX),
      minY: Math.min(bounds.minY, display.bounds.minY),
      maxY: Math.max(bounds.maxY, display.bounds.maxY)
    }
  }
  const labelContext: LabelPlacementContext =
    crossings.bridges.length === 0
      ? Object.freeze({})
      : Object.freeze({
          geometryTolerance: crossings.approximationError,
          obstacles: Object.freeze(
            crossings.bridges.map((bridge) =>
              Object.freeze({
                left: bridge.bounds.minX,
                right: bridge.bounds.maxX,
                top: bridge.bounds.minY,
                bottom: bridge.bounds.maxY
              })
            )
          )
        })
  let nodes: ScreenIndex | undefined
  let edges: ScreenIndex | undefined
  return {
    geometries,
    edgeMarkers,
    crossings,
    crossingDisplays,
    labelContext,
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
