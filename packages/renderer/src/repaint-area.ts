import type { MovedEdges } from './camera-scene.js'
import { differentEdges, differentPlaces } from './changed-places.js'
import type { RenderEdge, RenderSnapshot } from './contract.js'
import { resolveEdgeMarkerGeometries } from './edge-decorations.js'
import { FLATTEN_ERROR, flattenEdgePath } from './edge-paths.js'
import { createEdgeShaper, type EdgePathGeometry } from './edge-geometry.js'
import { sameFrame, type FadeRegion } from './interaction-fade.js'
import type { PositionedRenderLabel } from './label-rendering.js'
import { withStroke } from './moved-edges.js'
import { commonChanges, rootChanges } from './grown-records.js'
import { placeBefore } from './moved-places.js'
import { ScreenBoxes } from './packed-edges.js'
import { recordChanges } from './record-changes.js'
import {
  edgeScreenBounds,
  nodeScreenBounds,
  type ScreenBounds
} from './spatial-scene.js'
import { createScreenProjector, type ScreenPoint } from './viewport.js'

/** Side of a tile in bitmap pixels. */
const TILE = 16
/** Side of the larger tiles that `mayTouchLine` looks at, in tiles. */
const COARSE = 4
/** With a larger share of the page, a complete paint is simpler and as fast. */
const MAX_SHARE = 0.5

/** Length of the pieces in which `partsOf` looks at a line, in CSS pixels. */
const PART = 48

/** A curve that needs more straight pieces counts with its bounds. */
const MAX_PIECES = 256

/** With more changed nodes and edges than this, everything is painted. */
const MAX_CHANGES = 2_000
/** With more rectangles, looking at the rows that a line crosses is faster. */
const MAX_TESTED_RECTANGLES = 12

/**
 * With more of them, a second canvas is faster than clipping. Without a graphics
 * card that already starts at about 12, but the browser then paints at once
 * instead of after the script, so it is left to clearly scattered changes.
 */
const MAX_CLIPPED_RECTANGLES = 48

/** By page. Not shared, because an image can forbid to read both of them. */
const copies = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

/** Bounds of all nodes on the page for the last camera, by their base. */
const nodeBoxes = new WeakMap<
  object,
  { readonly camera: string; readonly boxes?: ScreenBoxes }
>()

/** An empty canvas of the same size, or null if the browser gives none. */
function openCopy(page: HTMLCanvasElement): CanvasRenderingContext2D | null {
  let copy = copies.get(page)
  if (!copy)
    copies.set(page, (copy = page.ownerDocument.createElement('canvas')))
  // This also clears it and forgets the last clip, even after an error.
  copy.width = page.width
  copy.height = page.height
  return copy.getContext('2d')
}

function pixelsOf({
  minX,
  minY,
  maxX,
  maxY
}: ScreenBounds): [number, number, number, number] {
  return [minX * TILE, minY * TILE, (maxX - minX) * TILE, (maxY - minY) * TILE]
}

const EMPTY: ScreenBounds = {
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity
}

/**
 * The tiles of a page that have to be painted again. Tiles end between bitmap
 * pixels, so clipping to them leaves no seams.
 */
export class RepaintArea {
  private readonly columns: number
  private readonly rows: number
  /** Side of a tile in CSS pixels. */
  private readonly side: number
  private readonly marks: Uint8Array
  /** Marked tiles of each row before each column. */
  private sums: Uint32Array | null = null
  private envelope: ScreenBounds = EMPTY
  /** The marked tiles as few rectangles, in tiles. */
  private rectangles: ScreenBounds[] | null = null
  private copy: CanvasRenderingContext2D | null = null
  private coarseSums: Uint32Array | null = null
  private readonly coarseColumns: number
  private readonly coarseRows: number

  constructor(
    width: number,
    height: number,
    private readonly ratio: number
  ) {
    this.side = TILE / ratio
    this.columns = Math.ceil(width / this.side)
    this.rows = Math.ceil(height / this.side)
    this.marks = new Uint8Array(this.columns * this.rows)
    this.coarseColumns = Math.ceil(this.columns / COARSE)
    this.coarseRows = Math.ceil(this.rows / COARSE)
  }

  add(bounds: ScreenBounds): void {
    this.sums = this.rectangles = this.coarseSums = this.corners = null
    this.visitBox(bounds, (row, from, to) => {
      this.marks.fill(1, row * this.columns + from, row * this.columns + to + 1)
      return false
    })
  }

