import type { GraphBounds } from '@graphspotlight/core'
import { fitAffineZoom, type AffineFitGeometry } from './fit-affine.js'
import { rejectUnknownKeys } from './unknown-key.js'

export interface ScreenPoint {
  readonly x: number
  readonly y: number
}

export interface WorldPoint {
  readonly x: number
  readonly y: number
}

export interface ViewportSize {
  readonly width: number
  readonly height: number
}

export interface ViewportState extends ViewportSize {
  readonly center: WorldPoint
  readonly zoom: number
  readonly minZoom: number
  readonly maxZoom: number
}

export interface ViewportPadding {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export type ViewportPaddingInput =
  number | Partial<ViewportPadding> | ViewportPadding

export interface FitBoundsOptions {
  readonly padding?: ViewportPaddingInput
  /**
   * What to do when the bounds need a zoom below `minZoom`. `'extend'`
   * (default) lowers `minZoom` to the fitting zoom so the whole scene is
   * visible; `'clamp'` keeps `minZoom` and centers the clamped frame.
   */
  readonly belowMinZoom?: 'extend' | 'clamp'
  /**
   * Largest zoom the fit may choose, so that a few nodes do not fill the
   * view. Users can still zoom in up to the viewport's own `maxZoom`.
   */
  readonly maxZoom?: number
}

/** Run a fit with a lower zoom ceiling, then restore the viewport's own. */
function withFitCeiling(
  viewport: ViewportState,
  { maxZoom, ...options }: FitBoundsOptions,
  fit: (viewport: ViewportState, options: FitBoundsOptions) => ViewportState
): ViewportState {
  if (maxZoom === undefined) return fit(viewport, options)
  if (!Number.isFinite(maxZoom) || maxZoom <= 0)
    throw new Error('Fit maxZoom must be finite and positive.')
  const current = validateViewport(viewport)
  const ceiling = Math.min(current.maxZoom, Math.max(current.minZoom, maxZoom))
  const limited = setViewport(current, {
    maxZoom: ceiling,
    zoom: Math.min(current.zoom, ceiling)
  })
  const fitted = fit(limited, options)
  return fitted === limited
    ? viewport
    : setViewport(fitted, { maxZoom: current.maxZoom })
}

export interface WorldRectangle {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

export interface ViewportConstraints {
  readonly panExtent: WorldRectangle
}

/** Focus a world rectangle within asymmetric screen padding and existing zoom limits. */
export function fitWorldRectangle(
  viewport: ViewportState,
  rectangle: WorldRectangle,
  options: FitBoundsOptions = {}
): ViewportState {
  if (options.maxZoom !== undefined)
    return withFitCeiling(viewport, options, (limited, rest) =>
      fitWorldRectangle(limited, rectangle, rest)
    )
  const current = validateViewport(viewport)
  const bounds = rectangleBounds(rectangle)
  const padding = normalizePadding(options.padding)
  validateAvailableArea(current, padding)
  const zoom = clampZoom(
    Math.min(
      bounds.width > 0
        ? (current.width - padding.left - padding.right) / bounds.width
        : current.maxZoom,
      bounds.height > 0
        ? (current.height - padding.top - padding.bottom) / bounds.height
        : current.maxZoom
    ),
    current.minZoom,
    current.maxZoom
  )
  return setViewport(current, {
    zoom,
    center: {
      x:
        bounds.minX / 2 +
        bounds.maxX / 2 -
        (padding.left / 2 - padding.right / 2) / zoom,
      y:
        bounds.minY / 2 +
        bounds.maxY / 2 -
        (padding.top / 2 - padding.bottom / 2) / zoom
    }
  })
}

/** Keep the viewport footprint inside bounds; center oversized axes without changing zoom. */
export function constrainViewportToBounds(
  viewport: ViewportState,
  rectangle: WorldRectangle
): ViewportState {
  const current = setViewport(viewport, {})
  const bounds = rectangleBounds(rectangle)
  const axis = (
    center: number,
    span: number,
    min: number,
    max: number,
    available: number
  ) =>
    span >= available
      ? min / 2 + max / 2
      : Math.min(Math.max(center, min + span / 2), max - span / 2)
  return setViewport(current, {
    center: {
      x: axis(
        current.center.x,
        current.width / current.zoom,
        bounds.minX,
        bounds.maxX,
        bounds.width
      ),
      y: axis(
        current.center.y,
        current.height / current.zoom,
        bounds.minY,
        bounds.maxY,
        bounds.height
      )
    }
  })
}

/** Copy application policy before any camera/animation publication. */
export function createViewportConstraints(
  value: ViewportConstraints
): Readonly<ViewportConstraints> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new TypeError('Viewport constraints must be a plain data object.')
  rejectUnknownKeys('viewportConstraints', value, ['panExtent'])
  const entry = Object.getOwnPropertyDescriptor(value, 'panExtent')
  if (
    !entry ||
    !('value' in entry) ||
    !entry.value ||
    typeof entry.value !== 'object'
  )
    throw new TypeError('Viewport panExtent must be a data rectangle.')
  const data: Record<string, number> = {}
  for (const field of ['minX', 'minY', 'maxX', 'maxY']) {
    const item = Object.getOwnPropertyDescriptor(entry.value, field)
    if (!item || !('value' in item))
      throw new TypeError('Viewport bounds must contain own data coordinates.')
    data[field] = item.value
  }
  const bounds = rectangleBounds(data as unknown as WorldRectangle)
  return Object.freeze({
    panExtent: Object.freeze({
      minX: bounds.minX,
      minY: bounds.minY,
      maxX: bounds.maxX,
      maxY: bounds.maxY
    })
  })
}

function rectangleBounds(rectangle: WorldRectangle): GraphBounds {
  if (!rectangle || typeof rectangle !== 'object')
    throw new TypeError('Expected a world rectangle.')
  const { minX, minY, maxX, maxY } = rectangle
  for (const [name, coordinate] of Object.entries({ minX, minY, maxX, maxY }))
    validateFiniteNumber(coordinate, `Rectangle ${name}`)
  const bounds = {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  }
  validateBounds(bounds)
  return bounds
}

export type ViewportChangeReason = 'set' | 'pan' | 'zoom' | 'fit'

export interface ViewportEventBase {
  readonly viewport: ViewportState
  readonly previousViewport: ViewportState
}

export interface ViewportChangedEvent extends ViewportEventBase {
  readonly type: 'viewport:changed'
  readonly reason: ViewportChangeReason
}

export interface ViewportPannedEvent extends ViewportEventBase {
  readonly type: 'viewport:panned'
  readonly delta: ScreenPoint
}

export interface ViewportZoomedEvent extends ViewportEventBase {
  readonly type: 'viewport:zoomed'
  readonly screenPoint: ScreenPoint
}

export interface ViewportFitEvent extends ViewportEventBase {
  readonly type: 'viewport:fit'
  readonly bounds: GraphBounds | null
}

export type ViewportEvent =
  | ViewportChangedEvent
  | ViewportPannedEvent
  | ViewportZoomedEvent
  | ViewportFitEvent

export type ViewportPartial = Partial<ViewportSize> &
  Partial<Pick<ViewportState, 'zoom' | 'minZoom' | 'maxZoom'>> & {
    readonly center?: WorldPoint
  }

const DEFAULT_VIEWPORT_WIDTH = 1
const DEFAULT_VIEWPORT_HEIGHT = 1
const DEFAULT_MIN_ZOOM = 0.1
const DEFAULT_MAX_ZOOM = 8

export const DEFAULT_VIEWPORT_PADDING: ViewportPadding = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0
})

