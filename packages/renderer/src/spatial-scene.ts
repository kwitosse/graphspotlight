import type {
  RenderNode,
  RenderSnapshot,
  ResolvedEdgeStyle
} from './contract.js'
import { edgePathBounds, type EdgePathGeometry } from './edge-geometry.js'
import {
  EdgeShapes,
  ScreenBoxes,
  type EdgeMarkers,
  type ScreenBounds
} from './packed-edges.js'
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
  hasEdgeMarkers,
  plainArrowhead,
  resolveEdgeMarkerGeometries,
  type EdgeMarkerGeometry
} from './edge-decorations.js'

export type { ScreenBounds }

/** Bounded grid with one-axis buckets for long, narrow rectangles. */
export class ScreenIndex {
  private readonly buckets = new Map<string, number[]>()
  private readonly columns?: Map<number, number[]>
  private readonly rows?: Map<number, number[]>
  private readonly overflow: number[] = []
  private readonly envelope: ScreenBounds
  private readonly boxes: ScreenBoxes

  /** With a `margin`, all rectangles are that much larger on each side. */
  constructor(
    boxes: ScreenBoxes | readonly ScreenBounds[],
    private readonly margin = 0
  ) {
    this.boxes = boxes instanceof ScreenBoxes ? boxes : ScreenBoxes.from(boxes)
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (let index = 0; index < this.boxes.length; index++) {
      const box = this.boxAt(index)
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
        continue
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
        continue
      }
      for (let x = left; x <= right; x += 1)
        for (let y = top; y <= bottom; y += 1)
          addToBucket(this.buckets, `${x}:${y}`, index)
    }
    this.envelope = { minX, minY, maxX, maxY }
  }

  private boxAt(index: number): ScreenBounds {
    const { minX, minY, maxX, maxY } = this.boxes.at(index)
    const { margin } = this
    return {
      minX: minX - margin,
      minY: minY - margin,
      maxX: maxX + margin,
      maxY: maxY + margin
    }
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
        if (contains(this.boxAt(index), point)) result.push(index)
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
  readonly geometries: EdgeShapes
  /** Only edges that have at least one marker. */
  readonly edgeMarkers: EdgeMarkers
  /** Null when the renderer has no crossing support. */
  readonly crossings: EdgeCrossingReport | null
  readonly crossingDisplays: ReadonlyMap<string, EdgeCrossingDisplay>
  readonly labelContext: LabelPlacementContext
  /** By the order in the snapshot. */
  readonly nodeBounds: ScreenBoxes
  readonly edgeBounds: ScreenBoxes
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
    readonly geometries?: EdgeShapes
    readonly nodeBounds?: ReadonlyMap<string, ScreenBounds>
    readonly edgeBounds?: ReadonlyMap<string, ScreenBounds>
    readonly resolveCrossings?: SceneCrossingResolver
  } = {}
): SpatialScene {
  const geometries = overrides.geometries ?? new EdgeShapes(snapshot)
  const project = createScreenProjector(snapshot.viewport)
  const nodeBounds = new ScreenBoxes(snapshot.nodes.length)
  snapshot.nodes.forEach((node, index) =>
    nodeBounds.set(
      index,
      overrides.nodeBounds?.get(node.key) ??
        nodeScreenBounds(node, project(node.position), snapshot.viewport.zoom)
    )
  )
  const edgeMarkers = geometries.createMarkers()
  const edgeBounds = new ScreenBoxes(snapshot.edges.length)
  const arrows = snapshot.displayDetail?.arrows ?? true
  snapshot.edges.forEach((edge, index) => {
    const custom = overrides.edgeBounds?.get(edge.key)
    if (custom) {
      edgeBounds.set(index, custom)
      return
    }
    const place = geometries.placeOf(edge.key)!
    if (geometries.isLine(place)) {
      const { lines } = geometries
      const at = place * 4
      const x = lines[at],
        y = lines[at + 1],
        toX = lines[at + 2],
        toY = lines[at + 3]
      const padding = edgePadding(edge.style)
      let minX = Math.min(x, toX) - padding,
        minY = Math.min(y, toY) - padding,
        maxX = Math.max(x, toX) + padding,
        maxY = Math.max(y, toY) + padding
      let isDone = !hasEdgeMarkers(edge, arrows)
      if (!isDone) {
        const tip = { x: toX, y: toY }
        const back = plainArrowhead(edge, project(edge.sourcePoint), tip)
        if (back) {
          const [left, right] = back
          edgeMarkers.setHead(place, tip, left, right)
          // The tip is the end of the line, which has more room around it.
          minX = Math.min(minX, left.x - 1, right.x - 1)
          minY = Math.min(minY, left.y - 1, right.y - 1)
          maxX = Math.max(maxX, left.x + 1, right.x + 1)
          maxY = Math.max(maxY, left.y + 1, right.y + 1)
          isDone = true
        }
      }
      if (isDone) {
        edgeBounds.write(index, minX, minY, maxX, maxY)
        return
      }
    }
    const geometry = geometries.at(place)!
    const markers = resolveEdgeMarkerGeometries(edge, geometry, arrows)
    if (markers.length > 0) edgeMarkers.set(place, markers)
    edgeBounds.set(index, edgeScreenBounds(edge.style, geometry, markers))
  })
  const crossings =
    overrides.resolveCrossings?.(snapshot, geometries, {
      nodeBounds: Array.from(snapshot.nodes, (_, index) =>
        nodeBounds.at(index)
      ),
      markers: edgeMarkers,
      excludedEdgeKeys: overrides.edgeBounds
    }) ?? null
  const crossingDisplays = new Map(
    crossings?.displays.map((display) => [display.edgeKey, display])
  )
  for (const display of crossings?.displays ?? []) {
    const { edgeIndex, bounds } = display
    edgeBounds.set(edgeIndex, unionBounds(edgeBounds.at(edgeIndex), bounds))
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
      return (nodes ??= new ScreenIndex(nodeBounds, MIN_NODE_HIT_SIZE / 2))
    },
    get edges() {
      return (edges ??= new ScreenIndex(edgeBounds))
    }
  }
}

const edgePadding = ({ strokeWidth, haloWidth = 0 }: ResolvedEdgeStyle) =>
  Math.max(
    MIN_EDGE_BOUNDS_PADDING,
    strokeWidth * EDGE_BOUNDS_PADDING_PER_STROKE,
    strokeWidth / 2 + haloWidth
  ) + 1

/** Painted extent of an edge, with room for the pointer. */
export function edgeScreenBounds(
  style: ResolvedEdgeStyle,
  geometry: EdgePathGeometry,
  markers: readonly EdgeMarkerGeometry[]
): ScreenBounds {
  const bounds = edgePathBounds(geometry, edgePadding(style))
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