  /** A straight line that reaches this far to each side. */
  addLine(a: ScreenPoint, b: ScreenPoint, reach: number): void {
    this.sums = this.rectangles = this.coarseSums = this.corners = null
    this.visitLine(a, b, reach, (row, from, to) => {
      this.marks.fill(1, row * this.columns + from, row * this.columns + to + 1)
      return false
    })
  }

  touches(bounds: ScreenBounds): boolean {
    this.sums ??= this.sumRows()
    return this.isClose(bounds) && this.visitBox(bounds, this.isMarked)
  }

  touchesLine(a: ScreenPoint, b: ScreenPoint, reach: number): boolean {
    this.sums ??= this.sumRows()
    const rectangles = (this.rectangles ??= this.mergeTiles())
    if (rectangles.length > MAX_TESTED_RECTANGLES)
      return this.partsOf(a.x, a.y, b.x, b.y, reach).length > 0
    const { side } = this
    const dx = Math.abs(b.x - a.x),
      dy = Math.abs(b.y - a.y)
    const centerX = (a.x + b.x) / 2,
      centerY = (a.y + b.y) / 2
    for (const box of rectangles) {
      const halfX = ((box.maxX - box.minX) * side) / 2 + reach,
        halfY = ((box.maxY - box.minY) * side) / 2 + reach
      const x = box.minX * side + halfX - reach - centerX,
        y = box.minY * side + halfY - reach - centerY
      if (
        Math.abs(x) <= halfX + dx / 2 &&
        Math.abs(y) <= halfY + dy / 2 &&
        Math.abs((b.x - a.x) * y - (b.y - a.y) * x) <= dx * halfY + dy * halfX
      )
        return true
    }
    return false
  }

