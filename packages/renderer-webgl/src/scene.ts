import {
  nodeBodyExtent,
  paintedNodeShape,
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  traceEdgePath,
  type EdgeMarkerGeometry,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderNode,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import {
  DEFAULT_MIN_NODE_SIZE,
  largestNodeSize,
  HALO_OPACITY,
  markerTriangles,
  strokedEdgeGeometry
} from '@graphspotlight/renderer/internal'

import type { ColorResolver, RgbaColor } from './color.js'

/**
 * Floats per node instance: center(2) half extents(2) shape stroke fill(4)
 * stroke(4) and the smallest size. That is negative if the outline must not get
 * thinner on a small node, and zero if the node has no smallest size.
 *
 * @internal
 */
export const NODE_INSTANCE_FLOATS = 16
/**
 * Floats per edge vertex: position(2) premultiplied color(4).
 *
 * @internal
 */
export const EDGE_VERTEX_FLOATS = 6

export const NODE_SHAPE_CODES = Object.freeze({
  circle: 0,
  square: 1,
  diamond: 2,
  'rounded-rect': 3,
  ellipse: 4,
  pill: 5,
  triangle: 6,
  pentagon: 7,
  hexagon: 8,
  octagon: 9
})

/**
 * Added to the shape of an instance that is a part of a node, such as an icon
 * or a badge. Its stroke color then holds its place relative to the node and
 * the longer half side of the node, all in graph units. Its stroke width is the
 * smallest height in CSS pixels at which it is drawn.
 *
 * @internal
 */
export const PART_CODE = 16
/**
 * The number of a picture times this is added to the shape. On a body, the
 * first fill channel then also holds the opacity, see `packOpacity`.
 *
 * @internal
 */
export const PICTURE_CODE = 32
/** Width and height of one layer of the texture with the pictures. */
export const PICTURE_PAGE = 1024
/** Pictures that one row of their table describes. */
export const TABLE_WIDTH = 256
const OPACITY_STEPS = 1_000

/** Opacity in the whole part, the color channel in the fraction. */
export function packOpacity(channel: number, opacity: number): number {
  return Math.round(opacity * OPACITY_STEPS) + channel / 2
}

/** Reads a packed channel in a shader. */
export const UNPACK_OPACITY = `
float opacityOf(float packed) { return floor(packed) / ${OPACITY_STEPS}.0; }
float channelOf(float packed) { return fract(packed) * 2.0; }`

/**
 * What can make a whole frame use Canvas: dashed or patterned edges, or custom
 * visuals.
 *
 * @experimental
 */
export type WebGLUnsupportedFeature = 'edge-dash' | 'custom-visual'

/** @internal */
export interface WebGLSceneBuffers {
  /** Instance data, NODE_INSTANCE_FLOATS per visible node, in snapshot order. */
  readonly nodes: Float32Array
  readonly nodeCount: number
  /** Triangle list, EDGE_VERTEX_FLOATS per vertex, strokes and markers in snapshot order. */
  readonly edges: Float32Array
  readonly edgeVertexCount: number
  /** Screen-space geometries the buffers were built from (shared with labels). */
  readonly geometries: ReadonlyMap<string, EdgePathGeometry>
  readonly unsupported: readonly WebGLUnsupportedFeature[]
}

/** Measured body half extents in world units, matching the Canvas renderer. */
export function nodeHalfExtent(node: RenderNode): { x: number; y: number } {
  return nodeBodyExtent(node)
}

/**
 * Features in this snapshot that WebGL cannot always draw. It draws dashed
 * edges once the code for them has loaded, but not with `worldEdgeStroke`.
 *
 * @experimental
 */
export function detectUnsupportedFeatures(
  snapshot: RenderSnapshot
): readonly WebGLUnsupportedFeature[] {
  for (const edge of snapshot.edges)
    if (hasDash(edge)) return Object.freeze(['edge-dash'])
  return Object.freeze([])
}

export function hasDash({ style }: RenderEdge): boolean {
  return (
    style.visible &&
    style.opacity > 0 &&
    style.strokeWidth > 0 &&
    style.strokeDash !== undefined &&
    style.strokeDash.length > 0
  )
}

class FloatWriter {
  data: Float32Array
  length = 0
  constructor(capacity: number) {
    this.data = new Float32Array(Math.max(64, capacity))
  }
  reserve(count: number): void {
    if (this.length + count <= this.data.length) return
    let size = this.data.length * 2
    while (size < this.length + count) size *= 2
    const next = new Float32Array(size)
    next.set(this.data.subarray(0, this.length))
    this.data = next
  }
  push6(a: number, b: number, c: number, d: number, e: number, f: number) {
    const data = this.data
    let i = this.length
    data[i++] = a
    data[i++] = b
    data[i++] = c
    data[i++] = d
    data[i++] = e
    data[i++] = f
    this.length = i
  }
}

/**
 * Convert one render snapshot into GPU-ready buffers in screen CSS pixels.
 * Pure and DOM-free: the same geometry, clipping and marker rules as Canvas.
 *
 * @internal
 */
export function buildWebGLScene<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  colors: ColorResolver
): WebGLSceneBuffers {
  const unsupported = detectUnsupportedFeatures(snapshot as RenderSnapshot)
  const geometries = resolveEdgeGeometries(snapshot)
  const arrows = snapshot.displayDetail?.arrows ?? true
  const edges = new FloatWriter(snapshot.edges.length * 6 * EDGE_VERTEX_FLOATS)
  const flattener = new PathFlattener()
  for (const edge of snapshot.edges) {
    const geometry = geometries.get(edge.key)
    if (
      geometry === undefined ||
      !edge.style.visible ||
      edge.style.opacity <= 0
    )
      continue
    appendEdge(
      edges,
      flattener,
      edge as RenderEdge,
      geometry,
      arrows,
      colors(edge.style.stroke),
      edge.style.opacity
    )
  }

  const nodes = new Float32Array(
    nodeInstanceCapacity(snapshot.nodes as readonly RenderNode[]) *
      NODE_INSTANCE_FLOATS
  )
  const { viewport } = snapshot
  const { zoom } = viewport
  const nodeCount = writeNodeInstances(
    nodes,
    snapshot.nodes as readonly RenderNode[],
    colors,
    zoom,
    viewport.width / 2 - viewport.center.x * zoom,
    viewport.height / 2 - viewport.center.y * zoom
  )
  return Object.freeze({
    nodes,
    nodeCount,
    edges: edges.data.subarray(0, edges.length),
    edgeVertexCount: edges.length / EDGE_VERTEX_FLOATS,
    geometries,
    unsupported
  })
}

