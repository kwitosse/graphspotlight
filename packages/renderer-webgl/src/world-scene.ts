import {
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  traceEdgePath,
  type EdgeMarkerGeometry,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderNode,
  type RenderSnapshot,
  type ScreenPoint,
  type ViewportState,
  type WorldPoint
} from '@graphspotlight/renderer'

import type { ColorResolver } from './color.js'
import {
  detectUnsupportedFeatures,
  NODE_INSTANCE_FLOATS,
  PathFlattener,
  writeNodeInstances,
  type WebGLUnsupportedFeature
} from './scene.js'

/**
 * Bytes per edge instance: a(2) b(2) size(1) kind(1) as floats, then a
 * straight-alpha color as four normalized 16-bit integers.
 */
export const EDGE_INSTANCE_BYTES = 32
const FLOATS = EDGE_INSTANCE_BYTES / 4
const SHORTS = EDGE_INSTANCE_BYTES / 2

/**
 * Instance kinds, shared with the edge vertex shader. Strokes are bit flags:
 * `a` and `b` are the ends, `size` the authored width. Every later kind is a
 * marker piece: `a` is the tip, `b` its unit direction, `size` CSS pixels.
 */
export const EDGE_KIND = Object.freeze({
  capStart: 1,
  capEnd: 2,
  /** The width is CSS pixels even when authored strokes scale with zoom. */
  fixedWidth: 4,
  triangle: 8,
  diamond: 9,
  /** Circles are fans of quads; the piece index is added to this value. */
  circle: 16
})

/** Positions lose sub-pixel accuracy in 32-bit floats farther from the origin. */
const MAX_ORIGIN_DISTANCE_PIXELS = 65_536

/**
 * GPU data in world units relative to `origin`. The camera is applied in the
 * vertex shader, so pan and zoom reuse the same buffers. Only edges whose
 * shape depends on the zoom level (curves, loops, explicit anchors) are
 * rebuilt when it changes.
 */
export interface WebGLWorldScene {
  readonly origin: WorldPoint
  readonly nodes: Float32Array
  readonly nodeCount: number
  /** EDGE_INSTANCE_BYTES per instance, strokes and markers in snapshot order. */
  readonly edges: Uint8Array
  readonly edgeCount: number
  readonly unsupported: readonly WebGLUnsupportedFeature[]
  /** Returns this scene's edges for another zoom, or null if still valid. */
  readonly edgesAtZoom: (
    viewport: ViewportState
  ) => { readonly edges: Uint8Array; readonly edgeCount: number } | null
}

/** Whether the scene still places visible items accurately for this camera. */
export function sceneCoversViewport(
  scene: Pick<WebGLWorldScene, 'origin'>,
  viewport: ViewportState
): boolean {
  return (
    Math.max(
      Math.abs(viewport.center.x - scene.origin.x),
      Math.abs(viewport.center.y - scene.origin.y)
    ) *
      viewport.zoom <=
    MAX_ORIGIN_DISTANCE_PIXELS
  )
}

class InstanceWriter {
  private floats: Float32Array
  private shorts: Uint16Array
  count = 0

  constructor(capacity: number) {
    this.floats = new Float32Array(Math.max(16, capacity) * FLOATS)
    this.shorts = new Uint16Array(this.floats.buffer)
  }

  /** Straight color channels in [0, 1]. */
  push(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    size: number,
    kind: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    this.reserve(1)
    let i = this.count * FLOATS
    const { floats, shorts } = this
    floats[i++] = ax
    floats[i++] = ay
    floats[i++] = bx
    floats[i++] = by
    floats[i++] = size
    floats[i] = kind
    let j = this.count * SHORTS + 12
    shorts[j++] = r * 65535 + 0.5
    shorts[j++] = g * 65535 + 0.5
    shorts[j++] = b * 65535 + 0.5
    shorts[j] = a * 65535 + 0.5
    this.count++
  }

  copy(source: Uint8Array, from: number, to: number): void {
    this.reserve(to - from)
    new Uint8Array(this.floats.buffer).set(
      source.subarray(from * EDGE_INSTANCE_BYTES, to * EDGE_INSTANCE_BYTES),
      this.count * EDGE_INSTANCE_BYTES
    )
    this.count += to - from
  }

