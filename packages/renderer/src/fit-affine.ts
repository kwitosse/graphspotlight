import type {
  ViewportPadding,
  ViewportSize,
  WorldPoint,
  WorldRectangle
} from './viewport.js'

type Bounds = { minX: number; minY: number; maxX: number; maxY: number }
type Line = { slope: number; intercept: number }
type Segment = Line & { start: number }

const sides = ['minX', 'minY', 'maxX', 'maxY'] as const

export type AffineBounds = Readonly<Record<keyof Bounds, Line>>

export interface AffineFitGeometry {
  readonly zoomBreaks: ReadonlySet<number>
  readonly boxesAt: (zoom: number) => readonly Bounds[]
  /** Guaranteed world-space span of bodies included in every measured scene. */
  readonly nodeBodySpan?: ViewportSize
}

/** Convert two measured sides into CSS-pixel equations. */
export function fitAffineBounds(
  one: readonly Bounds[],
  two: readonly Bounds[],
  firstZoom = 1,
  secondZoom = 2
): readonly AffineBounds[] | undefined {
  if (one.length !== two.length) return undefined
  return one.map((box, index) => {
    const line = (side: keyof Bounds): Line => {
      const slope = (two[index][side] - box[side]) / (secondZoom - firstZoom)
      return { slope, intercept: box[side] - slope * firstZoom }
    }
    return {
      minX: line('minX'),
      minY: line('minY'),
      maxX: line('maxX'),
      maxY: line('maxY')
    }
  })
}

function panZoomBreaks(viewport: ViewportSize, panExtent?: WorldRectangle) {
  return panExtent
    ? [
        viewport.width / (panExtent.maxX - panExtent.minX),
        viewport.height / (panExtent.maxY - panExtent.minY)
      ]
    : []
}

/** Within each piece, the painted sides and the pan limits are affine. */
export function fitAffineZoom(
  geometry: AffineFitGeometry,
  viewport: ViewportSize,
  padding: ViewportPadding,
  range: readonly [number, number],
  origin: WorldPoint,
  panExtent: WorldRectangle | undefined,
  fits: (zoom: number) => boolean,
  measureFit: (low: number, high: number) => number | undefined
): number | undefined {
  const [floor, ceiling] = range
  if (fits(ceiling)) return ceiling
  const breaks = new Set([
    ...geometry.zoomBreaks,
    ...panZoomBreaks(viewport, panExtent)
  ])
  const ends = [
    ...[...breaks]
      .filter((zoom) => zoom > floor && zoom < ceiling)
      .sort((a, b) => b - a),
    floor
  ]
  let high = ceiling
  let highBoxes = geometry.boxesAt(high)
  for (const low of ends) {
    if (low === high) break
    const lowBoxes = geometry.boxesAt(low)
    const boxes = fitAffineBounds(lowBoxes, highBoxes, low, high)
    const middle = low / 2 + high / 2
    if (
      boxes?.length &&
      verifyAffineBounds(boxes, geometry.boxesAt(middle), middle)
    ) {
      const interval = highestAffineFit(
        boxes,
        viewport,
        padding,
        [low, high],
        origin,
        panExtent
      )
      if (interval) {
        const last = interval[1]
        // Recheck the detached geometry to account for floating-point cancellation.
        const zoom = fits(last) ? last : measureFit(low, high)
        if (zoom !== undefined) return zoom
      }
    } else {
      // Keep the search inside this piece if effects outside the model, such
      // as a changing placement envelope, prevent an affine solution.
      const zoom = measureFit(low, high)
      if (zoom !== undefined) return zoom
    }
    high = low
    highBoxes = lowBoxes
  }
  return undefined
}

export function verifyAffineBounds(
  boxes: readonly AffineBounds[],
  measured: readonly Bounds[],
  zoom: number
): boolean {
  return (
    boxes.length === measured.length &&
    boxes.every((box, index) =>
      sides.every((side) => {
        const expected = box[side].slope * zoom + box[side].intercept
        const actual = measured[index][side]
        return (
          Math.abs(expected - actual) <= 1e-10 * Math.max(1, Math.abs(actual))
        )
      })
    )
  )
}

