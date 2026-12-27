import type {
  RenderNode,
  RenderSnapshot,
  ResolvedEdgeStyle
} from './contract.js'
import {
  resolveEdgeGeometries,
  edgePathBounds,
  type EdgePathGeometry
} from './edge-geometry.js'
import { badgeBounds } from './node-decorations.js'
import {
  nodeExtent,
  nodeOutlineWidth,
  nodeStrokeReach,
  nodeZoom
} from './node-shapes.js'
import { createScreenProjector, type ScreenPoint } from './viewport.js'
import type {
  EdgeCrossingContext,
  EdgeCrossingReport,
  EdgeCrossingDisplay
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
    // Each list is already in paint order. Merge when several lists contribute
    // so node overlaps and edge distance ties still favor later items.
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

export type SceneCrossingResolver = (
  snapshot: RenderSnapshot,
  geometries: ReadonlyMap<string, EdgePathGeometry>,
  context?: EdgeCrossingContext
) => EdgeCrossingReport

export interface SpatialScene {
  readonly geometries: ReadonlyMap<string, EdgePathGeometry>
  /** Only edges that have at least one marker. */
  readonly edgeMarkers: ReadonlyMap<string, readonly EdgeMarkerGeometry[]>
  /** Null when the renderer has no crossing support. */
  readonly crossings: EdgeCrossingReport | null
  readonly crossingDisplays: ReadonlyMap<string, EdgeCrossingDisplay>
  readonly labelContext: LabelPlacementContext
  readonly nodeBounds: readonly ScreenBounds[]
  readonly edgeBounds: readonly ScreenBounds[]
  /** Finds every node that a pointer can hit, and some that are only close. */
  readonly nodes: ScreenIndex
  readonly edges: ScreenIndex
}

/** Width of the area in CSS pixels in which even the smallest node is hit. */
export const MIN_NODE_HIT_SIZE = 12
const MIN_EDGE_BOUNDS_PADDING = 6
const EDGE_BOUNDS_PADDING_PER_STROKE = 5

export function worldEdgeBoundsZoomBreak(width: number, minimum: number) {
  return (
    Math.max(
      minimum,
      MIN_EDGE_BOUNDS_PADDING / EDGE_BOUNDS_PADDING_PER_STROKE
    ) / width
  )
}

export function createSpatialScene<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  overrides: {
    readonly geometries?: ReadonlyMap<string, EdgePathGeometry>
    readonly nodeBounds?: ReadonlyMap<string, ScreenBounds>
    readonly edgeBounds?: ReadonlyMap<string, ScreenBounds>
    readonly resolveCrossings?: SceneCrossingResolver
  } = {}
): SpatialScene {
  const geometries = overrides.geometries ?? resolveEdgeGeometries(snapshot)
  const project = createScreenProjector(snapshot.viewport)
  const nodeBounds = snapshot.nodes.map((node) => {
    const custom = overrides.nodeBounds?.get(node.key)
    if (custom) return custom
    return nodeScreenBounds(
      node,
      project(node.position),
      snapshot.viewport.zoom
    )
  })
  const edgeMarkers = new Map<string, readonly EdgeMarkerGeometry[]>()
  const edgeBounds = snapshot.edges.map((edge) => {
    const custom = overrides.edgeBounds?.get(edge.key)
    if (custom) return custom
    const geometry = geometries.get(edge.key)!
    const markers = resolveEdgeMarkerGeometries(
      edge,
      geometry,
      snapshot.displayDetail?.arrows ?? true
    )
    if (markers.length > 0) edgeMarkers.set(edge.key, markers)
    return edgeScreenBounds(edge.style, geometry, markers)
  })
  const crossings =
    overrides.resolveCrossings?.(snapshot, geometries, {
      nodeBounds,
      markers: edgeMarkers,
      excludedEdgeKeys: overrides.edgeBounds
    }) ?? null
  const crossingDisplays = new Map(
    crossings?.displays.map((display) => [display.edgeKey, display])
  )
  for (const display of crossings?.displays ?? []) {
    const bounds = edgeBounds[display.edgeIndex]
    edgeBounds[display.edgeIndex] = {
      minX: Math.min(bounds.minX, display.bounds.minX),
      maxX: Math.max(bounds.maxX, display.bounds.maxX),
      minY: Math.min(bounds.minY, display.bounds.minY),
      maxY: Math.max(bounds.maxY, display.bounds.maxY)
    }
  }
  const labelContext: LabelPlacementContext = !crossings?.bridges.length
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
      // A small node can be hit from a little farther away.
      return (nodes ??= new ScreenIndex(
        nodeBounds.map((box) => ({
          minX: box.minX - MIN_NODE_HIT_SIZE / 2,
          minY: box.minY - MIN_NODE_HIT_SIZE / 2,
          maxX: box.maxX + MIN_NODE_HIT_SIZE / 2,
          maxY: box.maxY + MIN_NODE_HIT_SIZE / 2
        }))
      ))
    },
    get edges() {
      return (edges ??= new ScreenIndex(edgeBounds))
    }
  }
}

/** Painted extent of an edge, with room for the pointer. */
export function edgeScreenBounds(
  style: ResolvedEdgeStyle,
  geometry: EdgePathGeometry,
  markers: readonly EdgeMarkerGeometry[]
): ScreenBounds {
  const bounds = edgePathBounds(
    geometry,
    Math.max(
      MIN_EDGE_BOUNDS_PADDING,
      style.strokeWidth * EDGE_BOUNDS_PADDING_PER_STROKE,
      style.strokeWidth / 2 + (style.haloWidth ?? 0)
    ) + 1
  )
  for (const marker of markers) {
    bounds.minX = Math.min(bounds.minX, marker.bounds.minX - 1)
    bounds.minY = Math.min(bounds.minY, marker.bounds.minY - 1)
    bounds.maxX = Math.max(bounds.maxX, marker.bounds.maxX + 1)
    bounds.maxY = Math.max(bounds.maxY, marker.bounds.maxY + 1)
  }
  return bounds
}

/** Painted extent of a built-in node body around its projected center. */
export function nodeScreenBounds(
  node: RenderNode,
  center: ScreenPoint,
  zoom: number
): ScreenBounds {
  const scale = nodeZoom(node, zoom)
  const extent = nodeExtent(node)
  const stroke = Math.max(0, nodeOutlineWidth(node, zoom) / 2)
  const padding =
    Math.max(
      stroke * nodeStrokeReach(node),
      stroke + (node.style.haloWidth ?? 0)
    ) + 1
  const bounds = {
    minX: center.x - extent.x * scale - padding,
    maxX: center.x + extent.x * scale + padding,
    minY: center.y - extent.y * scale - padding,
    maxY: center.y + extent.y * scale + padding
  }
  return node.style.badges === undefined
    ? bounds
    : withBadgeBounds(node, center, scale, bounds)
}

/** Widen the screen bounds of a node so that its badges fit. */
export function withBadgeBounds(
  node: RenderNode,
  center: ScreenPoint,
  zoom: number,
  bounds: ScreenBounds
): ScreenBounds {
  const badges = badgeBounds(node)
  return badges
    ? unionBounds(bounds, {
        minX: center.x + badges.minX * zoom,
        maxX: center.x + badges.maxX * zoom,
        minY: center.y + badges.minY * zoom,
        maxY: center.y + badges.maxY * zoom
      })
    : bounds
}

export function unionBounds(a: ScreenBounds, b: ScreenBounds): ScreenBounds {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY)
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