  bytes(): Uint8Array {
    return new Uint8Array(
      this.floats.buffer,
      0,
      this.count * EDGE_INSTANCE_BYTES
    )
  }

  private reserve(count: number): void {
    const needed = (this.count + count) * FLOATS
    if (needed <= this.floats.length) return
    const next = new Float32Array(Math.max(needed, this.floats.length * 2))
    next.set(this.floats)
    this.floats = next
    this.shorts = new Uint16Array(next.buffer)
  }
}

/** Convert one render snapshot into camera-independent GPU buffers. */
export function buildWorldScene<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  colors: ColorResolver,
  /** CSS-pixel minimum when stroke widths scale with zoom, else null. */
  minWorldStroke: number | null = null
): WebGLWorldScene {
  const { viewport } = snapshot
  const origin = viewport.center
  const unsupported = detectUnsupportedFeatures(snapshot as RenderSnapshot)
  const nodes = new Float32Array(snapshot.nodes.length * NODE_INSTANCE_FLOATS)
  const nodeCount = writeNodeInstances(
    nodes,
    snapshot.nodes as readonly RenderNode[],
    colors,
    1,
    -origin.x,
    -origin.y
  )
  const geometries = resolveEdgeGeometries(snapshot)
  const zoomDependent = zoomDependentEdges(snapshot, geometries)
  const writeEdge = createEdgeWriter(
    snapshot,
    colors,
    origin,
    minWorldStroke
  )
  const out = new InstanceWriter(snapshot.edges.length)
  // Instance offsets of each zoom-dependent edge, to splice in its next shape.
  const splices: { edge: RenderEdge<EdgeData>; from: number; to: number }[] = []
  for (const edge of snapshot.edges) {
    const from = out.count
    writeEdge(out, edge, geometries.get(edge.key), viewport)
    if (zoomDependent.has(edge)) splices.push({ edge, from, to: out.count })
  }
  const edges = out.bytes()
  const edgeCount = out.count
  const dynamicEdges =
    splices.length === snapshot.edges.length
      ? snapshot.edges
      : splices.map(({ edge }) => edge)
  return {
    origin,
    nodes,
    nodeCount,
    edges,
    edgeCount,
    unsupported,
    edgesAtZoom(next) {
      if (splices.length === 0) return null
      const shapes = resolveEdgeGeometries({
        ...snapshot,
        viewport: next,
        edges: dynamicEdges
      })
      const spliced = new InstanceWriter(edgeCount)
      let copied = 0
      for (const { edge, from, to } of splices) {
        if (from > copied) spliced.copy(edges, copied, from)
        writeEdge(spliced, edge, shapes.get(edge.key), next)
        copied = to
      }
      if (edgeCount > copied) spliced.copy(edges, copied, edgeCount)
      return { edges: spliced.bytes(), edgeCount: spliced.count }
    }
  }
}

/**
 * Straight lines and routes keep their shape at every zoom, because node
 * bodies scale with it. Curves, loops and anchor stubs have sizes in CSS
 * pixels. Edges between the same nodes share one fan, so they stay together.
 */
function zoomDependentEdges<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  geometries: ReadonlyMap<string, EdgePathGeometry>
): ReadonlySet<RenderEdge<EdgeData>> {
  const result = new Set<RenderEdge<EdgeData>>()
  for (const edge of snapshot.edges) {
    const kind = geometries.get(edge.key)?.kind
    if (
      kind === 'quadratic' ||
      kind === 'loop' ||
      edge.sourceAnchor !== undefined ||
      edge.targetAnchor !== undefined ||
      edge.style.startMarker?.shape === 'bar' ||
      edge.style.endMarker?.shape === 'bar'
    )
      result.add(edge)
  }
  if (result.size === 0 || result.size === snapshot.edges.length) return result
  const partners = new Map<string, Set<string>>()
  for (const { sourceKey, targetKey } of result) {
    addPartner(partners, sourceKey, targetKey)
    addPartner(partners, targetKey, sourceKey)
  }
  for (const edge of snapshot.edges)
    if (partners.get(edge.sourceKey)?.has(edge.targetKey)) result.add(edge)
  return result
}

function addPartner(
  partners: Map<string, Set<string>>,
  from: string,
  to: string
): void {
  const known = partners.get(from)
  if (known) known.add(to)
  else partners.set(from, new Set([to]))
}

