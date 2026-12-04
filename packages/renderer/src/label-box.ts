import type { ResolvedLabelStyle } from './contract.js'

/** A defined value selects the centered Alpha.2 stroke, including an explicit zero. */
export function legacyLabelBorderWidth(
  style: ResolvedLabelStyle
): number | undefined {
  if (
    style.backgroundStrokeWidth === undefined &&
    style.rotation === undefined &&
    style.pathLabelOverlap === undefined
  )
    return undefined
  const width = style.backgroundStrokeWidth ?? 1
  return style.backgroundStroke && Number.isFinite(width) && width > 0
    ? width
    : 0
}
