import type { RenderSnapshot } from './contract.js'
import type { ViewportState } from './viewport.js'

export const MIN_VIEWPORT_RASTER_ITEMS = 50_000
/** One drawing of an app costs as much as many built-in items. */
export const MIN_VIEWPORT_RASTER_DRAWINGS = 1_000
const MAX_BACKING_PIXELS = 8_388_608
const REST_DELAY_MS = 64

/** One bounded copy of the last exact paint, reused across camera-only frames. */
export class CanvasViewportRaster {
  private bitmap: HTMLCanvasElement | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private settle = false

  preview(
    surface: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    previous: RenderSnapshot,
    next: RenderSnapshot,
    repaint: () => void,
    /** Few items, but slow ones. */
    slow = false
  ): boolean {
    if (
      this.settle ||
      (!slow &&
        previous.nodes.length + previous.edges.length <
          MIN_VIEWPORT_RASTER_ITEMS) ||
      previous.nodes !== next.nodes ||
      previous.edges !== next.edges ||
      previous.labels !== next.labels ||
      previous.interaction !== next.interaction ||
      previous.theme.backgroundColor !== next.theme.backgroundColor ||
      surface.width === 0 ||
      surface.height === 0 ||
      surface.width * surface.height > MAX_BACKING_PIXELS
    )
      return false

    const destination = rasterDestination(
      previous.viewport,
      next.viewport,
      surface
    )
    if (!destination) return false

    if (this.bitmap === undefined) {
      const copy = surface.ownerDocument.createElement('canvas')
      copy.width = surface.width
      copy.height = surface.height
      const target = copy.getContext('2d')
      if (!target) return false
      target.drawImage(surface, 0, 0)
      this.bitmap = copy
    }

    const { x, y, width, height } = destination
    const left = Math.max(0, x)
    const top = Math.max(0, y)
    const right = Math.min(surface.width, x + width)
    const bottom = Math.min(surface.height, y + height)
    context.save()
    try {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.globalAlpha = 1
      context.clearRect(0, 0, surface.width, surface.height)
      context.fillStyle = next.theme.backgroundColor
      context.fillRect(0, 0, surface.width, top)
      context.fillRect(0, bottom, surface.width, surface.height - bottom)
      context.fillRect(0, top, left, bottom - top)
      context.fillRect(right, top, surface.width - right, bottom - top)
      context.drawImage(this.bitmap, x, y, width, height)
    } finally {
      context.restore()
    }

    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.settle = true
      repaint()
    }, REST_DELAY_MS)
    return true
  }

  clear(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
    this.settle = false
    if (this.bitmap) {
      this.bitmap.width = 0
      this.bitmap.height = 0
      this.bitmap = undefined
    }
  }
}

function rasterDestination(
  previous: ViewportState,
  next: ViewportState,
  surface: HTMLCanvasElement
): { x: number; y: number; width: number; height: number } | undefined {
  if (
    previous.width !== next.width ||
    previous.height !== next.height ||
    next.width <= 0 ||
    next.height <= 0
  )
    return undefined
  const scale = next.zoom / previous.zoom
  const dx = (previous.center.x - next.center.x) * next.zoom
  const dy = (previous.center.y - next.center.y) * next.zoom
  if (
    ![scale, dx, dy].every(Number.isFinite) ||
    (scale === 1 && dx === 0 && dy === 0) ||
    scale < 0.65 ||
    scale > 1.5 ||
    Math.abs(dx) > next.width / 3 ||
    Math.abs(dy) > next.height / 3
  )
    return undefined
  return {
    x: (1 - scale) * (surface.width / 2) + (dx * surface.width) / next.width,
    y: (1 - scale) * (surface.height / 2) + (dy * surface.height) / next.height,
    width: surface.width * scale,
    height: surface.height * scale
  }
}