export const DEFAULT_VIEWPORT_STATE: ViewportState = freezeViewport({
  width: DEFAULT_VIEWPORT_WIDTH,
  height: DEFAULT_VIEWPORT_HEIGHT,
  center: { x: 0, y: 0 },
  zoom: 1,
  minZoom: DEFAULT_MIN_ZOOM,
  maxZoom: DEFAULT_MAX_ZOOM
})

/** Creates a camera state. Missing values come from the default viewport. */
export function createViewport(partial: ViewportPartial = {}): ViewportState {
  return setViewport(DEFAULT_VIEWPORT_STATE, partial)
}

/** Converts a graph position to CSS pixels inside the view. */
export function worldToScreen(
  viewport: ViewportState,
  point: WorldPoint
): ScreenPoint {
  const validViewport = validateViewport(viewport)
  validatePoint(point, 'World point')

  return freezePoint({
    x:
      (point.x - validViewport.center.x) * validViewport.zoom +
      validViewport.width / 2,
    y:
      (point.y - validViewport.center.y) * validViewport.zoom +
      validViewport.height / 2
  })
}

/**
 * worldToScreen for many points of one viewport. It validates the viewport once
 * and returns plain points, which matters for tens of thousands of edges.
 */
export function createScreenProjector(
  viewport: ViewportState
): (point: WorldPoint) => ScreenPoint {
  const { center, zoom, width, height } = validateViewport(viewport)
  const { x: centerX, y: centerY } = center
  const middleX = width / 2,
    middleY = height / 2
  return (point) => {
    validatePoint(point, 'World point')
    return {
      x: (point.x - centerX) * zoom + middleX,
      y: (point.y - centerY) * zoom + middleY
    }
  }
}

