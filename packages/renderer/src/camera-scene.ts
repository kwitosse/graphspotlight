import type { RenderSnapshot } from './contract.js'
import { MIN_REUSED_ITEMS } from './large-graphs.js'
import type { EdgeMarkerGeometry } from './edge-decorations.js'
import {
  createEdgeShaper,
  isZoomDependentEdge,
  type EdgePathGeometry
} from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import {
  differentEdges,
  differentPlaces,
  eachInOrder,
  type SnapshotShift
} from './changed-places.js'
import { followShift } from './grown-records.js'
import { placeAfter, type PlaceShift } from './moved-places.js'
import { areFewChanges, recordChanges } from './record-changes.js'
import type { ScreenBounds, SpatialScene } from './spatial-scene.js'
import type { ScreenPoint, ViewportState } from './viewport.js'

// Canvas coordinates are 32-bit floats. These limits keep the error of a moved
// scene far below what antialiasing can show.
const MAX_SHIFT_PIXELS = 4_096
const MAX_SCALE = 8

/** Edge shapes resolved for one camera, and where another camera puts them. */
export interface MovedEdges {
  readonly scene: SpatialScene
  /** Bounds of the edges in `scene`, by their place there. */
  readonly bounds: readonly ScreenBounds[]
  /** Places in `scene` differ from those now if edges were removed since. */
  readonly shift: PlaceShift | undefined
  readonly scale: number
  readonly x: number
  readonly y: number
  /**
   * Edges resolved for the current camera, by their place: those with a
   * zoom-dependent shape, and those that changed since the scene was resolved.
   */
  readonly reshaped: ReadonlyMap<number, EdgePathGeometry>
  /** CSS pixels any stroke or marker can reach beyond its scaled bounds. */
  readonly margin: number
  /** For partial paints, which look at every edge but draw only few. */
  readonly packed: () => PackedEdges
}

/**
 * The shapes by place in the scene, as plain numbers where possible. Reading them is many
 * times faster than looking up thousands of keys.
 */
export interface PackedEdges {
  /** Four numbers per place: left, top, right and bottom. */
  readonly boxes: Float64Array
  /** Both ends of each straight line. NaN for all other shapes. */
  readonly lines: Float64Array
  readonly geometries: readonly (EdgePathGeometry | undefined)[]
  readonly markers: readonly (readonly EdgeMarkerGeometry[] | undefined)[]
  /** The widest halo of any edge. */
  readonly halo: number
}

const NONE: ReadonlyMap<number, EdgePathGeometry> = new Map()

/**
 * Keeps the edges of the last fully resolved frame. Panning and zooming then
 * move those shapes with a Canvas transform instead of resolving all of them,
 * and hovering or dragging resolves only the edges that change.
 */