const NO_FILL: RgbaColor = [0, 0, 0, 0]

/** Instances that fit every node, including one more for each glow. */
export function nodeInstanceCapacity(nodes: readonly RenderNode[]): number {
  let count = nodes.length
  for (const { style } of nodes) if (style.haloWidth! > 0) count++
  return count
}

/** Write visible nodes scaled and shifted into `out`; returns the instance count. */
export function writeNodeInstances(
  out: Float32Array,
  nodes: readonly RenderNode[],
  colors: ColorResolver,
  scale: number,
  offsetX: number,
  offsetY: number
): number {
  let count = 0
  for (const node of nodes)
    count += writeNodeInstance(
      out,
      count,
      node,
      colors,
      scale,
      offsetX,
      offsetY
    )
  return count
}

/** The largest size as the shader reads it: 0 if there is none. */
export function maxSizeOf(node: RenderNode, minSize: number): number {
  const largest = largestNodeSize(node)
  // A node without any size left would look like one without a limit.
  return largest < Infinity ? Math.max(largest, minSize, 1e-3) : 0
}

/** Instances of a node: none if it is not drawn, and one more for a glow. */
export function nodeInstanceCount(node: RenderNode): number {
  const { style } = node
  if (!style.visible || style.opacity <= 0) return 0
  const extent = nodeHalfExtent(node)
  if (!(extent.x > 0 && extent.y > 0)) return 0
  return style.haloWidth! > 0 ? 2 : 1
}

