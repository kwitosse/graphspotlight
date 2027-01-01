import {
  resolveEdgeMarkerGeometries,
  traceEdgePath,
  type EdgeMarkerGeometry,
  type EdgePathGeometry,
  type RenderEdge,
  type RenderNode,
  type RenderSnapshot,
  type ResolvedEdgeStyle,
  type ScreenPoint,
  type ViewportState,
  type WorldPoint
} from '@graphspotlight/renderer'
import {
  HALO_OPACITY,
  strokedEdgeGeometry,
  trimsEdgeStroke
} from '@graphspotlight/renderer/internal'
import {
  addEdgesOf,
  createEdgeShaper,
  edgeEndPlaces,
  drawnNode,
  isZoomDependentEdge,
  largestSizeZoom,
  markerTriangles,
  nodeBodyExtent,
  paintedNodeShape,
  recordChanges,
  sameNodeBody,
  translucentTrim,
  type EdgeDrawing,
  type RecordChanges
} from '@graphspotlight/renderer/internal'

import type { ColorResolver, RgbaColor } from './color.js'
import { createMarkWriter, type MarkSink } from './edge-marks.js'
import {
  hasDash,
  NODE_INSTANCE_FLOATS,
  nodeInstanceCount,
  packOpacity,
  PathFlattener,
  writeNodeInstance
} from './scene.js'

/**
 * Bytes per edge instance: a(2) b(2) size(1) kind(1) as floats, then a
 * straight-alpha color as four normalized 16-bit integers.
 */
export const EDGE_INSTANCE_BYTES = 32
export const EDGE_INSTANCE_FLOATS = EDGE_INSTANCE_BYTES / 4
const FLOATS = EDGE_INSTANCE_FLOATS
const SHORTS = EDGE_INSTANCE_BYTES / 2

/**
 * Instance kinds, shared with the edge vertex shader. Strokes are bit flags:
 * `a` and `b` are the ends, `size` the authored width. Every later kind is a
 * marker piece: `a` is the tip, `b` its unit direction, `size` CSS pixels.
 * A negative kind is a triangle of a marker with any shape. Its corners are six
 * bytes, three in the second value of `b` and three in the kind, in lengths of
 * `size`. The first value of `b` is the angle of the marker.
 */
export const EDGE_KIND = Object.freeze({
  capStart: 1,
  capEnd: 2,
  /** The width is CSS pixels even when authored strokes scale with zoom. */
  fixedWidth: 4,
  /** The end lies below an arrow, so the stroke stops before its tip. */
  trimStart: 8,
  trimEnd: 16,
  triangle: 32,
  diamond: 33,
  /** Circles are fans of quads; the piece index is added to this value. */
  circle: 64,
  /**
   * Added to the flags of a stroke that repeats a picture. The color then holds
   * the number of the picture, the opacity and how far along the path it starts.
   */
  pattern: 128,
  /** The fraction of the kind says how much both ends lean, see `packTurns`. */
  joined: 256
})

/** Steps per CSS pixel, and per end of a stroke, of the trims in a kind. */
export const TRIM_STEPS = 4
export const TRIM_RANGE = 256

/**
 * A see-through stroke ends below its whole arrow. The fraction of its kind
 * says how far from the tip: two bytes, first for the start, then for the end.
 */
function packTrim(pixels: number, endpoint: 'start' | 'end'): number {
  const steps = Math.min(TRIM_RANGE - 1, Math.round(pixels * TRIM_STEPS))
  return steps / (endpoint === 'start' ? TRIM_RANGE : TRIM_RANGE * TRIM_RANGE)
}

/** Steps of a turn. More would not fit next to the kind in a 32-bit float. */
export const TURN_STEPS = 63

/** Two numbers from -1 to 1 in a fraction of 14 bits. */
function packTurns(start: number, end: number): number {
  const steps = (turn: number) => Math.round(turn * TURN_STEPS) + TURN_STEPS + 1
  return (steps(start) + steps(end) / 128) / 128
}

/** Positions lose sub-pixel accuracy in 32-bit floats farther from the origin. */
const MAX_ORIGIN_DISTANCE_PIXELS = 65_536

/** Whether positions relative to `origin` are accurate for this camera. */
function originCovers(origin: WorldPoint, viewport: ViewportState): boolean {
  return (
    Math.max(
      Math.abs(viewport.center.x - origin.x),
      Math.abs(viewport.center.y - origin.y)
    ) *
      viewport.zoom <=
    MAX_ORIGIN_DISTANCE_PIXELS
  )
}

/** Instances to upload again, from and up to these positions. */
export type InstanceRange = readonly [from: number, to: number]

export interface WorldSceneUpdate {
  /** Only if it was asked for and is worth using. */
  readonly changes?: SceneChanges
  readonly nodes: readonly InstanceRange[]
  readonly edges: readonly InstanceRange[]
}

/** What changed items looked like before an update, by their place. */
export interface SceneChanges {
  /** False if too much changed to record it. */
  complete: boolean
  readonly nodes: Map<number, Float32Array>
  readonly edges: Map<number, Float32Array>
}

/** What a node shows besides its body. */
export interface NodeParts {
  /** Shape code of the picture that fills the body, or 0. */
  readonly bodyPicture: number
  /** Instances without the position of the node. */
  readonly floats: Float32Array
  readonly count: number
  /** Whether the parts take the place of the body. */
  readonly replacesBody?: boolean
  /** Other colors for the body. */
  readonly body?: RenderNode
}

/** A picture that repeats along an edge. */
export interface EdgePattern {
  readonly picture: number
  /** Size across the edge in CSS pixels. */
  readonly width: number
  /** The line width that arrows shorten. */
  readonly strokeWidth: number
  /** Whether the ends of the edge are round, as those of dashes. */
  readonly round: boolean
}

/** Icons, images and badges. Without it, they are not part of the scene. */
export interface ScenePictures {
  accepts(theme: RenderSnapshot['theme']): boolean
  /** Undefined if a node is only a body. */
  partsOf(node: RenderNode): NodeParts | undefined
  /** Undefined for a plain line. */
  patternOf(edge: RenderEdge): EdgePattern | undefined
  /** Undefined for an edge without a ready-made style. */
  drawingOf(edge: RenderEdge): SceneEdgeDrawing | undefined
  /** The graph that the next edges belong to. */
  show(snapshot: RenderSnapshot): void
  /** Milliseconds of motion for styles that move. */
  readonly time: number
  /** Whether it can draw dashes. */
  readonly dashes: boolean
}