  /**
   * A quick test that most lines of a large graph fail. Some pass it although
   * they touch nothing.
   */
  mayTouchLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    reach: number
  ): boolean {
    const sums = (this.coarseSums ??= this.sumCoarseRows())
    const side = this.side * COARSE
    const { coarseColumns: columns, coarseRows: rows } = this
    const left = Math.min(x1, x2) - reach,
      right = Math.max(x1, x2) + reach
    const slope = y1 === y2 ? 0 : (x2 - x1) / (y2 - y1)
    const last = Math.min(
      rows - 1,
      Math.floor((Math.max(y1, y2) + reach) / side)
    )
    let row = Math.max(0, Math.floor((Math.min(y1, y2) - reach) / side))
    for (; row <= last; row++) {
      let from = left,
        to = right
      if (slope !== 0) {
        // Where the line enters and leaves the row and its surroundings.
        const a = x1 + (row * side - reach - y1) * slope,
          b = x1 + ((row + 1) * side + reach - y1) * slope
        from = Math.max(from, Math.min(a, b) - reach)
        to = Math.min(to, Math.max(a, b) + reach)
      }
      const first = Math.max(0, Math.floor(from / side)),
        end = Math.min(columns - 1, Math.floor(to / side))
      const start = row * (columns + 1)
      if (first <= end && sums[start + end + 1] > sums[start + first])
        return true
    }
    return false
  }

  private corners: Uint32Array | null = null
  private readonly parts: number[] = []
  /** Ends and reach of the line that `parts` belongs to. */
  private readonly lastLine = [0, 0, 0, 0, -1]

  /**
   * The parts of a line that can show in the marked tiles, as shares of its
   * length: start, end, start, end and so on. The next call changes the list.
   */
  partsOf(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    reach: number
  ): readonly number[] {
    const { columns, rows, side, parts, lastLine: last } = this
    // A line is looked at before it is painted.
    if (
      this.corners &&
      last[0] === x1 &&
      last[1] === y1 &&
      last[2] === x2 &&
      last[3] === y2 &&
      last[4] >= reach
    )
      return parts
    const corners = (this.corners ??= this.sumCorners())
    last[0] = x1
    last[1] = y1
    last[2] = x2
    last[3] = y2
    last[4] = reach
    parts.length = 0
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / PART)
    )
    const stepX = (x2 - x1) / steps,
      stepY = (y2 - y1) / steps
    // In tiles, with the end one tile further.
    const width = columns + 1
    const left = (Math.min(0, stepX) - reach + x1) / side,
      right = (Math.max(0, stepX) + reach + x1) / side + 1,
      top = (Math.min(0, stepY) - reach + y1) / side,
      bottom = (Math.max(0, stepY) + reach + y1) / side + 1
    let isOpen = false
    for (let step = 0; step < steps; step++) {
      const x = (stepX * step) / side,
        y = (stepY * step) / side
      // Rounds down, because only places on the page are left.
      const from = Math.max(0, x + left) | 0,
        to = Math.min(columns, x + right) | 0,
        first = (Math.max(0, y + top) | 0) * width,
        end = (Math.min(rows, y + bottom) | 0) * width
      const isNear =
        from < to &&
        first < end &&
        corners[end + to] -
          corners[end + from] -
          corners[first + to] +
          corners[first + from] >
          0
      if (isNear !== isOpen) {
        parts.push(step / steps)
        isOpen = isNear
      }
    }
    if (isOpen) parts.push(1)
    return parts
  }

  /** The number of marked tiles above and to the left of each corner. */
  private sumCorners(): Uint32Array {
    const { columns, rows, marks } = this
    const sums = new Uint32Array((columns + 1) * (rows + 1))
    for (let row = 0, at = 0; row < rows; row++) {
      let sum = 0
      for (let column = 1; column <= columns; column++) {
        sum += marks[at++]
        sums[(row + 1) * (columns + 1) + column] =
          sums[row * (columns + 1) + column] + sum
      }
    }
    return sums
  }

  private sumCoarseRows(): Uint32Array {
    const { coarseColumns: columns, coarseRows: rows } = this
    const sums = new Uint32Array((columns + 1) * rows)
    this.marks.forEach((mark, at) => {
      if (mark === 0) return
      const row = Math.floor(at / this.columns / COARSE),
        column = Math.floor((at % this.columns) / COARSE)
      sums[row * (columns + 1) + column + 1] = 1
    })
    for (let row = 0; row < rows; row++)
      for (let column = 1; column <= columns; column++)
        sums[row * (columns + 1) + column] +=
          sums[row * (columns + 1) + column - 1]
    return sums
  }

  /**
   * Rising places of the nodes that touch the marked tiles, or null if they are
   * not drawn in the order of their places. Frames in which few nodes change
   * remember where all others are.
   */
  nodesNear({
    nodes,
    viewport
  }: Pick<RenderSnapshot, 'nodes' | 'viewport'>): readonly number[] | null {
    const { base, changed, raised } = rootChanges(nodes)
    if (raised.length > 0) return null
    const { zoom, center, width, height } = viewport
    const camera = [zoom, center.x, center.y, width, height].join()
    let known = nodeBoxes.get(base)
    // Without a second frame, for example while nodes are removed, looking at
    // each node once is as fast.
    if (!known) {
      nodeBoxes.set(base, { camera })
      return null
    }
    if (known.camera !== camera || !known.boxes) {
      const project = createScreenProjector(viewport)
      const boxes = new ScreenBoxes(base.length)
      base.forEach((node, place) =>
        boxes.set(place, nodeScreenBounds(node, project(node.position), zoom))
      )
      nodeBoxes.set(base, (known = { camera, boxes }))
    }
    this.sums ??= this.sumRows()
    const { minX, minY, maxX, maxY } = this.envelope
    const boxes = known.boxes!
    const { sides } = boxes
    const places: number[] = []
    for (let place = 0, at = 0; place < base.length; place++, at += 4)
      if (
        sides[at] <= maxX &&
        sides[at + 1] <= maxY &&
        sides[at + 2] >= minX &&
        sides[at + 3] >= minY &&
        this.visitBox(boxes.at(place), this.isMarked) &&
        !changed.has(place)
      )
        places.push(place)
    if (changed.size === 0) return places
    const project = createScreenProjector(viewport)
    for (const [place, node] of changed)
      if (this.touches(nodeScreenBounds(node, project(node.position), zoom)))
        places.push(place)
    return places.sort((a, b) => a - b)
  }

  /** A quick test that most items of a large graph fail. */
  isClose({ minX, minY, maxX, maxY }: ScreenBounds): boolean {
    this.sums ??= this.sumRows()
    const { envelope } = this
    return (
      minX <= envelope.maxX &&
      maxX >= envelope.minX &&
      minY <= envelope.maxY &&
      maxY >= envelope.minY
    )
  }

  /** The bounds of all marked tiles before a move, with its margin. */
  envelopeAt({
    scale,
    x,
    y,
    margin
  }: Pick<MovedEdges, 'scale' | 'x' | 'y' | 'margin'>): ScreenBounds {
    this.sums ??= this.sumRows()
    const { minX, minY, maxX, maxY } = this.envelope
    return {
      minX: (minX - margin - x) / scale,
      minY: (minY - margin - y) / scale,
      maxX: (maxX + margin - x) / scale,
      maxY: (maxY + margin - y) / scale
    }
  }

  /**
   * Adds the labels that look different, and those that come earlier or later
   * than before, because then another one can cover them. Returns false if most
   * of the page changes, so that everything has to be painted.
   */
  addLabels(
    before: readonly PositionedRenderLabel[],
    after: readonly PositionedRenderLabel[]
  ): boolean {
    if (before === after) return !this.isLarge
    const old = new Map(before.map((label, index) => [label.id, index]))
    const equal: number[] = []
    for (const label of after) {
      const index = old.get(label.id)
      if (index !== undefined && isEqual(before[index], label))
        equal.push(index)
      else this.add(labelPaintBounds(label))
    }
    const kept = longestRise(equal)
    before.forEach((label, index) => {
      if (!kept.has(index)) this.add(labelPaintBounds(label))
    })
    return !this.isLarge
  }

  touchesLabel(label: PositionedRenderLabel): boolean {
    return this.touches(labelPaintBounds(label))
  }

  get isLarge(): boolean {
    let count = 0
    for (const mark of this.marks) count += mark
    return count > this.marks.length * MAX_SHARE
  }

  /** One rectangle around all marked tiles, in bitmap pixels. */
  get region(): FadeRegion {
    this.sums ??= this.sumRows()
    const { minX, minY, maxX, maxY } = this.envelope
    const tiles = (length: number) => Math.round(length / this.side) * TILE
    return minX > maxX
      ? { x: 0, y: 0, width: 0, height: 0 }
      : {
          x: tiles(minX),
          y: tiles(minY),
          width: tiles(maxX - minX),
          height: tiles(maxY - minY)
        }
  }

  /**
   * Starts to paint only the marked tiles, until `close`. Returns the context to
   * draw with. Clipping to many small tiles makes each line slow to draw, so
   * then everything goes to a second canvas and the tiles are copied from it.
   */
  open(page: CanvasRenderingContext2D): CanvasRenderingContext2D {
    const boxes = (this.rectangles ??= this.mergeTiles())
    if (boxes.length > MAX_CLIPPED_RECTANGLES) this.copy = openCopy(page.canvas)
    const context = this.copy ?? page
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.beginPath()
    if (this.copy) {
      this.sums ??= this.sumRows()
      const { minX, minY, maxX, maxY } = this.envelope
      const { ratio } = this
      context.rect(
        Math.round(minX * ratio),
        Math.round(minY * ratio),
        Math.round((maxX - minX) * ratio),
        Math.round((maxY - minY) * ratio)
      )
    } else for (const box of boxes) context.rect(...pixelsOf(box))
    context.clip()
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    return context
  }

  /** Puts the painted tiles on the page. */
  close(page: CanvasRenderingContext2D): void {
    const { copy } = this
    if (!copy) return
    page.save()
    page.setTransform(1, 0, 0, 1, 0, 0)
    for (const box of this.rectangles!) {
      const [x, y, width, height] = pixelsOf(box)
      page.clearRect(x, y, width, height)
      page.drawImage(copy.canvas, x, y, width, height, x, y, width, height)
    }
    page.restore()
  }

  /** Equal runs in successive rows become one rectangle. */
  private mergeTiles(): ScreenBounds[] {
    const { columns, rows, marks } = this
    const result: ScreenBounds[] = []
    // First row by the first and last column of a run.
    let open = new Map<number, number>()
    for (let row = 0; row <= rows; row++) {
      const next = new Map<number, number>()
      for (let column = 0; row < rows && column < columns; column++) {
        if (!marks[row * columns + column]) continue
        const from = column
        while (column < columns && marks[row * columns + column]) column++
        const run = from * (columns + 1) + column
        next.set(run, open.get(run) ?? row)
      }
      for (const [run, start] of open)
        if (!next.has(run))
          result.push({
            minX: Math.floor(run / (columns + 1)),
            maxX: run % (columns + 1),
            minY: start,
            maxY: row
          })
      open = next
    }
    return result
  }

  private readonly isMarked = (
    row: number,
    from: number,
    to: number
  ): boolean => {
    const sums = this.sums!
    const start = row * (this.columns + 1)
    return sums[start + to + 1] > sums[start + from]
  }

  private sumRows(): Uint32Array {
    const { columns, rows, marks } = this
    const sums = new Uint32Array((columns + 1) * rows)
    let left = columns,
      right = 0,
      top = rows,
      bottom = 0
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const at = row * (columns + 1) + column
        const mark = marks[row * columns + column]
        sums[at + 1] = sums[at] + mark
        if (mark === 0) continue
        left = Math.min(left, column)
        right = Math.max(right, column + 1)
        top = Math.min(top, row)
        bottom = row + 1
      }
    this.envelope =
      right === 0
        ? EMPTY
        : {
            minX: left * this.side,
            maxX: right * this.side,
            minY: top * this.side,
            maxY: bottom * this.side
          }
    return sums
  }

  /** Visits the tiles of each row until a visit returns true. */
  private visitBox(
    { minX, minY, maxX, maxY }: ScreenBounds,
    visit: (row: number, from: number, to: number) => boolean
  ): boolean {
    const { side } = this
    const from = Math.max(0, Math.floor(minX / side)),
      to = Math.min(this.columns - 1, Math.floor(maxX / side))
    if (!(from <= to)) return false
    const last = Math.min(this.rows - 1, Math.floor(maxY / side))
    for (let row = Math.max(0, Math.floor(minY / side)); row <= last; row++)
      if (visit(row, from, to)) return true
    return false
  }

  private visitLine(
    a: ScreenPoint,
    b: ScreenPoint,
    reach: number,
    visit: (row: number, from: number, to: number) => boolean
  ): boolean {
    const { side } = this
    const dx = b.x - a.x,
      dy = b.y - a.y
    const last = Math.min(
      this.rows - 1,
      Math.floor((Math.max(a.y, b.y) + reach) / side)
    )
    let row = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) / side))
    for (; row <= last; row++) {
      // The part of the center line that can reach into this row.
      let start = 0,
        end = 1
      if (dy !== 0) {
        const top = (row * side - reach - a.y) / dy,
          bottom = ((row + 1) * side + reach - a.y) / dy
        start = Math.max(0, Math.min(top, bottom))
        end = Math.min(1, Math.max(top, bottom))
        if (start > end) continue
      }
      const x1 = a.x + dx * start,
        x2 = a.x + dx * end
      const from = Math.max(0, Math.floor((Math.min(x1, x2) - reach) / side)),
        to = Math.min(
          this.columns - 1,
          Math.floor((Math.max(x1, x2) + reach) / side)
        )
      if (from <= to && visit(row, from, to)) return true
    }
    return false
  }
}