function createEdgeWriter(
  snapshot: RenderSnapshot,
  colors: ColorResolver,
  origin: WorldPoint,
  minWorldStroke: number | null
) {
  const arrows = snapshot.displayDetail?.arrows ?? true
  const flattener = new PathFlattener()
  return (
    out: InstanceWriter,
    edge: RenderEdge,
    geometry: EdgePathGeometry | undefined,
    viewport: ViewportState
  ): void => {
    const { style } = edge
    if (geometry === undefined || !style.visible || style.opacity <= 0) return
    const [r, g, b, alpha] = colors(style.stroke)
    const a = alpha * Math.min(1, style.opacity)
    if (a <= 0) return
    // Shared geometry is in CSS pixels at `viewport`; undo that camera.
    const { zoom } = viewport
    const shiftX = viewport.center.x - origin.x - viewport.width / 2 / zoom
    const shiftY = viewport.center.y - origin.y - viewport.height / 2 / zoom
    const stroke = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      width: number,
      kind: number
    ) => {
      if (x0 === x1 && y0 === y1) return
      out.push(
        x0 / zoom + shiftX,
        y0 / zoom + shiftY,
        x1 / zoom + shiftX,
        y1 / zoom + shiftY,
        width,
        kind,
        r,
        g,
        b,
        a
      )
    }
    if (style.strokeWidth > 0) {
      if (geometry.kind === 'line')
        stroke(
          geometry.source.x,
          geometry.source.y,
          geometry.target.x,
          geometry.target.y,
          style.strokeWidth,
          EDGE_KIND.capStart | EDGE_KIND.capEnd
        )
      else {
        flattener.reset()
        traceEdgePath(flattener, geometry)
        // Only path ends get caps, so translucent curves keep one alpha.
        for (const path of flattener.paths)
          for (let index = 2; index < path.length; index += 2)
            stroke(
              path[index - 2],
              path[index - 1],
              path[index],
              path[index + 1],
              style.strokeWidth,
              (index === 2 ? EDGE_KIND.capStart : 0) |
                (index === path.length - 2 ? EDGE_KIND.capEnd : 0)
            )
      }
    }
    for (const marker of resolveEdgeMarkerGeometries(edge, geometry, arrows)) {
      if (marker.kind === 'segment') {
        // Bars are as thick as the painted stroke, and at least one pixel.
        const thickness =
          minWorldStroke === null
            ? marker.strokeWidth
            : Math.max(1, minWorldStroke, style.strokeWidth * zoom)
        stroke(
          marker.source.x,
          marker.source.y,
          marker.target.x,
          marker.target.y,
          thickness,
          EDGE_KIND.capStart | EDGE_KIND.capEnd | EDGE_KIND.fixedWidth
        )
        continue
      }
      const { tip } = marker
      const back = markerBack(marker)
      const dx = tip.x - back.x,
        dy = tip.y - back.y
      const length = Math.hypot(dx, dy)
      if (!(length > 0)) continue
      const piece = (size: number, kind: number) =>
        out.push(
          tip.x / zoom + shiftX,
          tip.y / zoom + shiftY,
          dx / length,
          dy / length,
          size,
          kind,
          r,
          g,
          b,
          a
        )
      if (marker.kind === 'circle') {
        const pieces = Math.ceil((circleSides(marker.radius) - 2) / 2)
        for (let index = 0; index < pieces; index++)
          piece(marker.radius * 2, EDGE_KIND.circle + index)
      } else if (marker.shape === 'diamond') piece(length, EDGE_KIND.diamond)
      else
        piece(
          Math.hypot(tip.x - marker.points[1].x, tip.y - marker.points[1].y),
          EDGE_KIND.triangle
        )
    }
  }
}

/** A point straight behind the tip, which gives the marker's direction. */
function markerBack(
  marker: Exclude<EdgeMarkerGeometry, { kind: 'segment' }>
): ScreenPoint {
  if (marker.kind === 'circle') return marker.center
  if (marker.shape === 'diamond') return marker.points[2]
  const [, left, right] = marker.points
  return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
}

/** The same polygon resolution the edge vertex shader derives from the size. */
function circleSides(radius: number): number {
  return Math.max(8, Math.min(48, Math.ceil(radius * 2)))
}
