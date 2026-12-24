// Chrome and Safari draw nothing above 2^28 pixels, Firefox nothing above a side
// of 32767. The margin covers rounding each side to whole pixels.
const MAX_CANVAS_PIXELS = 2 ** 28 - 2 ** 15
const MAX_CANVAS_SIDE = 32766

/** Lowers a pixel ratio until a canvas of this CSS size can be drawn at all. */
export function fitCanvasPixelRatio(
  ratio: number,
  { width, height }: { readonly width: number; readonly height: number }
): number {
  return Math.min(
    ratio,
    MAX_CANVAS_SIDE / Math.max(width, height),
    Math.sqrt(MAX_CANVAS_PIXELS / (width * height))
  )
}

/** The query must match the current screen resolution each time it is armed. */
export function observeDevicePixelRatio(
  view: Window | null | undefined,
  onChange: () => void
): () => void {
  let query: MediaQueryList | undefined
  let active = true

  const remove = () => {
    query?.removeEventListener?.('change', update)
    query = undefined
  }
  const watch = () => {
    query = view?.matchMedia?.(`(resolution: ${view.devicePixelRatio}dppx)`)
    query?.addEventListener?.('change', update)
  }
  const update = () => {
    if (!active) return
    remove()
    watch()
    onChange()
  }

  watch()
  return () => {
    active = false
    remove()
  }
}