/** The most numbers that already stand in rising order. */
function longestRise(numbers: readonly number[]): ReadonlySet<number> {
  // For each length, the smallest number that can end such a run.
  const ends: number[] = []
  const previous = new Map<number, number | undefined>()
  for (const number of numbers) {
    let low = 0,
      high = ends.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (ends[middle] < number) low = middle + 1
      else high = middle
    }
    ends[low] = number
    previous.set(number, ends[low - 1])
  }
  const run = new Set<number>()
  for (let at = ends.at(-1); at !== undefined; at = previous.get(at))
    run.add(at)
  return run
}

/** Everything that drawing a label can cover, with room for wide glyphs. */
function labelPaintBounds(label: PositionedRenderLabel): ScreenBounds {
  const { screenPoint, style } = label
  const extent = label.screenExtent ?? label.textLayout
  const reach =
    style.fontSize / 2 +
    (label.haloWidth ?? style.fontSize / 2) +
    (label.backgroundBorderWidth ?? label.backgroundStrokeWidth ?? 0) +
    1
  return {
    minX: screenPoint.x - extent.width / 2 - reach,
    maxX: screenPoint.x + extent.width / 2 + reach,
    minY: screenPoint.y - extent.height / 2 - reach,
    maxY: screenPoint.y + extent.height / 2 + reach
  }
}

