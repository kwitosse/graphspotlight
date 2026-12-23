import type { RenderEdge, RenderSnapshot } from './contract.js'
import type { EdgeMarkerGeometry } from './edge-decorations.js'
import {
  resolveEdgeGeometries,
  zoomDependentEdges,
  type EdgePathGeometry
} from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import type { ScreenBounds, SpatialScene } from './spatial-scene.js'
import type { ScreenPoint } from './viewport.js'

/** Below this many edges, resolving them again costs less than a millisecond. */
export const MIN_REUSED_EDGES = 1_000
// Canvas coordinates are 32-bit floats. These limits keep the error of a moved
// scene far below what antialiasing can show.
const MAX_SHIFT_PIXELS = 4_096
const MAX_SCALE = 8

/** Edge shapes resolved for one camera, and where another camera puts them. */
export interface MovedEdges<EdgeData> {
  readonly scene: SpatialScene
  readonly scale: number
  readonly x: number
  readonly y: number
  /** Edges with a zoom-dependent shape, resolved for the current camera. */
  readonly reshaped: ReadonlyMap<
    RenderEdge<EdgeData>,
    EdgePathGeometry | undefined
  > | null
  /** CSS pixels any stroke or marker can reach beyond its scaled bounds. */
  readonly margin: number
}

/**
 * Keeps the edges of the last fully resolved frame. Panning and zooming then
 * move those shapes with a Canvas transform instead of resolving all of them.
 */
export class CameraScene<NodeData, EdgeData> {
  private base: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly scene: SpatialScene
    zoomDependent?: ReadonlySet<RenderEdge<EdgeData>>
    margin?: number
  } | null = null

  clear(): void {
    this.base = null
  }

  remember(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    scene: SpatialScene
  ): void {
    this.base =
      snapshot.edges.length >= MIN_REUSED_EDGES &&
      arePreparedRecords(snapshot.edges)
        ? { snapshot, scene }
        : null
  }

  /** `strokeWidth` is the painted CSS-pixel width at the current zoom. */
  move(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    strokeWidth: (width: number) => number
  ): MovedEdges<EdgeData> | null {
    const { base } = this
    if (base === null) return null
    const from = base.snapshot.viewport,
      to = snapshot.viewport
    if (
      base.snapshot.nodes !== snapshot.nodes ||
      base.snapshot.edges !== snapshot.edges ||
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

    let reshaped: MovedEdges<EdgeData>['reshaped'] = null
    if (scale !== 1) {
      const zoomDependent = (base.zoomDependent ??= zoomDependentEdges(
        snapshot,
        base.scene.geometries
      ))
      // With few unchanged edges, one full pass is cheaper than two partial ones.
      if (zoomDependent.size * 2 > snapshot.edges.length) return null
      if (zoomDependent.size > 0) {
        const edges = [...zoomDependent]
        const shapes = resolveEdgeGeometries({ ...snapshot, edges })
        reshaped = new Map(edges.map((edge) => [edge, shapes.get(edge.key)]))
      }
    }
    const widest = (base.margin ??= widestReach(snapshot, base.scene))
    return {
      scene: base.scene,
      scale,
      x,
      y,
      reshaped,
      margin: widest + strokeWidth(widest) + 1
    }
  }
}

/** Widest authored stroke or marker, whichever is larger. */
function widestReach<EdgeData>(
  snapshot: RenderSnapshot<unknown, EdgeData>,
  scene: SpatialScene
): number {
  let widest = 0
  for (const { style } of snapshot.edges)
    if (style.strokeWidth > widest) widest = style.strokeWidth
  for (const markers of scene.edgeMarkers.values())
    for (const marker of markers) widest = Math.max(widest, markerReach(marker))
  return widest
}

function markerReach({ bounds }: EdgeMarkerGeometry): number {
  return Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY)
}

/** Tests resolved shapes against the page, in the coordinates they have. */
export class MovedViewport {
  private readonly minX: number
  private readonly minY: number
  private readonly maxX: number
  private readonly maxY: number

  constructor(
    { scale, x, y, margin }: MovedEdges<unknown>,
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