/** A ready-made edge style. Its shape depends on the zoom. */
export interface SceneEdgeDrawing {
  readonly animated: boolean
  readonly readsNodes: boolean
  draw(geometry: EdgePathGeometry): EdgeDrawing
}

const NO_UPDATE: WorldSceneUpdate = Object.freeze({ nodes: [], edges: [] })
const NO_PLACES: ReadonlySet<number> = new Set()
const NOT_MOVED: ReadonlyMap<number, InstanceRange> = new Map()
/** With more changed items than this, a complete paint is simpler. */
const MAX_TRACKED = 2_000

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

  copy(source: InstanceWriter, from: number, to: number): void {
    this.reserve(to - from)
    this.floats.set(
      source.floats.subarray(from * FLOATS, to * FLOATS),
      this.count * FLOATS
    )
    this.count += to - from
  }

  /** Empty instances cover no pixel. */
  pushEmpty(count: number): void {
    this.reserve(count)
    this.clear(this.count, this.count + count)
    this.count += count
  }

  clear(from: number, to: number): void {
    this.floats.fill(0, from * FLOATS, to * FLOATS)
  }

  /** Overwrites instances from `at`, without changing the count. */
  replace(at: number, source: InstanceWriter): void {
    this.floats.set(
      source.floats.subarray(0, source.count * FLOATS),
      at * FLOATS
    )
  }

  /** Colors are packed into the last two of FLOATS. */
  view(): Float32Array {
    return this.floats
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
    this.resize(Math.max(needed, this.floats.length * 2))
  }

  /** Gives back what a new scene does not need, but leaves room for changes. */
  trim(): void {
    const enough = (Math.ceil(this.count * 1.05) + 16) * FLOATS
    if (enough < this.floats.length) this.resize(enough)
  }

  private resize(length: number): void {
    const { floats } = this
    this.floats = new Float32Array(length)
    this.floats.set(floats.subarray(0, this.count * FLOATS))
    this.shorts = new Uint16Array(this.floats.buffer)
  }
}

/**
 * GPU data in world units relative to `origin`. The camera is applied in the
 * vertex shader, so pan and zoom reuse the same buffers. Only edges whose
 * shape depends on the zoom level (curves, loops, explicit anchors) are
 * rebuilt when it changes. When a few items change, only theirs are rewritten.
 *
 * Every item keeps the instances it got when the scene was built. Raised items
 * leave theirs empty and follow at the end, so they cover all others. An item
 * that needs more instances than it has, for example for a glow, also moves to
 * the end, but the runs still paint it at its place.
 */
export class WorldScene {
  readonly origin: WorldPoint
  nodes: Float32Array
  nodeCount: number
  private readonly nodeBase: readonly RenderNode[]
  private readonly edgeBase: readonly RenderEdge[]
  private readonly parallelEdges: RenderSnapshot['theme']['parallelEdges']
  private readonly arrows: boolean
  /** First instance of each node, and the end of the last one. */
  private readonly nodeStarts: Uint32Array
  /** Instances in paint order. */
  nodeRuns: readonly InstanceRange[]
  edgeRuns: readonly InstanceRange[]
  private writer: InstanceWriter
  /** First instance of each edge, and the end of the last one. */
  private edgeStarts: Uint32Array
  private readonly zoomPlaces: readonly number[] = []
  /** The same and all edges at nodes with a largest size. */
  private readonly heldPlaces: readonly number[] = []
  /** From this zoom on, the largest size holds back at least one node. */
  private readonly heldFrom = Infinity
  private zoom: number
  // Places whose instances differ from the base records.
  private dirtyNodes: ReadonlySet<number> = NO_PLACES
  private dirtyEdges: ReadonlySet<number> = NO_PLACES
  private raisedNodes: readonly number[] = []
  private raisedEdges: readonly number[] = []
  private activeZoomDependent = false
  /** Edges whose style moves, and those that show the color of their nodes. */
  private readonly movingPlaces: readonly number[] = []
  private readonly hasNodeColors: boolean = false
  /** How many edges have a ready-made style. */
  drawnEdges = 0
  private time = 0
  private activeMoving = false
  /** Where items are that moved out of their place. */
  private movedNodes: ReadonlyMap<number, InstanceRange> = NOT_MOVED
  private movedEdges: ReadonlyMap<number, InstanceRange> = NOT_MOVED
  private currentNodes: RenderSnapshot['nodes']
  private currentEdges: RenderSnapshot['edges']
  private readonly writeEdge: ReturnType<typeof createEdgeWriter>
  private readonly scratch = new InstanceWriter(16)