export function screenToWorld(
  viewport: ViewportState,
  point: ScreenPoint
): WorldPoint {
  const validViewport = validateViewport(viewport)
  validatePoint(point, 'Screen point')

  return freezePoint({
    x:
      (point.x - validViewport.width / 2) / validViewport.zoom +
      validViewport.center.x,
    y:
      (point.y - validViewport.height / 2) / validViewport.zoom +
      validViewport.center.y
  })
}

export function setViewport(
  viewport: ViewportState,
  partial: ViewportPartial
): ViewportState {
  const current = validateViewport(viewport)
  const width = partial.width ?? current.width
  const height = partial.height ?? current.height
  const center = partial.center ?? current.center
  const minZoom = partial.minZoom ?? current.minZoom
  const maxZoom = partial.maxZoom ?? current.maxZoom
  const requestedZoom = partial.zoom ?? current.zoom

  validateSize({ width, height })
  validatePoint(center, 'Viewport center')
  validateZoomRange(minZoom, maxZoom)
  validateFiniteNumber(requestedZoom, 'Viewport zoom')

  return freezeViewport({
    width,
    height,
    center: { x: center.x, y: center.y },
    zoom: clampZoom(requestedZoom, minZoom, maxZoom),
    minZoom,
    maxZoom
  })
}

/** Moves the drawing by a distance in CSS pixels. */
export function panBy(
  viewport: ViewportState,
  delta: ScreenPoint
): ViewportState {
  const validViewport = validateViewport(viewport)
  validatePoint(delta, 'Pan delta')

  return setViewport(validViewport, {
    center: {
      x: validViewport.center.x - delta.x / validViewport.zoom,
      y: validViewport.center.y - delta.y / validViewport.zoom
    }
  })
}

/**
 * Sets the zoom and keeps the graph point under `screenPoint` in place. The
 * zoom stays within the limits of the viewport.
 */
export function zoomAt(
  viewport: ViewportState,
  screenPoint: ScreenPoint,
  nextZoom: number
): ViewportState {
  const validViewport = validateViewport(viewport)
  validatePoint(screenPoint, 'Zoom screen point')
  validateFiniteNumber(nextZoom, 'Viewport zoom')

  const clampedZoom = clampZoom(
    nextZoom,
    validViewport.minZoom,
    validViewport.maxZoom
  )
  const worldPoint = screenToWorld(validViewport, screenPoint)

  return setViewport(validViewport, {
    center: {
      x: worldPoint.x - (screenPoint.x - validViewport.width / 2) / clampedZoom,
      y: worldPoint.y - (screenPoint.y - validViewport.height / 2) / clampedZoom
    },
    zoom: clampedZoom
  })
}