/** Compares plain records, which label layouts consist of. */
function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  )
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) =>
      isEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      )
    )
  )
}

/**
 * The part of the page that changed nodes and edges cover in both snapshots.
 * Null if everything has to be painted.
 */
export function changedArea(
  before: RenderSnapshot,
  after: RenderSnapshot,
  ratio: number,
  /** The painted CSS-pixel width of an authored stroke. */
  strokeWidthOf: (width: number) => number
): RepaintArea | null {
  if (!canKeepPicture(before, after)) return null
  const nodePlaces = differentPlaces(before.nodes, after.nodes)
  const edgePlaces = nodePlaces && differentEdges(before, after, nodePlaces)
  if (!edgePlaces || nodePlaces.size + edgePlaces.size > MAX_CHANGES)
    return null
  const { width, height } = after.viewport
  const area = new RepaintArea(width, height, ratio)
  const project = createScreenProjector(after.viewport)
  const { zoom } = after.viewport
  const addNodes = (snapshot: RenderSnapshot, places: Iterable<number>) => {
    const { base, changed } = recordChanges(snapshot.nodes)
    for (const place of places) {
      const node = changed.get(place) ?? base[place]
      // Not there yet in the snapshot before.
      if (node) area.add(nodeScreenBounds(node, project(node.position), zoom))
    }
  }
  addNodes(before, placesIn(before.nodes, after.nodes, nodePlaces))
  addNodes(after, nodePlaces)
  const addEdges = (snapshot: RenderSnapshot, places: readonly number[]) => {
    if (places.length === 0) return
    const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
    const arrows = snapshot.displayDetail?.arrows ?? true
    for (const place of places)
      addEdge(
        area,
        withStroke(edgeAt(place), strokeWidthOf),
        shapeAt(place),
        arrows
      )
  }
  addEdges(before, placesIn(before.edges, after.edges, edgePlaces))
  addEdges(after, [...edgePlaces])
  return area
}

