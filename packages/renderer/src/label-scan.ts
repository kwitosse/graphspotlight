import type { ViewportState } from './viewport.js'
import { FULL_OUTLINE_SIZE } from './node-shapes.js'
import { labelBoxesOverlap, type LabelRectangle } from './label-placement.js'

/**
 * World x and y, font size, largest block width and height in multiples of the
 * font size. Then of the node: reach below its center, stroke, smallest scale,
 * the width that its outline depends on, size, and largest scale.
 */
export const LABEL_FIELDS = 11
/** Where the size of the node is among them. */
export const SIZE_FIELD = 9

type Fields = Float64Array<ArrayBufferLike>

/** `nodeZoom` for the numbers of a label. */
export function fieldZoom(values: Fields, at: number, zoom: number): number {
  return Math.min(Math.max(zoom, values[at + 7]), values[at + 10])
}

/** Resolved label options that decide where a node label starts. */
export interface LabelFonts {
  /** Factors from the authored to the smallest and largest drawn font size. */
  readonly small: number
  readonly large: number
  readonly minPixels: number
  readonly maxPixels: number
  /** Gap below the node, or its smallest value and factor of the font size. */
  readonly gap?: number
  readonly minGap: number
  readonly gapScale: number
  /** Block pixels that do not grow with the font. */
  readonly inset: number
}

/** Places node labels on screen from numbers alone, without measuring text. */
export class LabelView {
  constructor(
    readonly viewport: ViewportState,
    readonly fonts: LabelFonts
  ) {}

  /**
   * Tests whether labels must be off screen. `at` is the offset of their
   * largest LABEL_FIELDS, `min` that of their smallest x and y.
   */
  outside(values: Fields, at: number, min: number): boolean {
    const { center, zoom, width, height } = this.viewport
    const { large, minPixels, maxPixels, inset } = this.fonts
    const font = Math.min(
      maxPixels,
      Math.max(minPixels, values[at + 2] * large)
    )
    const reachX = (values[at + 3] * font + inset) / 2
    const reachY = values[at + 4] * font + inset
    const middleX = width / 2,
      middleY = height / 2
    return (
      (values[at] - center.x) * zoom + middleX + reachX < 0 ||
      (values[min] - center.x) * zoom + middleX - reachX > width ||
      (values[at + 1] - center.y) * zoom +
        middleY +
        values[at + 5] * Math.max(zoom, values[at + 7]) +
        values[at + 6] / 2 +
        labelGap(this.fonts, font) +
        reachY <
        0 ||
      (values[min + 1] - center.y) * zoom + middleY - reachY / 2 > height
    )
  }
}

function labelGap(fonts: LabelFonts, font: number): number {
  return fonts.gap ?? Math.max(fonts.minGap, font * fonts.gapScale)
}

/** Distance from a node's center to its lower border, see `nodeOutlineWidth`. */
function borderBelow(values: Fields, at: number, zoom: number): number {
  const scale = fieldZoom(values, at, zoom)
  const outline = Math.min(1, (values[at + 8] * scale) / FULL_OUTLINE_SIZE)
  return values[at + 5] * scale + (values[at + 6] * outline) / 2
}

const ROW_HEIGHT = 32
const COLUMNS = 16

/** The boxes that labels of this frame must not overlap. */
export class LabelCollisions {
  private readonly buckets = new Map<number, LabelRectangle[]>()
  private readonly rowSize: number
  private readonly columnSize: number
  // Marks squares that a box covers completely. On dense graphs one lookup
  // then rejects most labels.
  private readonly covered: Uint8Array | null
  private readonly square: number
  private readonly squareColumns: number

  constructor(
    private readonly width: number,
    private readonly height: number,
    /** Bounds the rows for very large boxes or virtual viewports. */
    largeBoxes: boolean,
    dense: boolean
  ) {
    this.rowSize = largeBoxes ? Math.max(ROW_HEIGHT, height / 256) : ROW_HEIGHT
    this.columnSize = Math.max(64, width / COLUMNS)
    this.square = Math.max(4, Math.sqrt((width * height) / 65536))
    this.squareColumns = Math.ceil(width / this.square)
    this.covered = dense
      ? new Uint8Array(this.squareColumns * Math.ceil(height / this.square))
      : null
  }

  private column(x: number): number {
    return Math.min(COLUMNS - 1, Math.max(0, Math.floor(x / this.columnSize)))
  }

