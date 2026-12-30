import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphAttributes
} from '@graphspotlight/core'
import type { ResolvedTheme } from '@graphspotlight/renderer'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  parseOpaqueColor
} from '@graphspotlight/renderer/internal'

/** How one group looks, open and closed. */
export interface GraphGroupStyle {
  /**
   * The color of the group, as a hex or `rgb()` color. The box gets a light
   * tint and a border of it, and the node of the closed group is filled with it.
   */
  readonly color?: string
  /** Fill of the box, instead of the tint. */
  readonly fill?: string
  /** Border of the box, instead of the one from `color`. */
  readonly stroke?: string
  /** Width of the border in CSS pixels. Defaults to 1. */
  readonly strokeWidth?: number
  /** Lengths of dashes and gaps in CSS pixels. Defaults to a solid border. */
  readonly strokeDash?: readonly number[]
  /** The name on the border of the box. */
  readonly label?: {
    readonly color?: string
    /** Size in CSS pixels, from 8 to 32. Defaults to 12. */
    readonly fontSize?: number
    /** From 1 to 1000. Defaults to 400. */
    readonly fontWeight?: number
  }
}

function text(value: unknown, name: string): void {
  if (value !== undefined && (typeof value !== 'string' || !value.trim()))
    throw new TypeError(`Group style ${name} must be a color.`)
}

function between(value: unknown, low: number, high: number, name: string) {
  if (
    value !== undefined &&
    (typeof value !== 'number' || !(value >= low && value <= high))
  )
    throw new RangeError(
      `Group style ${name} must be a number from ${low} to ${high}.`
    )
}

/** Checks and copies a style, so later changes of the object do nothing. */
export function normalizeGroupStyle(style: GraphGroupStyle): GraphGroupStyle {
  if (typeof style !== 'object' || style === null)
    throw new TypeError('Group style must be an object.')
  const { color, fill, stroke, strokeWidth, strokeDash, label } = style
  if (color !== undefined && !parseOpaqueColor(color))
    throw new TypeError('Group style color must be a hex or rgb() color.')
  text(fill, 'fill')
  text(stroke, 'stroke')
  text(label?.color, 'label.color')
  between(strokeWidth, 0, 32, 'strokeWidth')
  between(label?.fontSize, 8, 32, 'label.fontSize')
  between(label?.fontWeight, 1, 1000, 'label.fontWeight')
  if (
    strokeDash !== undefined &&
    (!Array.isArray(strokeDash) ||
      strokeDash.length > 16 ||
      !strokeDash.every((length) => length >= 0 && length < Infinity))
  )
    throw new TypeError(
      'Group style strokeDash must be up to 16 finite, nonnegative lengths.'
    )
  return Object.freeze({
    ...style,
    ...(strokeDash && { strokeDash: Object.freeze([...strokeDash]) }),
    ...(label && { label: Object.freeze({ ...label }) })
  })
}

/** A group color that lets what is below shine through. */
export function groupTint(
  color: string | undefined,
  alpha: number
): string | undefined {
  const channels = color === undefined ? null : parseOpaqueColor(color)
  return channels
    ? `rgba(${channels.map(Math.round).join(',')},${alpha})`
    : undefined
}

/** The attributes of the node of a closed group, which takes its color. */
export function closedGroupAttributes(
  attributes: Readonly<GraphAttributes> = Object.freeze({}),
  style: GraphGroupStyle | undefined,
  /** The number of nodes inside, when the node shows it. */
  amount?: number
): Readonly<GraphAttributes> {
  // The layouts keep room for this size.
  const side = Math.max(24, 4 * Math.sqrt(amount ?? 0))
  const own = attributes[GRAPHORA_STYLE_ATTRIBUTE]
  return Object.freeze({
    ...(amount && {
      [GRAPHORA_NODE_SIZE_ATTRIBUTE]: Object.freeze({
        width: side,
        height: side
      })
    }),
    ...attributes,
    [GRAPHORA_STYLE_ATTRIBUTE]: Object.freeze({
      // It stands for an area of the graph, which grows with the zoom.
      maxSize: 0,
      ...(style?.color && { fill: style.color }),
      ...(amount && { shape: 'ellipse' }),
      ...(typeof own === 'object' && own !== null && !Array.isArray(own) && own)
    })
  })
}

/** The width of an edge that shows for how many it stands. */
export const mergedEdgeAttributes = (
  attributes: Readonly<GraphAttributes>,
  count: number,
  /** The number of edges in the strongest one. */
  most: number
): Readonly<GraphAttributes> =>
  Object.freeze({
    [GRAPHORA_STYLE_ATTRIBUTE]: Object.freeze({
      strokeWidth: Math.min(6, 1 + Math.log2(count) / 2),
      // Weak ones stay in the background of a dense picture.
      opacity: 0.15 + 0.45 * Math.sqrt(count / most)
    }),
    ...attributes
  })

/** What a name stands on. A see-through graph uses the paper of its labels. */
export function namePaper(theme: ResolvedTheme): string {
  const { backgroundColor, label } = theme
  return backgroundColor === 'transparent'
    ? (label.backgroundFill ?? backgroundColor)
    : backgroundColor
}