/** Where different and removed items stood before. */
function placesIn(
  before: readonly unknown[],
  after: readonly unknown[],
  places: ReadonlySet<number>
): readonly number[] {
  const shift =
    before === after ? undefined : commonChanges(before, after)?.shift
  return [
    ...Array.from(places, (place) => placeBefore(shift, place)),
    ...(shift?.removed ?? [])
  ].filter((place) => place >= 0 && place < before.length)
}

/**
 * Whether two snapshots show the same page, so that only changed items need
 * paint.
 */
function canKeepPicture(before: RenderSnapshot, after: RenderSnapshot) {
  const a = before.displayDetail,
    b = after.displayDetail
  return (
    sameFrame(before, after) &&
    before.theme.parallelEdges === after.theme.parallelEdges &&
    (a?.arrows ?? true) === (b?.arrows ?? true) &&
    before.theme.label.fontFamily === after.theme.label.fontFamily &&
    (a?.nodeVisuals ?? a?.nodeLabels) === (b?.nodeVisuals ?? b?.nodeLabels) &&
    // Then an unchanged node can show or hide its icon.
    (b?.nodeVisuals ?? b?.nodeLabels) !== 'important'
  )
}

function addEdge(
  area: RepaintArea,
  edge: RenderEdge,
  geometry: EdgePathGeometry,
  arrows: boolean
): void {
  const markers = resolveEdgeMarkerGeometries(edge, geometry, arrows)
  const path = flattenEdgePath(geometry, MAX_PIECES)
  // The outside of a sharp corner can reach far.
  if (!path || geometry.kind === 'polyline') {
    area.add(edgeScreenBounds(edge.style, geometry, markers))
    return
  }
  // The bounds of a long diagonal edge would cover most of the page.
  const { strokeWidth, haloWidth = 0 } = edge.style
  const reach = strokeWidth / 2 + haloWidth + 1 + FLATTEN_ERROR
  for (let index = 1; index < path.points.length; index++)
    area.addLine(path.points[index - 1], path.points[index], reach)
  for (const { bounds } of markers)
    area.add({
      minX: bounds.minX - 1 - strokeWidth / 2,
      minY: bounds.minY - 1 - strokeWidth / 2,
      maxX: bounds.maxX + 1 + strokeWidth / 2,
      maxY: bounds.maxY + 1 + strokeWidth / 2
    })
}