  constructor(
    snapshot: RenderSnapshot,
    private readonly colors: ColorResolver,
    /** CSS-pixel minimum when stroke widths scale with zoom, else null. */
    private readonly minWorldStroke: number | null = null,
    private readonly pictures: ScenePictures | null = null
  ) {
    this.origin = snapshot.viewport.center
    this.zoom = snapshot.viewport.zoom
    this.parallelEdges = snapshot.theme.parallelEdges
    this.arrows = snapshot.displayDetail?.arrows ?? true
    this.writeEdge = createEdgeWriter(
      this.arrows,
      colors,
      this.origin,
      minWorldStroke,
      pictures
    )
    const nodes = recordChanges(snapshot.nodes)
    const edges = recordChanges(snapshot.edges)
    this.nodeBase = nodes.base
    this.edgeBase = edges.base

    const count = nodes.base.length
    const nodeStarts = (this.nodeStarts = new Uint32Array(count + 1))
    const nodeAt = (place: number) =>
      nodes.changed.get(place) ?? nodes.base[place]
    for (let place = 0; place < count; place++)
      nodeStarts[place + 1] =
        nodeStarts[place] + this.countInstances(nodeAt(place))
    this.nodeCount = nodeStarts[count]
    this.nodes = new Float32Array(this.nodeCount * NODE_INSTANCE_FLOATS)
    for (let place = 0; place < count; place++)
      this.writeNode(nodeStarts[place], nodeAt(place))
    this.nodeRuns = paintRuns(nodeStarts, [], this.nodeCount)

    const { fans, shapeAt } = createEdgeShaper(snapshot)
    const writer = (this.writer = new InstanceWriter(edges.base.length))
    const writeLine = createLineWriter(
      nodes,
      edgeEndPlaces(edges, nodes),
      this.arrows,
      colors,
      this.origin,
      pictures,
      this.zoom
    )
    const starts = (this.edgeStarts = new Uint32Array(edges.base.length + 1))
    const zoomPlaces: number[] = []
    const heldPlaces: number[] = []
    const heldFrom = heldFromOf(edges, nodes)
    const movingPlaces: number[] = []
    for (let place = 0; place < edges.base.length; place++) {
      const edge = edges.changed.get(place) ?? edges.base[place]
      if (
        (fans === null || fans.at(place).count === 1) &&
        writeLine(writer, edge, place)
      ) {
        starts[place + 1] = writer.count
        if (heldFrom && heldFrom[place] < Infinity) heldPlaces.push(place)
        continue
      }
      const shape = shapeAt(place)
      this.writeEdge(writer, edge, shape, snapshot.viewport)
      const drawing = pictures?.drawingOf(edge)
      if (drawing) this.drawnEdges++
      if (drawing?.animated) movingPlaces.push(place)
      if (drawing?.readsNodes) this.hasNodeColors = true
      // A dragged edge can need more instances soon.
      if (edges.changed.has(place))
        writer.pushEmpty(writer.count - starts[place])
      else if (drawing?.animated)
        writer.pushEmpty(spareFor(writer.count - starts[place]))
      starts[place + 1] = writer.count
      const dependent =
        !!drawing || isZoomDependent(edge, shape.kind, this.minWorldStroke)
      if (dependent) zoomPlaces.push(place)
      if (dependent || (heldFrom && heldFrom[place] < Infinity))
        heldPlaces.push(place)
    }
    writer.trim()
    this.zoomPlaces = zoomPlaces
    this.heldPlaces = heldPlaces
    if (heldFrom)
      for (const zoom of heldFrom)
        if (zoom < this.heldFrom) this.heldFrom = zoom
    this.movingPlaces = movingPlaces
    this.time = pictures?.time ?? 0
    this.edgeRuns = paintRuns(starts, [], writer.count)
    this.currentNodes = nodes.base
    this.currentEdges = edges.base
    this.dirtyNodes = new Set(nodes.changed.keys())
    this.dirtyEdges = new Set(edges.changed.keys())
  }

  /** By how much edges with an old shape are too large or too small now. */
  zoomDrift({ zoom }: ViewportState): number {
    return Math.max(zoom / this.zoom, this.zoom / zoom)
  }

  get edgeCount(): number {
    return this.writer.count
  }

  /** EDGE_INSTANCE_BYTES per instance, strokes and markers in paint order. */
  get edges(): Uint8Array {
    return this.writer.bytes()
  }

  /** The instances of one item. */
  look(kind: 'nodes' | 'edges', place: number): Float32Array {
    const [from, to] = this.rangeOf(kind, place)
    return kind === 'nodes'
      ? this.nodes.slice(from * NODE_INSTANCE_FLOATS, to * NODE_INSTANCE_FLOATS)
      : this.writer.view().slice(from * FLOATS, to * FLOATS)
  }

  inPaintOrder(kind: 'nodes' | 'edges', places: Iterable<number>): number[] {
    const raised = kind === 'nodes' ? this.raisedNodes : this.raisedEdges
    const last = new Set(raised)
    const all = new Set(places)
    return [
      ...[...all].filter((place) => !last.has(place)).sort((a, b) => a - b),
      ...raised.filter((place) => all.has(place))
    ]
  }

  /** The instances of all other items, in paint order. */
  runsWithout(
    kind: 'nodes' | 'edges',
    places: Iterable<number>
  ): InstanceRange[] {
    const gaps = Array.from(places, (place) => this.rangeOf(kind, place)).sort(
      (a, b) => a[0] - b[0]
    )
    const result: InstanceRange[] = []
    for (const [from, to] of kind === 'nodes' ? this.nodeRuns : this.edgeRuns) {
      let done = from
      for (const [start, end] of gaps) {
        if (end <= done || start >= to) continue
        if (start > done) result.push([done, start])
        done = end
      }
      if (done < to) result.push([done, to])
    }
    return result
  }

  private rangeOf(kind: 'nodes' | 'edges', place: number): InstanceRange {
    const nodes = kind === 'nodes'
    const starts = nodes ? this.nodeStarts : this.edgeStarts
    return (
      (nodes ? this.movedNodes : this.movedEdges).get(place) ?? [
        starts[place],
        starts[place + 1]
      ]
    )
  }

  /** Whether this scene can be updated to the snapshot. */
  accepts(snapshot: RenderSnapshot): boolean {
    return (
      recordChanges(snapshot.nodes).base === this.nodeBase &&
      recordChanges(snapshot.edges).base === this.edgeBase &&
      snapshot.theme.parallelEdges === this.parallelEdges &&
      this.pictures?.accepts(snapshot.theme) !== false &&
      (snapshot.displayDetail?.arrows ?? true) === this.arrows &&
      originCovers(this.origin, snapshot.viewport)
    )
  }

  /**
   * Rewrites what changed. Returns null if the scene must be built again. With
   * `track` it also tells what the changed items looked like before. Without
   * `reshape`, curves and loops that depend on the zoom keep their old shape.
   */
  update(
    snapshot: RenderSnapshot,
    track = false,
    reshape = true
  ): WorldSceneUpdate | null {
    const zoomed = this.zoom !== snapshot.viewport.zoom
    const changed =
      this.currentNodes !== snapshot.nodes ||
      this.currentEdges !== snapshot.edges
    const dependent =
      Math.max(this.zoom, snapshot.viewport.zoom) > this.heldFrom
        ? this.heldPlaces
        : this.zoomPlaces
    if (reshape) this.zoom = snapshot.viewport.zoom
    this.pictures?.show(snapshot)
    const time = this.pictures?.time ?? 0
    const later = this.time !== time
    this.time = time
    const reshaped = reshape && zoomed && dependent.length > 0
    const moved = later && this.movingPlaces.length > 0
    if (
      !changed &&
      !reshaped &&
      !moved &&
      !(reshape && zoomed && this.activeZoomDependent) &&
      !(later && this.activeMoving)
    )
      return NO_UPDATE
    const changes: SceneChanges | undefined =
      track && !(reshape && zoomed) && !moved && !(later && this.activeMoving)
        ? { complete: true, nodes: new Map(), edges: new Map() }
        : undefined
    const nodes = changed ? this.updateNodes(snapshot, changes) : []
    if (nodes === null) return null
    const rewritten = reshaped
      ? this.reshapeEdges(snapshot, dependent, true)
      : moved
        ? this.reshapeEdges(snapshot, this.movingInView(snapshot))
        : []
    const edges = this.updateEdges(snapshot, changes)
    if (edges === null) return null
    this.currentNodes = snapshot.nodes
    this.currentEdges = snapshot.edges
    return {
      nodes,
      edges: rewritten
        ? mergeRanges([...rewritten, ...edges])
        : [[0, this.writer.count]],
      ...(changes?.complete && { changes })
    }
  }