/**
 * Moves and zooms the camera so that `bounds` fit into the view, with optional
 * padding.
 */
export function fitBounds(
  viewport: ViewportState,
  bounds: GraphBounds | null,
  options: FitBoundsOptions = {}
): ViewportState {
  if (options.maxZoom !== undefined && bounds !== null)
    return withFitCeiling(viewport, options, (limited, rest) =>
      fitBounds(limited, bounds, rest)
    )
  const validViewport = validateViewport(viewport)
  const padding = normalizePadding(options.padding)
  validateAvailableArea(validViewport, padding)

  if (bounds === null) {
    return setViewport(validViewport, {})
  }

  validateBounds(bounds)

  const center = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2
  }
  const availableWidth = validViewport.width - padding.left - padding.right
  const availableHeight = validViewport.height - padding.top - padding.bottom
  const widthZoom =
    bounds.width > 0 ? availableWidth / bounds.width : validViewport.maxZoom
  const heightZoom =
    bounds.height > 0 ? availableHeight / bounds.height : validViewport.maxZoom
  const nextZoom = Math.min(widthZoom, heightZoom)

  const fitted = setViewport(validViewport, {
    center,
    zoom: nextZoom,
    ...fitZoomFloor(validViewport, nextZoom, options)
  })
  // Uneven padding moves the graph into the middle of the free area.
  const right = padding.left - padding.right
  const down = padding.top - padding.bottom
  return right === 0 && down === 0
    ? fitted
    : setViewport(fitted, {
        center: {
          x: center.x - right / 2 / fitted.zoom,
          y: center.y - down / 2 / fitted.zoom
        }
      })
}

/**
 * One drawn item for {@link fitSceneExtents}: a body that scales with zoom
 * plus an optional label block in screen CSS pixels hanging below it.
 *
 * @hidden
 */
export interface SceneExtentItem {
  readonly center: WorldPoint
  /** Half the body width in world units (a circle's radius). */
  readonly halfWidth: number
  /** Half the body height in world units (a circle's radius). */
  readonly halfHeight: number
  /** Label block below the body, in screen CSS pixels; the gap is included in `height`. */
  readonly labelBelow?: { readonly width: number; readonly height: number }
  /** Extra room around the body, in screen CSS pixels. */
  readonly margin?: {
    readonly top?: number
    readonly right?: number
    readonly bottom?: number
    readonly left?: number
  }
}

/**
 * Frame drawn items, not only their centers: bodies grow with zoom while
 * labels keep their screen size, so the largest zoom that keeps every body and
 * label inside the padded viewport is searched directly. Empty input keeps the
 * viewport like {@link fitBounds} with null bounds.
 *
 * @hidden
 */