export class CameraScene<NodeData, EdgeData> {
  private base: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly scene: SpatialScene
    /** What was removed since. */
    shift: SnapshotShift
    bounds?: readonly ScreenBounds[]
    zoomDependent?: readonly number[]
    /** Zoom-dependent shapes for the latest other camera. */
    reshaped?: {
      readonly viewport: ViewportState
      readonly shapes: ReadonlyMap<number, EdgePathGeometry>
    }
    margin?: number
    packed?: PackedEdges
  } | null = null

  clear(): void {
    this.base = null
  }

  remember(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    scene: SpatialScene
  ): void {
    this.base =
      snapshot.nodes.length + snapshot.edges.length >= MIN_REUSED_ITEMS &&
      arePreparedRecords(snapshot.edges)
        ? { snapshot, scene, shift: {} }
        : null
  }

  /** `strokeWidth` is the painted CSS-pixel width at the current zoom. */
  move(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    strokeWidth: (width: number) => number,
    /** What the page shows, if most of it may stay. */
    shown?: RenderSnapshot<NodeData, EdgeData> | null,
    resolve?: () => SpatialScene | null
  ): MovedEdges | null {
    const moved = this.moveBase(snapshot, strokeWidth)
    if (
      moved ||
      !shown ||
      !resolve ||
      !sameCamera(shown.viewport, snapshot.viewport) ||
      !changedEdges(shown, snapshot, {})
    )
      return moved
    // Many small changes since then. All shapes are resolved again, but the page
    // still needs only little paint.
    const scene = resolve()
    if (!scene) return null
    this.remember(snapshot, scene)
    return this.moveBase(snapshot, strokeWidth)
  }

  private moveBase(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    strokeWidth: (width: number) => number
  ): MovedEdges | null {
    const { base } = this
    if (base === null) return null
    const from = base.snapshot.viewport,
      to = snapshot.viewport
    if (
      base.snapshot.theme.parallelEdges !== snapshot.theme.parallelEdges ||
      (base.snapshot.displayDetail?.arrows ?? true) !==
        (snapshot.displayDetail?.arrows ?? true)
    )
      return null
    const scale = to.zoom / from.zoom
    const x =
      to.width / 2 -
      (from.width / 2) * scale +
      (from.center.x - to.center.x) * to.zoom
    const y =
      to.height / 2 -
      (from.height / 2) * scale +
      (from.center.y - to.center.y) * to.zoom
    if (
      !(scale <= MAX_SCALE && scale >= 1 / MAX_SCALE) ||
      !(Math.max(Math.abs(x), Math.abs(y)) <= MAX_SHIFT_PIXELS * scale)
    )
      return null

    const { nodes, edges } = base.snapshot
    const shift = (base.shift = {
      nodes: followShift(nodes, base.shift.nodes, snapshot.nodes),
      edges: followShift(edges, base.shift.edges, snapshot.edges)
    })
    const changed = changedEdges(base.snapshot, snapshot, shift)
    if (!changed || !areFewChanges(changed.size, snapshot.edges.length))
      return null
    let reshaped = NONE
    if (scale !== 1) {
      const places = (base.zoomDependent ??= zoomDependentPlaces(
        base.snapshot,
        base.scene
      ))
      // With few unchanged edges, one full pass is cheaper than two partial ones.
      if (places.length * 2 > snapshot.edges.length) return null
      if (places.length > 0) {
        if (!base.reshaped || !sameCamera(base.reshaped.viewport, to))
          base.reshaped = {
            viewport: to,
            shapes: shapesAt({ ...base.snapshot, viewport: to }, places)
          }
        reshaped = base.reshaped.shapes
        if (shift.edges) {
          const shapes = new Map<number, EdgePathGeometry>()
          for (const [from, shape] of reshaped) {
            const place = placeAfter(shift.edges, from)
            if (place >= 0) shapes.set(place, shape)
          }
          reshaped = shapes
        }
      }
    }
    if (changed.size > 0)
      reshaped = new Map([...reshaped, ...shapesAt(snapshot, changed)])
    const widest = (base.margin ??= widestReach(base.snapshot, base.scene))
    return {
      scene: base.scene,
      bounds: (base.bounds ??= boundsByPlace(base.snapshot, base.scene)),
      shift: shift.edges,
      scale,
      x,
      y,
      reshaped,
      margin: widest + strokeWidth(widest) + 1,
      packed: () => (base.packed ??= packEdges(base.snapshot, base.scene))
    }
  }
}

export function createCameraScene<NodeData, EdgeData>(): CameraScene<
  NodeData,
  EdgeData
> {
  return new CameraScene()
}

function changedEdges(
  before: RenderSnapshot,
  after: RenderSnapshot,
  shift: SnapshotShift
): ReadonlySet<number> | null {
  const places = differentPlaces(before.nodes, after.nodes, shift.nodes)
  return places && differentEdges(before, after, places, shift)
}

function shapesAt(
  snapshot: RenderSnapshot,
  places: Iterable<number>
): ReadonlyMap<number, EdgePathGeometry> {
  const { shapeAt } = createEdgeShaper(snapshot)
  return new Map(Array.from(places, (place) => [place, shapeAt(place)]))
}

