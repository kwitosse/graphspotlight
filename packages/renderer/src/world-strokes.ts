/** Scale positive world widths with zoom, then apply a CSS-pixel minimum. */
export interface WorldStrokeOptions {
  readonly minPixels?: number
}

/**
 * Resolve native stroke widths for a render or export viewport. Nonpositive
 * strokes remain unchanged. Mark arrays and styles are reused when possible.
 *
 * @internal
 */
export function createWorldStrokeScaler(
  options: WorldStrokeOptions | undefined,
  optionName = 'worldStroke'
) {
  if (options === undefined) return undefined
  const suppliedMinimum = options.minPixels
  const minimum = suppliedMinimum === undefined ? 0 : suppliedMinimum
  if (!Number.isFinite(minimum) || minimum < 0)
    throw new RangeError(
      optionName + '.minPixels must be finite and nonnegative.'
    )

  return function scaleWorldStrokes<
    Mark extends { readonly style: { readonly strokeWidth: number } }
  >(
    marks: readonly Mark[],
    zoom: number,
    keepCssPixels?: (mark: Mark) => boolean
  ): readonly Mark[] {
    if (minimum === 0 && zoom === 1) return marks
    let result: Mark[] | undefined
    let styles: Map<Mark['style'], Mark['style']> | undefined
    marks.forEach((mark, index) => {
      const width = mark.style.strokeWidth
      if (width <= 0 || keepCssPixels?.(mark)) return
      const strokeWidth = Math.max(minimum, width * zoom)
      if (strokeWidth === width) return
      styles ??= new Map()
      let style = styles.get(mark.style)
      if (style === undefined) {
        style = { ...mark.style, strokeWidth }
        styles.set(mark.style, style)
      }
      result ??= marks.slice()
      result[index] = { ...mark, style }
    })
    return result ?? marks
  }
}
