import type { Point } from '@graphspotlight/core'
import { panBy, type ViewportState } from './viewport.js'

export interface EdgeAutoPanOptions {
  /** CSS pixels from the edge where panning can start. Defaults to 40. */
  readonly edgeZonePx?: number
  /** Maximum camera movement in CSS pixels per second. Defaults to 720. */
  readonly speedPxPerSecond?: number
}

/**
 * A browser-frame loop shared by graph input and connection editing.
 *
 * @internal
 */
export function createEdgeAutoPan(
  getViewport: () => ViewportState,
  apply: (viewport: ViewportState) => boolean
): {
  update(point: Readonly<Point>, options: false | EdgeAutoPanOptions): void
  stop(): void
} {
  let pending: number | undefined
  let lastTime: number | undefined
  let pointer: Readonly<Point> | undefined
  let zone = 40,
    speed = 720
  const stop = () => {
    if (pending !== undefined) cancelAnimationFrame(pending)
    pending = undefined
    lastTime = undefined
    pointer = undefined
  }
  const factor = (coordinate: number, size: number) => {
    const edge = Math.min(zone, size / 2)
    if (edge <= 0) return 0
    if (coordinate < edge) return -Math.min(1, (edge - coordinate) / edge)
    return Math.min(1, Math.max(0, (coordinate - (size - edge)) / edge))
  }
  const direction = (point: Readonly<Point>, viewport: ViewportState) => ({
    x: factor(point.x, viewport.width),
    y: factor(point.y, viewport.height)
  })
  const frame = (time: number) => {
    pending = undefined
    if (!pointer) return
    const viewport = getViewport()
    const { x, y } = direction(pointer, viewport)
    const elapsed =
      lastTime === undefined
        ? 1 / 60
        : Math.max(0, Math.min(0.05, (time - lastTime) / 1000))
    lastTime = time
    const distance = (speed * elapsed) / Math.max(1, Math.hypot(x, y))
    if (
      (x === 0 && y === 0) ||
      !apply(panBy(viewport, { x: -x * distance, y: -y * distance }))
    ) {
      stop()
      return
    }
    if (pointer && pending === undefined) pending = requestAnimationFrame(frame)
  }
  return {
    update(point, options) {
      if (options === false || typeof requestAnimationFrame !== 'function') {
        stop()
        return
      }
      zone = options.edgeZonePx ?? 40
      speed = options.speedPxPerSecond ?? 720
      if (
        !Number.isFinite(zone) ||
        zone <= 0 ||
        !Number.isFinite(speed) ||
        speed <= 0
      )
        throw new TypeError(
          'Edge auto-pan zone and speed must be positive finite numbers.'
        )
      const { x, y } = direction(point, getViewport())
      if (x === 0 && y === 0) {
        stop()
        return
      }
      pointer = point
      pending ??= requestAnimationFrame(frame)
    },
    stop
  }
}
