import { createColorStyleScale } from '@graphspotlight/renderer'
import type { ColorScale, ColorValue, EdgeData, NodeData } from './model'
import type { Colors } from './theme'

export const RADIUS = { default: 14, min: 8, max: 30 }
const EDGE_WIDTH = { min: 1, max: 7, thick: 3.5 }

/** Turns what Python sends into a CSS color. */
export function createColorReader(colors: Colors) {
  const range = createColorStyleScale({
    domain: [0, 1],
    range: [...colors.range],
    missing: colors.other
  })
  return (value: ColorValue | undefined, scale: ColorScale | null) => {
    if (typeof value === 'string') return value
    if (!scale) return undefined
    if (typeof value !== 'number') return colors.other
    return scale.kind === 'categories' ? colors.groups[value] : range.map(value)
  }
}

export const readRadius = (
  data: NodeData | undefined,
  hasSizes: boolean,
  radii = RADIUS
): number =>
  hasSizes
    ? radii.min +
      // The area grows with the value, because people compare areas.
      (radii.max - radii.min) * Math.sqrt(data?.size ?? 0)
    : radii.default

export const readWidth = (data: EdgeData | undefined): number | undefined =>
  typeof data?.size === 'number'
    ? EDGE_WIDTH.min + (EDGE_WIDTH.max - EDGE_WIDTH.min) * data.size
    : data?.line === 'thick'
      ? EDGE_WIDTH.thick
      : undefined

const DASHES = { dashed: [7, 5], dotted: [2, 4] }

export const readDash = (
  data: EdgeData | undefined
): readonly number[] | undefined => DASHES[data?.line as keyof typeof DASHES]

/** An arrowhead has to be wider than its line. */
export const arrowSize = (width: number) => 5 + width * 1.8

export function defined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as T
}