  /** `solid` boxes cover their whole rectangle, unlike rotated ones. */
  add(box: LabelRectangle, solid: boolean): void {
    const { rowSize, buckets } = this
    const firstRow = Math.floor(Math.max(0, box.top) / rowSize)
    const lastRow = Math.floor(Math.min(this.height, box.bottom) / rowSize)
    const firstColumn = this.column(box.left),
      lastColumn = this.column(box.right)
    for (let row = firstRow; row <= lastRow; row++)
      for (let column = firstColumn; column <= lastColumn; column++) {
        const key = row * COLUMNS + column
        const entries = buckets.get(key)
        if (entries) entries.push(box)
        else buckets.set(key, [box])
      }
    if (this.covered && solid) this.cover(this.covered, box)
  }

  private cover(covered: Uint8Array, box: LabelRectangle): void {
    const { square, squareColumns } = this
    const left = Math.ceil(Math.max(0, box.left) / square)
    const right = Math.floor(Math.min(this.width, box.right) / square)
    const top = Math.ceil(Math.max(0, box.top) / square)
    const bottom = Math.floor(Math.min(this.height, box.bottom) / square)
    if (left < right)
      for (let row = top; row < bottom; row++)
        covered.fill(1, row * squareColumns + left, row * squareColumns + right)
  }

  /** Whether the box overlaps another one, except for those in `allowed`. */
  hits(box: LabelRectangle, allowed?: ReadonlySet<LabelRectangle>): boolean {
    const { rowSize, buckets } = this
    const firstRow = Math.floor(Math.max(0, box.top) / rowSize)
    const lastRow = Math.floor(Math.min(this.height, box.bottom) / rowSize)
    const firstColumn = this.column(box.left),
      lastColumn = this.column(box.right)
    for (let row = firstRow; row <= lastRow; row++)
      for (let column = firstColumn; column <= lastColumn; column++) {
        const entries = buckets.get(row * COLUMNS + column)
        if (entries === undefined) continue
        for (const other of entries)
          if (labelBoxesOverlap(box, other) && !allowed?.has(other)) return true
      }
    return false
  }

  /**
   * Position in `queue`, from `start`, of the next label that may have room.
   * Every label covers at least its font size below its node. If that is taken
   * or off screen, the label need not be measured. For `sizes`, see
   * LabelIndex.measured.
   */
  nextOpen(
    view: LabelView,
    queue: ArrayLike<number>,
    start: number,
    padding: number,
    fieldsOf: (at: number) => { values: Fields; from: number } | null,
    known: Fields | undefined,
    sizes: Fields | undefined,
    /** Rejects labels before anything else. */
    wanted?: (at: number) => boolean
  ): number {
    const { viewport, fonts } = view
    const { zoom, width, height } = viewport
    const { x: centerX, y: centerY } = viewport.center
    const { covered, square, squareColumns } = this
    const { small, large, minPixels, maxPixels } = fonts
    for (let i = start; i < queue.length; i++) {
      const at = queue[i]
      if (wanted && !wanted(at)) continue
      let values = known,
        from = at * LABEL_FIELDS
      // Also those of appended labels, which have no place in the list.
      if (!values?.[from + 2]) {
        const fields = fieldsOf(at)
        if (!fields) return i
        values = fields.values
        from = fields.from
      }
      const x = (values[from] - centerX) * zoom + width / 2
      const y = (values[from + 1] - centerY) * zoom + height / 2
      const fontSize = values[from + 2]
      const largest = Math.min(maxPixels, Math.max(minPixels, fontSize * large))
      const smallest = Math.min(
        maxPixels,
        Math.max(minPixels, fontSize * small)
      )
      const border = y + borderBelow(values, from, zoom)
      const top = border + labelGap(fonts, largest)
      const bottom =
        smallest === largest
          ? top + largest
          : border + labelGap(fonts, smallest) + smallest
      const middle = (top + bottom) / 2
      if (
        covered !== null &&
        bottom > top &&
        x >= 0 &&
        x < width &&
        middle >= 0 &&
        middle < height &&
        covered[
          Math.floor(middle / square) * squareColumns + Math.floor(x / square)
        ] === 1
      )
        continue
      const blockWidth = sizes ? sizes[at * 3] : 0
      let reachX = 1,
        above = top - 1,
        below = bottom + 1
      if (sizes && blockWidth > 0) {
        reachX = blockWidth / 2 - ROUNDING
        const reachY = sizes[at * 3 + 1] / 2 - ROUNDING
        const blockCenter = border + sizes[at * 3 + 2]
        above = blockCenter - reachY
        below = blockCenter + reachY
        if (
          x + reachX + 1 < 0 ||
          x - reachX - 1 > width ||
          below + 1 < 0 ||
          above - 1 > height
        )
          continue
      } else if (view.outside(values, from, from)) continue
      if (
        !this.hits({
          left: x - reachX - padding,
          right: x + reachX + padding,
          top: above - padding,
          bottom: below + padding
        })
      )
        return i
    }
    return queue.length
  }
}

// Keeps an early test from rejecting more than the exact one.
const ROUNDING = 1e-6