  private updateNodes(
    snapshot: RenderSnapshot,
    changes: SceneChanges | undefined
  ): InstanceRange[] | null {
    const { base, changed, raised } = recordChanges(snapshot.nodes)
    const places = new Set([
      ...this.dirtyNodes,
      ...this.raisedNodes,
      ...changed.keys(),
      ...raised
    ])
    const hidden = new Set(raised)
    const { nodeStarts } = this
    const painted = () =>
      copyPainted(
        places,
        nodeStarts,
        this.movedNodes,
        this.nodes,
        NODE_INSTANCE_FLOATS
      )
    const before = changes && painted()
    const tail = nodeStarts[base.length]
    const nodeAt = (place: number) => changed.get(place) ?? base[place]
    const written: InstanceRange[] = []
    const moved: number[] = []
    for (const place of places) {
      const from = nodeStarts[place],
        to = nodeStarts[place + 1]
      let count = 0
      if (!hidden.has(place)) {
        count = this.countInstances(nodeAt(place))
        if (count > to - from) {
          moved.push(place)
          count = 0
        } else this.writeNode(from, nodeAt(place))
      }
      this.nodes.fill(
        0,
        (from + count) * NODE_INSTANCE_FLOATS,
        to * NODE_INSTANCE_FLOATS
      )
      written.push([from, to])
    }
    if (moved.length > MAX_MOVED) return null
    moved.sort((a, b) => a - b)
    const last = [...moved, ...raised]
    let size = tail
    for (const place of last) size += this.countInstances(nodeAt(place))
    size *= NODE_INSTANCE_FLOATS
    if (size > this.nodes.length) {
      const next = new Float32Array(size + 64 * NODE_INSTANCE_FLOATS)
      next.set(this.nodes)
      this.nodes = next
    }
    this.nodeCount = tail
    const gaps = last.map((place): PaintGap => {
      const from = this.nodeCount
      this.nodeCount += this.writeNode(from, nodeAt(place))
      return { place, from, to: this.nodeCount }
    })
    this.nodeRuns = paintRuns(
      nodeStarts,
      gaps.slice(0, moved.length),
      this.nodeCount
    )
    // Moved items stay in the runs only while they are written again.
    this.dirtyNodes = new Set([...changed.keys(), ...moved])
    this.raisedNodes = raised
    this.movedNodes = rangesByPlace(gaps)
    if (changes) addChanges(changes, 'nodes', before, painted())
    return [...mergeRanges(written), [tail, this.nodeCount]]
  }

  private updateEdges(
    snapshot: RenderSnapshot,
    changes: SceneChanges | undefined
  ): InstanceRange[] | null {
    const nodes = recordChanges(snapshot.nodes)
    const edges = recordChanges(snapshot.edges)
    const { changed, raised } = edges
    const dirty = new Set(changed.keys())
    // A larger or differently shaped node also moves the ends of its edges.
    const reshaped: number[] = []
    for (const [place, node] of nodes.changed)
      if (
        !sameNodeBody(node, nodes.base[place]) ||
        (this.hasNodeColors && node.style.fill !== nodes.base[place].style.fill)
      )
        reshaped.push(place)
    addEdgesOf(reshaped, edgeEndPlaces(edges, nodes), nodes.base.length, dirty)
    const { writer, scratch, edgeStarts } = this
    const { edgeAt, endsAt, shapeAt } = createEdgeShaper(snapshot)
    const hidden = new Set(raised)
    const tail = edgeStarts[edgeStarts.length - 1]
    const written: InstanceRange[] = []
    const moved: number[] = []
    let zoomDependent = false
    let moving = false
    const prepare = (place: number): boolean => {
      const edge = edgeAt(place)
      if (hasDash(edge) && !this.pictures?.dashes) return false
      const shape = shapeAt(place)
      const drawing = this.pictures?.drawingOf(edge)
      moving ||= drawing?.animated === true
      zoomDependent ||=
        !!drawing ||
        isZoomDependent(edge, shape.kind, this.minWorldStroke) ||
        endsAt(place).some((node) => largestSizeZoom(node) < Infinity)
      scratch.count = 0
      this.writeEdge(scratch, edge, shape, snapshot.viewport)
      return true
    }
    const places = new Set([
      ...this.dirtyEdges,
      ...this.raisedEdges,
      ...dirty,
      ...raised
    ])
    const painted = () =>
      copyPainted(places, edgeStarts, this.movedEdges, writer.view(), FLOATS)
    const before = changes && painted()
    for (const place of places) {
      const from = edgeStarts[place],
        to = edgeStarts[place + 1]
      let count = 0
      if (!hidden.has(place)) {
        if (!prepare(place)) return null
        if (scratch.count > to - from) moved.push(place)
        else {
          writer.replace(from, scratch)
          count = scratch.count
        }
      }
      writer.clear(from + count, to)
      written.push([from, to])
    }
    if (moved.length > MAX_MOVED) return null
    writer.count = tail
    const gaps = moved
      .sort((a, b) => a - b)
      .map((place): PaintGap => {
        const from = writer.count
        prepare(place)
        writer.copy(scratch, 0, scratch.count)
        return { place, from, to: writer.count }
      })
    const raisedGaps: PaintGap[] = []
    for (const place of raised) {
      if (!prepare(place)) return null
      const from = writer.count
      writer.copy(scratch, 0, scratch.count)
      raisedGaps.push({ place, from, to: writer.count })
    }
    this.dirtyEdges = new Set([...dirty, ...moved])
    this.raisedEdges = raised
    this.activeZoomDependent = zoomDependent
    this.activeMoving = moving
    this.edgeRuns = paintRuns(edgeStarts, gaps, writer.count)
    this.movedEdges = rangesByPlace([...gaps, ...raisedGaps])
    if (changes) addChanges(changes, 'edges', before, painted())
    return [...mergeRanges(written), [tail, writer.count]]
  }