export function fitSceneExtents(
  viewport: ViewportState,
  items: readonly SceneExtentItem[],
  options: FitBoundsOptions = {}
): ViewportState {
  if (options.maxZoom !== undefined && items.length > 0)
    return withFitCeiling(viewport, options, (limited, rest) =>
      fitSceneExtents(limited, items, rest)
    )
  const validViewport = validateViewport(viewport)
  const padding = normalizePadding(options.padding)
  validateAvailableArea(validViewport, padding)
  if (items.length === 0) return setViewport(validViewport, {})
  for (const item of items) {
    validatePoint(item.center, 'Scene item center')
    for (const value of [item.halfWidth, item.halfHeight])
      if (!Number.isFinite(value) || value < 0)
        throw new Error('Scene item extents must be finite and nonnegative.')
    if (
      item.labelBelow !== undefined &&
      [item.labelBelow.width, item.labelBelow.height].some(
        (value) => !Number.isFinite(value) || value < 0
      )
    )
      throw new Error('Scene label extents must be finite and nonnegative.')
  }
  const availableWidth = validViewport.width - padding.left - padding.right
  const availableHeight = validViewport.height - padding.top - padding.bottom
  const span = (zoom: number) => {
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (const item of items) {
      const { margin } = item
      const half = Math.max(
        item.halfWidth * zoom,
        (item.labelBelow?.width ?? 0) / 2
      )
      const x = item.center.x * zoom
      const y = item.center.y * zoom
      left = Math.min(left, x - half - (margin?.left ?? 0))
      right = Math.max(right, x + half + (margin?.right ?? 0))
      top = Math.min(top, y - item.halfHeight * zoom - (margin?.top ?? 0))
      bottom = Math.max(
        bottom,
        y +
          item.halfHeight * zoom +
          (item.labelBelow?.height ?? 0) +
          (margin?.bottom ?? 0)
      )
    }
    return { left, right, top, bottom }
  }
  const fits = (zoom: number) => {
    const extent = span(zoom)
    return (
      extent.right - extent.left <= availableWidth &&
      extent.bottom - extent.top <= availableHeight
    )
  }
  const zoom = searchFitZoom(validViewport, options, fits, 48)
  const extent = span(zoom)
  // Shift the frame so uneven padding keeps the drawing inside the padded area.
  const offsetX = (padding.left - padding.right) / 2
  const offsetY = (padding.top - padding.bottom) / 2
  return setViewport(validViewport, {
    center: {
      x: ((extent.left + extent.right) / 2 - offsetX) / zoom,
      y: ((extent.top + extent.bottom) / 2 - offsetY) / zoom
    },
    zoom,
    ...fitZoomFloor(validViewport, zoom, options)
  })
}

const SEGMENTED_FIT_MEASUREMENT_LIMIT = 64
const FIT_ROUNDING_TOLERANCE = 1e-8
const segmentedFitBudgetExhausted = Symbol('segmented fit measurement budget')