/** Writes the instances of one node from `slot`, and returns their count. */
export function writeNodeInstance(
  out: Float32Array,
  slot: number,
  node: RenderNode,
  colors: ColorResolver,
  scale: number,
  offsetX: number,
  offsetY: number
): number {
  const count = nodeInstanceCount(node)
  if (count === 0) return 0
  const { style } = node
  const extent = nodeHalfExtent(node)
  const stroke = colors(style.stroke)
  const strokeWidth = Math.max(0, style.strokeWidth)
  const minSize = style.minSize ?? DEFAULT_MIN_NODE_SIZE
  const maxSize = maxSizeOf(node, minSize)
  let i = slot * NODE_INSTANCE_FLOATS
  const write = (width: number, fill: RgbaColor, opacity: number) => {
    out[i++] = node.position.x * scale + offsetX
    out[i++] = node.position.y * scale + offsetY
    out[i++] = extent.x * scale
    out[i++] = extent.y * scale
    out[i++] = NODE_SHAPE_CODES[paintedNodeShape(node) ?? 'circle']
    out[i++] = width
    out[i++] = fill[0]
    out[i++] = fill[1]
    out[i++] = fill[2]
    out[i++] = fill[3] * opacity
    out[i++] = stroke[0]
    out[i++] = stroke[1]
    out[i++] = stroke[2]
    out[i++] = stroke[3] * opacity
    out[i++] = style.haloWidth! > 0 ? -minSize : minSize
    out[i++] = maxSize
  }
  if (count === 2)
    write(
      strokeWidth + 2 * style.haloWidth!,
      NO_FILL,
      style.opacity * HALO_OPACITY
    )
  write(strokeWidth, colors(style.fill), style.opacity)
  return count
}

function appendEdge(
  out: FloatWriter,
  flattener: PathFlattener,
  edge: RenderEdge,
  geometry: EdgePathGeometry,
  arrows: boolean,
  color: RgbaColor,
  opacity: number
): void {
  const alpha = color[3] * opacity
  if (alpha <= 0) return
  const r = color[0] * alpha,
    g = color[1] * alpha,
    b = color[2] * alpha
  const width = edge.style.strokeWidth
  const markers = resolveEdgeMarkerGeometries(edge, geometry, arrows)
  if (width > 0) {
    flattener.reset()
    traceEdgePath(
      flattener,
      strokedEdgeGeometry(geometry, markers, width, 1, alpha)
    )
    const strokePath = (width: number, opacity: number) => {
      for (const path of flattener.paths)
        for (let index = 2; index < path.length; index += 2)
          appendSegment(
            out,
            path[index - 2],
            path[index - 1],
            path[index],
            path[index + 1],
            width,
            r * opacity,
            g * opacity,
            b * opacity,
            alpha * opacity,
            index === 2,
            index === path.length - 2
          )
    }
    const { haloWidth = 0 } = edge.style
    if (haloWidth > 0) strokePath(width + 2 * haloWidth, HALO_OPACITY)
    strokePath(width, 1)
  }
  for (const marker of markers) appendMarker(out, marker, r, g, b, alpha)
}

/**
 * Segment quad. Path ends get half-width caps (the square analogue of Canvas
 * round caps); interior joints do not, so translucent curves keep one alpha.
 */