/** Upper envelope of CSS-pixel lines, ordered by the zoom where each wins. */
function envelope(lines: Line[]): Segment[] {
  lines.sort((a, b) => a.slope - b.slope || b.intercept - a.intercept)
  const result: Segment[] = []
  for (const line of lines) {
    let previous = result.at(-1)
    if (line.slope === previous?.slope) continue
    let start = -Infinity
    while (previous) {
      start =
        (previous.intercept - line.intercept) / (line.slope - previous.slope)
      if (start > previous.start) break
      result.pop()
      previous = result.at(-1)
    }
    result.push({ ...line, start: previous ? start : -Infinity })
  }
  return result
}

/** Where max(lower) + max(negative upper) is nonpositive. */
function feasible(
  lower: Line[],
  negativeUpper: Line[],
  minZoom: number,
  maxZoom: number
): readonly [number, number] | undefined {
  const left = envelope(lower)
  const right = envelope(negativeUpper)
  let a = 0,
    b = 0,
    start = minZoom
  while ((left[a + 1]?.start ?? Infinity) <= start) a++
  while ((right[b + 1]?.start ?? Infinity) <= start) b++
  let from = Infinity,
    to = -Infinity
  for (;;) {
    const leftEnd = left[a + 1]?.start ?? Infinity
    const rightEnd = right[b + 1]?.start ?? Infinity
    const end = Math.min(maxZoom, leftEnd, rightEnd)
    const slope = left[a].slope + right[b].slope
    const intercept = left[a].intercept + right[b].intercept
    const root = slope === 0 ? 0 : -intercept / slope
    const low = slope < 0 ? Math.max(root, start) : start
    const high = slope > 0 ? Math.min(root, end) : end
    if (low <= high && (slope !== 0 || intercept <= 0)) {
      from = Math.min(from, low)
      to = Math.max(to, high)
    }
    if (end >= maxZoom) break
    if (end === leftEnd) a++
    if (end === rightEnd) b++
    start = end
  }
  return from <= to ? [from, to] : undefined
}

function cameraLines(
  lower: Line[],
  negativeUpper: Line[],
  size: number,
  min: number,
  max: number,
  origin: number,
  zoom: number
): void {
  if (zoom < size / (max - min)) {
    const midpoint = min / 2 + max / 2 - origin
    lower.push({ slope: midpoint, intercept: 0 })
    negativeUpper.push({ slope: -midpoint, intercept: 0 })
  } else {
    lower.push({ slope: min - origin, intercept: size / 2 })
    negativeUpper.push({ slope: origin - max, intercept: size / 2 })
  }
}

/** Solve each camera extent regime from highest to lowest, in O(n log n). */
export function highestAffineFit(
  boxes: readonly AffineBounds[],
  viewport: ViewportSize,
  padding: ViewportPadding,
  range: readonly [number, number],
  origin: WorldPoint,
  panExtent?: WorldRectangle
): readonly [number, number] | undefined {
  const [minZoom, maxZoom] = range
  const breaks = panZoomBreaks(viewport, panExtent)
    .filter((zoom) => zoom > minZoom && zoom < maxZoom)
    .sort((a, b) => b - a)
  const ends = [maxZoom, ...breaks, minZoom]
  for (let piece = 1; piece < ends.length; piece++) {
    const high = ends[piece - 1]
    const low = ends[piece]
    const axis = (
      size: number,
      startPad: number,
      endPad: number,
      minSide: 'minX' | 'minY',
      maxSide: 'maxX' | 'maxY',
      origin: number
    ) => {
      // For each painted box the camera shift must satisfy:
      // far side - (size - endPad) <= shift <= near side - startPad.
      const lower = boxes.map((box) => ({
        slope: box[maxSide].slope,
        intercept: box[maxSide].intercept - size + endPad
      }))
      const negativeUpper = boxes.map((box) => ({
        slope: -box[minSide].slope,
        intercept: startPad - box[minSide].intercept
      }))
      if (panExtent)
        cameraLines(
          lower,
          negativeUpper,
          size,
          panExtent[minSide],
          panExtent[maxSide],
          origin,
          low / 2 + high / 2
        )
      return feasible(lower, negativeUpper, low, high)
    }
    const x = axis(
      viewport.width,
      padding.left,
      padding.right,
      'minX',
      'maxX',
      origin.x
    )
    if (!x) continue
    const y = axis(
      viewport.height,
      padding.top,
      padding.bottom,
      'minY',
      'maxY',
      origin.y
    )
    if (!y) continue
    const from = Math.max(x[0], y[0])
    const to = Math.min(x[1], y[1])
    if (from <= to) return [from, to]
  }
  return undefined
}