  /**
   * Writes these edges again and returns where. If one of them needs more
   * instances than it has, all edges move, and it returns null.
   */
  private reshapeEdges(
    snapshot: RenderSnapshot,
    reshaped: readonly number[],
    zoomed = false
  ): InstanceRange[] | null {
    const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
    // With many of them, a second attempt would cost more than it saves.
    const few = !zoomed || reshaped.length < this.edgeBase.length / 8
    if (few) {
      const { writer, scratch, edgeStarts } = this
      const written: InstanceRange[] = []
      for (const place of reshaped) {
        scratch.count = 0
        this.writeEdge(
          scratch,
          edgeAt(place),
          shapeAt(place),
          snapshot.viewport
        )
        const from = edgeStarts[place],
          to = edgeStarts[place + 1]
        if (scratch.count > to - from) break
        writer.replace(from, scratch)
        writer.clear(from + scratch.count, to)
        written.push([from, to])
      }
      if (written.length === reshaped.length) return written
    }
    const { writer, edgeStarts } = this
    const next = new InstanceWriter(writer.count)
    const starts = new Uint32Array(edgeStarts.length)
    let done = 0
    const keep = (until: number) => {
      const shift = next.count - edgeStarts[done]
      next.copy(writer, edgeStarts[done], edgeStarts[until])
      for (let place = done; place <= until; place++)
        starts[place] = edgeStarts[place] + shift
      done = until
    }
    const animated = new Set(this.movingPlaces)
    for (const place of reshaped) {
      keep(place)
      this.writeEdge(next, edgeAt(place), shapeAt(place), snapshot.viewport)
      const spare = edgeStarts[place + 1] - edgeStarts[place]
      const count = next.count - starts[place]
      // Room for the next zoom levels, so that the others can stay.
      const room = animated.has(place)
        ? count + spareFor(count)
        : few
          ? 2 ** Math.ceil(Math.log2(count + 1))
          : 0
      const wanted = this.dirtyEdges.has(place) ? Math.max(room, spare) : room
      if (count < wanted) next.pushEmpty(wanted - count)
      done = place + 1
      starts[done] = next.count
    }
    keep(edgeStarts.length - 1)
    this.writer = next
    this.edgeStarts = starts
    return null
  }

  /** Whether something in view moves by itself. */
  isMoving(snapshot: RenderSnapshot): boolean {
    return this.activeMoving || this.movingInView(snapshot, 1).length > 0
  }

  private movingInView(
    { viewport }: RenderSnapshot,
    most = Infinity
  ): number[] {
    const { center, zoom, width, height } = viewport
    const result: number[] = []
    for (const place of this.movingPlaces) {
      const { sourcePoint: a, targetPoint: b } = this.edgeBase[place]
      // Curves and loops leave the space between their ends.
      const around = (Math.hypot(a.x - b.x, a.y - b.y) || 200) + 20 / zoom
      if (
        Math.min(a.x, b.x) - around > center.x + width / 2 / zoom ||
        Math.max(a.x, b.x) + around < center.x - width / 2 / zoom ||
        Math.min(a.y, b.y) - around > center.y + height / 2 / zoom ||
        Math.max(a.y, b.y) + around < center.y - height / 2 / zoom
      )
        continue
      result.push(place)
      if (result.length >= most) break
    }
    return result
  }

  private partsOf(node: RenderNode): NodeParts | undefined {
    return this.pictures?.partsOf(node)
  }

  private countInstances(node: RenderNode): number {
    const count = nodeInstanceCount(node)
    const parts = count > 0 && this.partsOf(node)
    return parts ? (parts.replacesBody ? 0 : count) + parts.count : count
  }

  private writeNode(from: number, node: RenderNode): number {
    const { nodes, origin } = this
    const parts = nodeInstanceCount(node) > 0 ? this.partsOf(node) : undefined
    const count = parts?.replacesBody
      ? 0
      : writeNodeInstance(
          nodes,
          from,
          parts?.body ?? node,
          this.colors,
          1,
          -origin.x,
          -origin.y
        )
    if (!parts) return count
    const start = (from + count) * NODE_INSTANCE_FLOATS
    if (parts.bodyPicture > 0) {
      const body = start - NODE_INSTANCE_FLOATS
      nodes[body + 4] += parts.bodyPicture
      nodes[body + 6] = packOpacity(
        nodes[body + 6],
        Math.min(1, node.style.opacity)
      )
    }
    nodes.set(parts.floats, start)
    for (let part = 0; part < parts.count; part++) {
      const at = start + part * NODE_INSTANCE_FLOATS
      nodes[at] = node.position.x - origin.x
      nodes[at + 1] = node.position.y - origin.y
    }
    return count + parts.count
  }
}

/** Room for an edge that moves, whose parts come and go. */
const spareFor = (count: number) => Math.ceil(count / 4) + 8

/** In a smaller scene, the first picture has no use for a shortcut. */
const MIN_LINE_NODES = 1_000
/** Each moved item interrupts a draw call, so more of them need a new scene. */
const MAX_MOVED = 256

/** Instances after the end of the base that belong to the place of an item. */
interface PaintGap {
  readonly place: number
  readonly from: number
  readonly to: number
}

function rangesByPlace(
  gaps: readonly PaintGap[]
): ReadonlyMap<number, InstanceRange> {
  return new Map(gaps.map(({ place, from, to }) => [place, [from, to]]))
}

function copyPainted(
  places: ReadonlySet<number>,
  starts: Uint32Array,
  moved: ReadonlyMap<number, InstanceRange>,
  data: Float32Array,
  floats: number
): ReadonlyMap<number, Float32Array> | undefined {
  if (places.size > MAX_TRACKED) return undefined
  const result = new Map<number, Float32Array>()
  for (const place of places) {
    const [from, to] = moved.get(place) ?? [starts[place], starts[place + 1]]
    result.set(place, data.slice(from * floats, to * floats))
  }
  return result
}

function addChanges(
  changes: SceneChanges,
  kind: 'nodes' | 'edges',
  before: ReadonlyMap<number, Float32Array> | undefined,
  after: ReadonlyMap<number, Float32Array> | undefined
): void {
  if (!before || !after) {
    changes.complete = false
    return
  }
  for (const [place, look] of after) {
    const old = before.get(place)!
    if (!sameBits(old, look)) changes[kind].set(place, old)
  }
}

