import type { GraphEngine } from '@graphspotlight/engine'
import type { FitBoundsOptions, WorldRectangle } from '@graphspotlight/renderer'

/** Reframe an opt-in demo when its drawing surface changes size. */
export function observeDemoFit<N, E>(
  surface: HTMLElement,
  engine: GraphEngine<N, E>,
  bounds: () => WorldRectangle | null,
  options: Pick<FitBoundsOptions, 'padding'> & {
    afterFit?: () => void
    /** `'rendered'` frames drawn node bodies and labels instead of `bounds`. */
    extent?: 'rendered'
  } = {}
): () => void {
  let previousWidth = 0
  let previousHeight = 0
  let frame = 0
  const fit = () => {
    const { width, height } = engine.getViewport()
    if (width === previousWidth && height === previousHeight) return
    if (width <= 32 || height <= 32) return

    const rectangle = bounds()
    if (!rectangle) return

    previousWidth = width
    previousHeight = height
    const padding = options.padding ?? 16
    if (options.extent === 'rendered')
      engine.fitToView({ padding, extent: 'rendered' })
    else engine.zoomToRectangle(rectangle, { padding })
    options.afterFit?.()
  }
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    // The engine's observer has applied the new surface size by this frame.
    frame = requestAnimationFrame(fit)
  })
  observer.observe(surface)
  fit()
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
  }
}

/** After initial layout, keep small starter graphs in view on rotation. */
export function refitOnResize(surface: HTMLElement, refit: () => void) {
  let width = surface.clientWidth
  let height = surface.clientHeight
  let frame = 0
  const observer = new ResizeObserver(() => {
    if (surface.clientWidth === width && surface.clientHeight === height) return
    width = surface.clientWidth
    height = surface.clientHeight
    cancelAnimationFrame(frame)
    if (width > 64 && height > 64) frame = requestAnimationFrame(refit)
  })
  observer.observe(surface)
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
  }
}