/** Fit CSS bounds that are remeasured at each candidate zoom. */
export function fitMeasuredScene(
  viewport: ViewportState,
  options: FitBoundsOptions,
  measure: (viewport: ViewportState) => {
    readonly minX: number
    readonly minY: number
    readonly maxX: number
    readonly maxY: number
  } | null,
  origin: WorldPoint = viewport.center,
  panExtent?: WorldRectangle,
  affineGeometry?: AffineFitGeometry
): ViewportState {
  if (options.maxZoom !== undefined)
    return withFitCeiling(viewport, options, (limited, rest) =>
      fitMeasuredScene(
        limited,
        rest,
        measure,
        origin,
        panExtent,
        affineGeometry
      )
    )
  const padding = normalizePadding(options.padding)
  validateAvailableArea(viewport, padding)
  fitZoomFloor(viewport, viewport.minZoom, options)
  const floor = measuredFitFloor(viewport.minZoom, options)
  const span = affineGeometry?.nodeBodySpan
  // Every camera translation preserves width and height. Any pan constraint
  // can only narrow the set of translations that fit this uncut subset.
  // Allow the same rounding tolerance on each side as the fit check below,
  // plus rounding at the scale of the viewport coordinates.
  const bodyLimit = (
    size: number,
    before: number,
    after: number,
    world: number
  ) =>
    (size -
      before -
      after +
      2 * FIT_ROUNDING_TOLERANCE +
      16 * Number.EPSILON * size) /
    world
  const ceiling = span
    ? Math.max(
        floor,
        Math.min(
          viewport.maxZoom,
          bodyLimit(viewport.width, padding.left, padding.right, span.width),
          bodyLimit(viewport.height, padding.top, padding.bottom, span.height)
        )
      )
    : viewport.maxZoom
  let remaining = affineGeometry?.zoomBreaks.size
    ? SEGMENTED_FIT_MEASUREMENT_LIMIT
    : Infinity
  const chargeMeasurement = () => {
    if (remaining-- <= 0) throw segmentedFitBudgetExhausted
  }
  const measurements = new Map<number, ReturnType<typeof measure>>()
  const at = (zoom: number) => {
    if (!measurements.has(zoom)) {
      chargeMeasurement()
      measurements.set(
        zoom,
        measure({
          ...viewport,
          center: origin,
          minZoom: Math.min(viewport.minZoom, zoom),
          zoom
        })
      )
    }
    return measurements.get(zoom)!
  }
  if (at(ceiling) === null) return viewport
  const cameraAt = (
    zoom: number,
    bounds: NonNullable<ReturnType<typeof measure>>
  ) => {
    const target = setViewport(viewport, {
      zoom,
      ...fitZoomFloor(viewport, zoom, options),
      center: {
        x:
          origin.x +
          (bounds.minX +
            bounds.maxX -
            viewport.width -
            padding.left +
            padding.right) /
            2 /
            zoom,
        y:
          origin.y +
          (bounds.minY +
            bounds.maxY -
            viewport.height -
            padding.top +
            padding.bottom) /
            2 /
            zoom
      }
    })
    return panExtent ? constrainViewportToBounds(target, panExtent) : target
  }
  const overflow = (zoom: number) => {
    const bounds = at(zoom)
    if (!bounds) return -Infinity
    const { center } = cameraAt(zoom, bounds)
    const x = (center.x - origin.x) * zoom
    const y = (center.y - origin.y) * zoom
    return Math.max(
      padding.left - bounds.minX + x,
      bounds.maxX - x - viewport.width + padding.right,
      padding.top - bounds.minY + y,
      bounds.maxY - y - viewport.height + padding.bottom
    )
  }
  const fits = (zoom: number) => overflow(zoom) <= 0
  let zoom = viewport.minZoom
  if (affineGeometry) {
    try {
      zoom =
        fitAffineZoom(
          {
            ...affineGeometry,
            boxesAt: (zoom) => {
              chargeMeasurement()
              return affineGeometry.boxesAt(zoom)
            }
          },
          viewport,
          padding,
          [floor, ceiling],
          origin,
          panExtent,
          (zoom) => overflow(zoom) <= FIT_ROUNDING_TOLERANCE,
          (low, high) => {
            if (fits(high)) return high
            if (fits(low)) return lastFittingZoom(low, high, fits, 24)
            return searchFitInterior(low, high, fits, overflow)
          }
        ) ?? viewport.minZoom
    } catch (error) {
      if (error !== segmentedFitBudgetExhausted) throw error
      remaining = Infinity
      // Only refine a measured fitting witness. Bisection can miss a higher
      // disjoint interval here, but every returned lower endpoint is measured.
      let witness: number | undefined
      for (const measured of measurements.keys())
        if ((witness === undefined || measured > witness) && fits(measured))
          witness = measured
      if (
        witness === undefined &&
        viewport.minZoom <= ceiling &&
        fits(viewport.minZoom)
      )
        witness = viewport.minZoom
      if (witness === undefined && fits(floor)) witness = floor
      if (witness !== undefined)
        zoom = lastFittingZoom(witness, ceiling, fits, 24)
    }
  } else zoom = searchMeasuredFitZoom(viewport, options, overflow)
  remaining = Infinity
  const bounds = at(zoom)
  return bounds ? cameraAt(zoom, bounds) : viewport
}

function measuredFitFloor(minZoom: number, options: FitBoundsOptions): number {
  return (options.belowMinZoom ?? 'extend') === 'extend'
    ? Math.max(Number.MIN_VALUE, minZoom / 2 ** 40)
    : minZoom
}

function searchMeasuredFitZoom(
  { minZoom, maxZoom }: ViewportState,
  options: FitBoundsOptions,
  overflow: (zoom: number) => number
): number {
  const fits = (zoom: number) => overflow(zoom) <= 0
  if (fits(maxZoom)) return maxZoom
  if (fits(minZoom)) return lastFittingZoom(minZoom, maxZoom, fits, 24)

  const floor = measuredFitFloor(minZoom, options)
  if (floor < minZoom && fits(floor)) {
    // Find a local bracket in powers of two so a very small target still
    // gets the same relative precision as an ordinary fit.
    let bad = 0
    let good = 40
    while (good - bad > 1) {
      const middle = Math.floor((bad + good) / 2)
      if (fits(Math.max(floor, minZoom / 2 ** middle))) good = middle
      else bad = middle
    }
    return lastFittingZoom(
      Math.max(floor, minZoom / 2 ** good),
      minZoom / 2 ** bad,
      fits,
      24
    )
  }

  return searchFitInterior(floor, maxZoom, fits, overflow) ?? minZoom
}