/** Compares bits, because packed colors can look like NaN. */
export function sameBits(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false
  const left = new Uint32Array(a.buffer, a.byteOffset, a.length),
    right = new Uint32Array(b.buffer, b.byteOffset, b.length)
  for (let index = 0; index < left.length; index++)
    if (left[index] !== right[index]) return false
  return true
}

/** The base with the moved items at their places, then the raised items. */
function paintRuns(
  starts: Uint32Array,
  gaps: readonly PaintGap[],
  count: number
): InstanceRange[] {
  const runs: InstanceRange[] = []
  const push = (from: number, to: number) => {
    if (to <= from) return
    const last = runs[runs.length - 1]
    if (last?.[1] === from) runs[runs.length - 1] = [last[0], to]
    else runs.push([from, to])
  }
  const tail = starts[starts.length - 1]
  let done = 0
  for (const { place, from, to } of gaps) {
    push(done, starts[place])
    push(from, to)
    done = starts[place + 1]
  }
  push(done, tail)
  push(gaps.length > 0 ? gaps[gaps.length - 1].to : tail, count)
  return runs
}

// More uploads than this cost more than one large one.
const MAX_RANGES = 64

/** Ranges of several updates can contain each other. */
export function mergeRanges(ranges: InstanceRange[]): InstanceRange[] {
  if (ranges.length < 2) return ranges
  // An item without instances starts where its neighbor starts. It has to come
  // first, or its end would cut off the range of the neighbor.
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (ranges.length > MAX_RANGES)
    return [
      [ranges[0][0], ranges.reduce((end, range) => Math.max(end, range[1]), 0)]
    ]
  const result: InstanceRange[] = []
  for (const range of ranges) {
    const last = result[result.length - 1]
    if (last && last[1] >= range[0])
      result[result.length - 1] = [last[0], Math.max(last[1], range[1])]
    else result.push(range)
  }
  return result
}

/**
 * For each edge the zoom from which on the largest size holds back one of its
 * nodes, or null if no node has one.
 */
function heldFromOf(
  edges: RecordChanges<RenderEdge>,
  nodes: RecordChanges<RenderNode>
): Float64Array | null {
  const { base, changed } = nodes
  const zooms = Float64Array.from(base, (node, place) =>
    largestSizeZoom(changed.get(place) ?? node)
  )
  if (zooms.every((zoom) => zoom === Infinity)) return null
  const ends = edgeEndPlaces(edges, nodes)
  return Float64Array.from(edges.base, (_, place) =>
    Math.min(
      zooms[ends[place * 2]] ?? Infinity,
      zooms[ends[place * 2 + 1]] ?? Infinity
    )
  )
}

/**
 * Writes a straight line between two round nodes, by far the most common edge,
 * without its shape on screen. That takes half of the time for a new scene.
 * Returns false for all others. The result is the same as from
 * `createEdgeWriter`, up to rounding.
 */
function createLineWriter(
  { base, changed }: RecordChanges<RenderNode>,
  ends: Int32Array,
  arrows: boolean,
  colors: ColorResolver,
  origin: WorldPoint,
  pictures: ScenePictures | null,
  zoom: number
): (out: InstanceWriter, edge: RenderEdge, place: number) => boolean {
  if (pictures || changed.size > 0 || base.length < MIN_LINE_NODES)
    return () => false
  const radii = Float64Array.from(base, (node) => {
    const shape = paintedNodeShape(node)
    return shape === undefined || shape === 'circle'
      ? nodeBodyExtent(drawnNode(node, zoom)).x
      : NaN
  })
  const kind = EDGE_KIND.capStart | EDGE_KIND.capEnd
  let last: ResolvedEdgeStyle | undefined
  let isPlain = false
  let hasArrow = false
  let color: readonly [number, number, number, number] = [0, 0, 0, 0]
  let alpha = 0
  return (out, edge, place) => {
    const { style, sourcePoint: a, targetPoint: b } = edge
    if (style !== last) {
      last = style
      color = colors(style.stroke)
      alpha = color[3] * Math.min(1, style.opacity)
      hasArrow =
        arrows &&
        style.arrow.size !== 0 &&
        (style.arrow.end || style.arrow.both === true)
      isPlain =
        style.visible &&
        alpha > 0 &&
        style.strokeWidth > 0 &&
        !style.haloWidth &&
        !style.curved &&
        (style.shape === undefined || style.shape === 'line') &&
        style.startMarker === undefined &&
        style.endMarker === undefined &&
        !hasDash(edge)
    }
    const source = ends[place * 2],
      target = ends[place * 2 + 1]
    if (
      !isPlain ||
      (hasArrow && (edge.directed || style.arrow.both)) ||
      source === target ||
      edge.route !== undefined ||
      edge.sourceAnchor !== undefined ||
      edge.targetAnchor !== undefined
    )
      return false
    const dx = b.x - a.x,
      dy = b.y - a.y
    const length = Math.sqrt(dx * dx + dy * dy)
    // A missing node has no radius.
    const from = radii[source] / length,
      to = radii[target] / length
    if (!(length > 0) || Number.isNaN(from + to) || from + to === 1)
      return false
    const x = a.x - origin.x,
      y = a.y - origin.y
    out.push(
      x + dx * from,
      y + dy * from,
      x + dx * (1 - to),
      y + dy * (1 - to),
      style.strokeWidth,
      kind,
      color[0],
      color[1],
      color[2],
      alpha
    )
    return true
  }
}