function appendSegment(
  out: FloatWriter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  r: number,
  g: number,
  b: number,
  a: number,
  capStart = true,
  capEnd = true
): void {
  const dx = x1 - x0,
    dy = y1 - y0
  const length = Math.hypot(dx, dy)
  if (!(length > 0)) return
  const half = width / 2
  const ux = (dx / length) * half,
    uy = (dy / length) * half
  const nx = -uy,
    ny = ux
  const ax = capStart ? x0 - ux : x0,
    ay = capStart ? y0 - uy : y0,
    bx = capEnd ? x1 + ux : x1,
    by = capEnd ? y1 + uy : y1
  out.reserve(6 * EDGE_VERTEX_FLOATS)
  out.push6(ax + nx, ay + ny, r, g, b, a)
  out.push6(ax - nx, ay - ny, r, g, b, a)
  out.push6(bx + nx, by + ny, r, g, b, a)
  out.push6(bx + nx, by + ny, r, g, b, a)
  out.push6(ax - nx, ay - ny, r, g, b, a)
  out.push6(bx - nx, by - ny, r, g, b, a)
}

function appendMarker(
  out: FloatWriter,
  marker: EdgeMarkerGeometry,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  if (marker.kind === 'segment') {
    appendSegment(
      out,
      marker.source.x,
      marker.source.y,
      marker.target.x,
      marker.target.y,
      marker.strokeWidth,
      r,
      g,
      b,
      a
    )
    return
  }
  if (marker.kind === 'path') {
    const corners = markerTriangles(marker)
    out.reserve((corners.length / 2) * EDGE_VERTEX_FLOATS)
    for (let at = 0; at < corners.length; at += 2)
      out.push6(corners[at], corners[at + 1], r, g, b, a)
    return
  }
  const points: ScreenPoint[] =
    marker.kind === 'circle'
      ? circlePoints(marker.center, marker.radius)
      : [...marker.points]
  if (points.length < 3) return
  out.reserve((points.length - 2) * 3 * EDGE_VERTEX_FLOATS)
  for (let index = 1; index < points.length - 1; index++) {
    out.push6(points[0].x, points[0].y, r, g, b, a)
    out.push6(points[index].x, points[index].y, r, g, b, a)
    out.push6(points[index + 1].x, points[index + 1].y, r, g, b, a)
  }
}

function circlePoints(center: ScreenPoint, radius: number): ScreenPoint[] {
  const count = Math.max(8, Math.min(48, Math.ceil(radius * 2)))
  const points: ScreenPoint[] = []
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2
    points.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius
    })
  }
  return points
}

const TAU = Math.PI * 2

/** Records the Canvas path commands traceEdgePath emits as flat polylines. */
export class PathFlattener {
  paths: number[][] = []
  private current: number[] | null = null

  reset(): void {
    this.paths = []
    this.current = null
  }

  moveTo(x: number, y: number): void {
    this.current = [x, y]
    this.paths.push(this.current)
  }

  lineTo(x: number, y: number): void {
    if (this.current === null) this.moveTo(x, y)
    else this.current.push(x, y)
  }

  closePath(): void {
    const path = this.current
    if (path) path.push(path[0], path[1])
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    const path = this.current
    if (path === null) {
      this.moveTo(x, y)
      return
    }
    const x0 = path[path.length - 2],
      y0 = path[path.length - 1]
    const length = Math.hypot(cx - x0, cy - y0) + Math.hypot(x - cx, y - cy)
    const steps = Math.max(4, Math.min(48, Math.ceil(length / 6)))
    for (let step = 1; step <= steps; step++) {
      const t = step / steps,
        u = 1 - t
      path.push(
        u * u * x0 + 2 * u * t * cx + t * t * x,
        u * u * y0 + 2 * u * t * cy + t * t * y
      )
    }
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false
  ): void {
    let sweep = endAngle - startAngle
    if (!counterclockwise) {
      if (sweep >= TAU) sweep = TAU
      else if (sweep < 0) sweep = (sweep % TAU) + TAU
    } else if (sweep <= -TAU) sweep = -TAU
    else if (sweep > 0) sweep = (sweep % TAU) - TAU
    const steps = Math.max(
      6,
      Math.min(96, Math.ceil((Math.abs(sweep) * Math.max(radius, 1)) / 6))
    )
    for (let step = 0; step <= steps; step++) {
      const angle = startAngle + (sweep * step) / steps
      this.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)
    }
  }
}