function searchFitInterior(
  floor: number,
  maxZoom: number,
  fits: (zoom: number) => boolean,
  overflow: (zoom: number) => number
): number | undefined {
  // Fixed-size CSS bounds can move toward each other as their world anchors
  // separate. Their affine sides form a convex overflow envelope, whose
  // minimum can lie between two non-fitting ends. Narrow toward it instead
  // of sampling a uniform grid. Reuse one probe per step, even when no fit
  // is found. Non-affine custom measurements are checked at each probe.
  const ratio = (Math.sqrt(5) - 1) / 2
  let left = floor
  let right = maxZoom
  let first = right - (right - left) * ratio
  let second = left + (right - left) * ratio
  let firstOverflow = overflow(first)
  let secondOverflow = overflow(second)
  for (let step = 0; step <= 48; step++) {
    if (secondOverflow <= 0) return lastFittingZoom(second, maxZoom, fits, 24)
    if (firstOverflow <= 0) return lastFittingZoom(first, second, fits, 24)
    if (!(left < first && first < second && second < right)) break
    if (firstOverflow < secondOverflow) {
      right = second
      second = first
      secondOverflow = firstOverflow
      first = right - (right - left) * ratio
      firstOverflow = overflow(first)
    } else {
      left = first
      first = second
      firstOverflow = secondOverflow
      second = left + (right - left) * ratio
      secondOverflow = overflow(second)
    }
  }
  return undefined
}

function searchFitZoom(
  viewport: ViewportState,
  options: FitBoundsOptions,
  fits: (zoom: number) => boolean,
  iterations: number
): number {
  if (fits(viewport.maxZoom)) return viewport.maxZoom
  let low = viewport.minZoom
  let high = viewport.maxZoom
  if (!fits(low)) {
    if ((options.belowMinZoom ?? 'extend') !== 'extend') return low
    // Fixed-pixel footprints may be too large to fit at any zoom.
    for (let step = 0; step <= 40; step++) {
      high = low
      low /= 2
      if (fits(low)) break
      if (step === 40 || low === 0) return viewport.minZoom
    }
  }
  return lastFittingZoom(low, high, fits, iterations)
}

function lastFittingZoom(
  low: number,
  high: number,
  fits: (zoom: number) => boolean,
  iterations: number
): number {
  for (let step = 0; step < iterations; step++) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}

function fitZoomFloor(
  viewport: ViewportState,
  zoom: number,
  options: FitBoundsOptions
): { readonly minZoom?: number } {
  const mode = options.belowMinZoom ?? 'extend'
  if (mode !== 'extend' && mode !== 'clamp')
    throw new Error("Fit belowMinZoom must be 'extend' or 'clamp'.")
  return mode === 'extend' && zoom > 0 && zoom < viewport.minZoom
    ? { minZoom: zoom }
    : {}
}

export function clampViewportZoom(viewport: ViewportState): ViewportState {
  const validViewport = validateViewport(viewport)

  return setViewport(validViewport, {
    zoom: validViewport.zoom
  })
}

export function clampZoom(
  zoom: number,
  minZoom: number,
  maxZoom: number
): number {
  validateFiniteNumber(zoom, 'Viewport zoom')
  validateZoomRange(minZoom, maxZoom)

  return Math.min(Math.max(zoom, minZoom), maxZoom)
}

function validateViewport(viewport: ViewportState): ViewportState {
  if (typeof viewport !== 'object' || viewport === null) {
    throw new Error('Viewport must be an object.')
  }

  validateSize(viewport)
  validatePoint(viewport.center, 'Viewport center')
  validateZoomRange(viewport.minZoom, viewport.maxZoom)
  validateFiniteNumber(viewport.zoom, 'Viewport zoom')

  return viewport
}