function zoomDependentPlaces(
  snapshot: RenderSnapshot,
  { geometries }: SpatialScene
): readonly number[] {
  const places: number[] = []
  eachInOrder(recordChanges(snapshot.edges), (edge, place) => {
    if (isZoomDependentEdge(edge, geometries.get(edge.key)?.kind))
      places.push(place)
  })
  return places
}

/** The scene lists its edges in their painted order. */
function boundsByPlace(
  snapshot: RenderSnapshot,
  { edgeBounds }: SpatialScene
): readonly ScreenBounds[] {
  const changes = recordChanges(snapshot.edges)
  if (changes.raised.length === 0) return edgeBounds
  const result = new Array<ScreenBounds>(edgeBounds.length)
  let index = 0
  eachInOrder(changes, (_, place) => {
    result[place] = edgeBounds[index++]
  })
  return result
}

function packEdges(snapshot: RenderSnapshot, scene: SpatialScene): PackedEdges {
  const bounds = boundsByPlace(snapshot, scene)
  const boxes = new Float64Array(bounds.length * 4)
  const lines = new Float64Array(bounds.length * 4).fill(NaN)
  const geometries = new Array<EdgePathGeometry | undefined>(bounds.length)
  const markers = new Array<readonly EdgeMarkerGeometry[] | undefined>(
    bounds.length
  )
  let halo = 0
  eachInOrder(recordChanges(snapshot.edges), ({ key, style }, place) => {
    const { minX, minY, maxX, maxY } = bounds[place]
    boxes.set([minX, minY, maxX, maxY], place * 4)
    halo = Math.max(halo, style.haloWidth ?? 0)
    const geometry = (geometries[place] = scene.geometries.get(key))
    markers[place] = scene.edgeMarkers.get(key)
    if (geometry?.kind !== 'line') return
    const { source, target } = geometry
    lines.set([source.x, source.y, target.x, target.y], place * 4)
  })
  return { boxes, lines, geometries, markers, halo }
}

function sameCamera(a: ViewportState, b: ViewportState): boolean {
  return (
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y &&
    a.width === b.width &&
    a.height === b.height
  )
}

/** Widest authored stroke or marker, whichever is larger. */
function widestReach(snapshot: RenderSnapshot, scene: SpatialScene): number {
  let widest = 0
  for (const { style } of snapshot.edges)
    if (style.strokeWidth > widest) widest = style.strokeWidth
  for (const markers of scene.edgeMarkers.values())
    for (const marker of markers) widest = Math.max(widest, markerReach(marker))
  return widest
}

export function markerReach({ bounds }: EdgeMarkerGeometry): number {
  return Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY)
}

/** Tests resolved shapes against the page, in the coordinates they have. */
export class MovedViewport {
  private readonly minX: number
  private readonly minY: number
  private readonly maxX: number
  private readonly maxY: number

  constructor(
    { scale, x, y, margin }: MovedEdges,
    width: number,
    height: number
  ) {
    this.minX = (-margin - x) / scale
    this.minY = (-margin - y) / scale
    this.maxX = (width + margin - x) / scale
    this.maxY = (height + margin - y) / scale
  }

  shows(bounds: ScreenBounds): boolean {
    return (
      bounds.maxX >= this.minX &&
      bounds.maxY >= this.minY &&
      bounds.minX <= this.maxX &&
      bounds.minY <= this.maxY
    )
  }

  /** For a line whose bounds show: whether the line itself crosses the page. */
  crosses(source: ScreenPoint, target: ScreenPoint): boolean {
    const dx = target.x - source.x,
      dy = target.y - source.y
    const x = (this.minX + this.maxX) / 2 - source.x,
      y = (this.minY + this.maxY) / 2 - source.y
    return (
      Math.abs(dx * y - dy * x) * 2 <=
      Math.abs(dx) * (this.maxY - this.minY) +
        Math.abs(dy) * (this.maxX - this.minX)
    )
  }

  contains({ x, y }: ScreenPoint): boolean {
    return x >= this.minX && x <= this.maxX && y >= this.minY && y <= this.maxY
  }
}