function createEdgeWriter(
  arrows: boolean,
  colors: ColorResolver,
  origin: WorldPoint,
  minWorldStroke: number | null,
  pictures: ScenePictures | null
) {
  const flattener = new PathFlattener()
  const writeDrawing = createDrawingWriter(colors)
  return (
    out: InstanceWriter,
    edge: RenderEdge,
    geometry: EdgePathGeometry,
    viewport: ViewportState
  ): void => {
    const { style } = edge
    if (!style.visible || style.opacity <= 0) return
    // Shared geometry is in CSS pixels at `viewport`; undo that camera.
    const { zoom } = viewport
    const shiftX = viewport.center.x - origin.x - viewport.width / 2 / zoom
    const shiftY = viewport.center.y - origin.y - viewport.height / 2 / zoom
    const camera = { zoom, shiftX, shiftY }
    const drawing = pictures?.drawingOf(edge)
    if (drawing) {
      writeDrawing(out, drawing.draw(geometry), camera, style)
      return
    }
    const color = colors(style.stroke)
    const [r, g, b] = color
    const a = color[3] * Math.min(1, style.opacity)
    if (a <= 0) return
    const stroke = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      width: number,
      kind: number,
      opacity = 1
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
        a * opacity
      )
    }
    const painted =
      minWorldStroke === null
        ? style.strokeWidth
        : Math.max(minWorldStroke, style.strokeWidth * zoom)
    const markers = resolveEdgeMarkerGeometries(
      painted !== style.strokeWidth && hasDrawnMarker(style)
        ? { ...edge, style: { ...style, strokeWidth: painted } }
        : edge,
      geometry,
      arrows
    )
    const drawn = markers.filter((marker) => marker.kind === 'path')
    const solid =
      drawn.length > 0
        ? markers.filter((marker) => marker.kind !== 'path')
        : markers
    // Below drawn markers, the shader shortens only lines that stay the same.
    const ends =
      drawn.length > 0 && isZoomDependent(edge, geometry.kind, minWorldStroke)
        ? solid
        : markers
    if (ends !== markers)
      geometry = strokedEdgeGeometry(geometry, drawn, painted)
    if (style.strokeWidth > 0) {
      let capStart: number = EDGE_KIND.capStart
      let capEnd: number = EDGE_KIND.capEnd
      // Curves are written again for every zoom, so they can end right here.
      // The shader shortens lines, because they stay the same at any zoom.
      const curved = geometry.kind === 'quadratic' || geometry.kind === 'loop'
      let cut = 0
      for (const marker of ends) {
        const trim =
          a < 1 || marker.kind === 'path'
            ? translucentTrim(style.strokeWidth, marker)
            : 0
        if (trim > 0 && curved) continue
        if (trim > 0)
          cut += packTrim(trim - style.strokeWidth / 2, marker.endpoint)
        if (trim > 0 || trimsEdgeStroke(style.strokeWidth, marker))
          if (marker.endpoint === 'start') capStart = EDGE_KIND.trimStart
          else capEnd = EDGE_KIND.trimEnd
      }
      let paths: readonly (readonly number[])[]
      if (geometry.kind === 'line') {
        const { source, target } = geometry
        paths = [[source.x, source.y, target.x, target.y]]
      } else {
        flattener.reset()
        traceEdgePath(
          flattener,
          curved && a < 1
            ? strokedEdgeGeometry(geometry, solid, style.strokeWidth, 1, a)
            : geometry
        )
        paths = flattener.paths
      }
      const strokePaths = (width: number, opacity: number) => {
        // Only path ends get caps, so translucent curves keep one alpha.
        for (const path of paths)
          for (let index = 2; index < path.length; index += 2)
            stroke(
              path[index - 2],
              path[index - 1],
              path[index],
              path[index + 1],
              width,
              opacity < 1 && drawn.length === 0
                ? 0
                : ((index === 2 ? capStart : 0) |
                    (index === path.length - 2 ? capEnd : 0)) +
                    cut,
              opacity
            )
      }
      const { haloWidth = 0 } = style
      if (haloWidth > 0)
        strokePaths(style.strokeWidth + 2 * haloWidth, HALO_OPACITY)
      const pattern = pictures?.patternOf(edge)
      if (pattern) {
        const opacity = Math.min(1, style.opacity)
        const { strokeWidth, round } = pattern
        if (!round) capStart = capEnd = cut = 0
        if (curved && !round) {
          flattener.reset()
          traceEdgePath(
            flattener,
            strokedEdgeGeometry(geometry, solid, strokeWidth)
          )
          paths = flattener.paths
        } else if (!curved && cut === 0)
          for (const marker of ends)
            if (
              marker.kind === 'path'
                ? marker.depth > 0
                : trimsEdgeStroke(strokeWidth, marker)
            ) {
              // As far as Canvas, or less for a round end.
              cut += packTrim(
                marker.kind === 'path'
                  ? marker.depth
                  : strokeWidth * (round ? 0.7 : 1.2),
                marker.endpoint
              )
              if (marker.endpoint === 'start') capStart = EDGE_KIND.trimStart
              else capEnd = EDGE_KIND.trimEnd
            }
        for (const path of paths) {
          let along = 0
          for (let index = 2; index < path.length; index += 2) {
            const [x0, y0, x1, y1] = path.slice(index - 2, index + 2)
            // Steps of a 256th graph unit, in two numbers.
            const steps = Math.round((along / zoom) * 256)
            along += Math.hypot(x1 - x0, y1 - y0)
            if (x0 === x1 && y0 === y1) continue
            const last = index === path.length - 2
            out.push(
              x0 / zoom + shiftX,
              y0 / zoom + shiftY,
              x1 / zoom + shiftX,
              y1 / zoom + shiftY,
              pattern.width,
              (EDGE_KIND.pattern |
                EDGE_KIND.fixedWidth |
                (index === 2 ? capStart : 0) |
                (last && capEnd === EDGE_KIND.trimEnd ? capEnd : 0)) +
                cut,
              pattern.picture / 65_535,
              opacity,
              Math.min(65_535, Math.floor(steps / 256)) / 65_535,
              (steps % 256) / 65_535
            )
          }
        }
      } else strokePaths(style.strokeWidth, 1)
    }
    writeMarkers(out, markers, camera, painted, [r, g, b, a])
  }
}