function validateSize(size: ViewportSize): void {
  validateFiniteNumber(size.width, 'Viewport width')
  validateFiniteNumber(size.height, 'Viewport height')

  if (size.width <= 0 || size.height <= 0) {
    throw new Error('Viewport width and height must be greater than 0.')
  }
}

function validatePoint(point: ScreenPoint | WorldPoint, label: string): void {
  if (typeof point !== 'object' || point === null) {
    throw new Error(`${label} must be an object with finite x and y numbers.`)
  }

  // Building the names of both values for each point takes longer than the rest.
  if (Number.isFinite(point.x) && Number.isFinite(point.y)) return
  validateFiniteNumber(point.x, `${label} x`)
  validateFiniteNumber(point.y, `${label} y`)
}

function validateZoomRange(minZoom: number, maxZoom: number): void {
  validateFiniteNumber(minZoom, 'Viewport minZoom')
  validateFiniteNumber(maxZoom, 'Viewport maxZoom')

  if (minZoom <= 0 || maxZoom <= 0) {
    throw new Error('Viewport minZoom and maxZoom must be greater than 0.')
  }

  if (minZoom > maxZoom) {
    throw new Error('Viewport minZoom must be less than or equal to maxZoom.')
  }
}

function validateFiniteNumber(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
  }
}

function validateBounds(bounds: GraphBounds): void {
  const values = [
    ['Bounds minX', bounds.minX],
    ['Bounds minY', bounds.minY],
    ['Bounds maxX', bounds.maxX],
    ['Bounds maxY', bounds.maxY],
    ['Bounds width', bounds.width],
    ['Bounds height', bounds.height]
  ] as const

  for (const [label, value] of values) {
    validateFiniteNumber(value, label)
  }

  if (bounds.width < 0 || bounds.height < 0) {
    throw new Error(
      'Bounds width and height must be greater than or equal to 0.'
    )
  }

  if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) {
    throw new Error('Bounds minimum values must be less than maximum values.')
  }
}

function normalizePadding(padding?: ViewportPaddingInput): ViewportPadding {
  if (padding === undefined) {
    return DEFAULT_VIEWPORT_PADDING
  }

  if (typeof padding === 'number') {
    validateFiniteNumber(padding, 'Viewport padding')

    if (padding < 0) {
      throw new Error('Viewport padding must be greater than or equal to 0.')
    }

    return freezePadding({
      top: padding,
      right: padding,
      bottom: padding,
      left: padding
    })
  }

  if (typeof padding !== 'object' || padding === null) {
    throw new Error('Viewport padding must be a number or padding object.')
  }

  const normalized = {
    top: padding.top ?? 0,
    right: padding.right ?? 0,
    bottom: padding.bottom ?? 0,
    left: padding.left ?? 0
  }

  for (const [side, value] of Object.entries(normalized)) {
    validateFiniteNumber(value, `Viewport padding ${side}`)

    if (value < 0) {
      throw new Error('Viewport padding must be greater than or equal to 0.')
    }
  }

  return freezePadding(normalized)
}

function validateAvailableArea(
  viewport: ViewportState,
  padding: ViewportPadding
): void {
  if (
    viewport.width - padding.left - padding.right <= 0 ||
    viewport.height - padding.top - padding.bottom <= 0
  ) {
    throw new Error('Viewport padding must leave positive width and height.')
  }
}

function freezeViewport(viewport: ViewportState): ViewportState {
  return Object.freeze({
    width: viewport.width,
    height: viewport.height,
    center: freezePoint(viewport.center),
    zoom: viewport.zoom,
    minZoom: viewport.minZoom,
    maxZoom: viewport.maxZoom
  })
}

function freezePoint<TPoint extends ScreenPoint | WorldPoint>(
  point: TPoint
): TPoint {
  return Object.freeze({
    x: point.x,
    y: point.y
  }) as TPoint
}

function freezePadding(padding: ViewportPadding): ViewportPadding {
  return Object.freeze({
    top: padding.top,
    right: padding.right,
    bottom: padding.bottom,
    left: padding.left
  })
}