/** Writes a ready-made edge style. */
function createDrawingWriter(colors: ColorResolver) {
  const writeMark = createMarkWriter(colors)
  return (
    out: InstanceWriter,
    { marks, markers, markerColor }: EdgeDrawing,
    camera: MarkerCamera,
    { opacity: edgeOpacity, strokeWidth }: ResolvedEdgeStyle
  ): void => {
    const { zoom, shiftX, shiftY } = camera
    const visible = Math.min(1, edgeOpacity)
    const sink: MarkSink = {
      stroke(
        x0,
        y0,
        x1,
        y1,
        width,
        capStart,
        capEnd,
        turnStart,
        turnEnd,
        color,
        opacity
      ) {
        const alpha = color[3] * opacity * visible
        if (alpha <= 0 || width <= 0 || (x0 === x1 && y0 === y1)) return
        out.push(
          x0 / zoom + shiftX,
          y0 / zoom + shiftY,
          x1 / zoom + shiftX,
          y1 / zoom + shiftY,
          width,
          (EDGE_KIND.fixedWidth |
            (capStart ? EDGE_KIND.capStart : 0) |
            (capEnd ? EDGE_KIND.capEnd : 0) |
            EDGE_KIND.joined) +
            packTurns(turnStart, turnEnd),
          color[0],
          color[1],
          color[2],
          alpha
        )
      },
      circle(x, y, radius, color, opacity) {
        // The shader puts a circle behind its tip.
        pushCircle(out, x + radius, y, 1, 0, radius, camera, [
          color[0],
          color[1],
          color[2],
          color[3] * opacity * visible
        ])
      }
    }
    for (const mark of marks) writeMark(sink, mark)
    const [r, g, b, a] = colors(markerColor)
    if (a * visible > 0)
      writeMarkers(out, markers, camera, strokeWidth, [r, g, b, a * visible])
  }
}

function pushCircle(
  out: InstanceWriter,
  x: number,
  y: number,
  directionX: number,
  directionY: number,
  radius: number,
  { zoom, shiftX, shiftY }: MarkerCamera,
  [r, g, b, a]: RgbaColor
): void {
  const pieces = Math.ceil((circleSides(radius) - 2) / 2)
  for (let index = 0; index < pieces; index++)
    out.push(
      x / zoom + shiftX,
      y / zoom + shiftY,
      directionX,
      directionY,
      radius * 2,
      EDGE_KIND.circle + index,
      r,
      g,
      b,
      a
    )
}

interface MarkerCamera {
  readonly zoom: number
  readonly shiftX: number
  readonly shiftY: number
}

/** `painted` is the width of the line in CSS pixels. */
function writeMarkers(
  out: InstanceWriter,
  markers: readonly EdgeMarkerGeometry[],
  camera: MarkerCamera,
  painted: number,
  color: RgbaColor
): void {
  const { zoom, shiftX, shiftY } = camera
  const [r, g, b, a] = color
  for (const marker of markers) {
    if (marker.kind === 'path' || marker.kind === 'segment') {
      const { tip } = marker
      const { direction, corners } =
        marker.kind === 'path'
          ? { direction: marker.direction, corners: markerTriangles(marker) }
          : barTriangles(marker, painted)
      const angle = Math.atan2(direction.y, direction.x)
      // Behind the tip and beside it, as the shader counts.
      let size = 0
      for (let at = 0; at < corners.length; at += 2) {
        const x = tip.x - corners[at],
          y = tip.y - corners[at + 1]
        corners[at] = x * direction.x + y * direction.y
        corners[at + 1] = x * direction.y - y * direction.x
        size = Math.max(size, Math.abs(corners[at]), Math.abs(corners[at + 1]))
      }
      for (let at = 0; at < corners.length; at += 6)
        out.push(
          tip.x / zoom + shiftX,
          tip.y / zoom + shiftY,
          angle,
          packBytes(
            corners[at] / size,
            corners[at + 1] / size,
            corners[at + 2] / size
          ),
          size,
          -1 -
            packBytes(
              corners[at + 3] / size,
              corners[at + 4] / size,
              corners[at + 5] / size
            ),
          r,
          g,
          b,
          a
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
    if (marker.kind === 'circle')
      pushCircle(
        out,
        tip.x,
        tip.y,
        dx / length,
        dy / length,
        marker.radius,
        camera,
        color
      )
    else if (marker.shape === 'diamond') piece(length, EDGE_KIND.diamond)
    else
      piece(
        Math.hypot(tip.x - marker.points[1].x, tip.y - marker.points[1].y),
        EDGE_KIND.triangle
      )
  }
}

/**
 * Whether an edge has a marker that comes as triangles. The other shapes have a
 * kind of their own.
 */
function hasDrawnMarker({ startMarker, endMarker }: ResolvedEdgeStyle) {
  const isDrawn = (marker: ResolvedEdgeStyle['startMarker']) =>
    marker !== undefined &&
    (marker.hollow === true ||
      !['none', 'triangle', 'circle', 'diamond'].includes(marker.shape))
  return isDrawn(startMarker) || isDrawn(endMarker)
}

/** Bars are as thick as the painted stroke, and at least one pixel. */
function barTriangles(
  { source, target }: Extract<EdgeMarkerGeometry, { kind: 'segment' }>,
  painted: number
): { direction: ScreenPoint; corners: number[] } {
  const strokeWidth = Math.max(1, painted)
  const length = Math.hypot(target.x - source.x, target.y - source.y) || 1
  const x = (target.x - source.x) / length,
    y = (target.y - source.y) / length
  // Square ends, where Canvas has round ones.
  const cap = strokeWidth / 2
  return {
    direction: { x: -y, y: x },
    corners: markerTriangles({
      filled: false,
      strokeWidth,
      lines: [
        {
          closed: false,
          points: [
            { x: source.x - x * cap, y: source.y - y * cap },
            { x: target.x + x * cap, y: target.y + y * cap }
          ]
        }
      ]
    })
  }
}

/** The shader can shorten a line by this much. */
const MAX_TRIM = (TRIM_RANGE - 1) / TRIM_STEPS

/** Whether an edge has to be written again when the zoom changes. */
function isZoomDependent(
  edge: RenderEdge,
  kind: EdgePathGeometry['kind'],
  minWorldStroke: number | null
): boolean {
  if (isZoomDependentEdge(edge, kind)) return true
  const { style } = edge
  if (!hasDrawnMarker(style)) return false
  // Their lines are as thick as the edge.
  return (
    minWorldStroke !== null ||
    [style.startMarker, style.endMarker].some(
      (marker) =>
        marker !== undefined &&
        marker.size *
          Math.max(1, ...(marker.points ?? []).map(([back]) => back)) >
          MAX_TRIM - style.strokeWidth
    )
  )
}

/** Three numbers from -1 to 1 as three bytes. */
function packBytes(a: number, b: number, c: number): number {
  const byte = (value: number) => Math.round(value * 127) + 128
  return byte(a) * 65_536 + byte(b) * 256 + byte(c)
}

/** A point straight behind the tip, which gives the marker's direction. */
function markerBack(
  marker: Exclude<EdgeMarkerGeometry, { kind: 'segment' | 'path' }>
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
