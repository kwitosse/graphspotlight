export type OpaqueRgb = readonly [number, number, number]
/** Bounded, DOM-independent subset; unsupported paints stay canonical. */
export function parseOpaqueColor(value: string): OpaqueRgb | null {
  if (typeof value !== 'string' || value.length > 128) return null
  if (/^(black|white)$/i.test(value))
    return value.toLowerCase() === 'white' ? [255, 255, 255] : [0, 0, 0]
  if (/^#[\da-f]{3,4}$/i.test(value)) {
    if (value.length === 5 && value[4].toLowerCase() !== 'f') return null
    return [1, 2, 3].map((index) =>
      parseInt(value[index] + value[index], 16)
    ) as unknown as OpaqueRgb
  }
  if (/^#[\da-f]{6}(?:ff)?$/i.test(value))
    return [1, 3, 5].map((index) =>
      parseInt(value.slice(index, index + 2), 16)
    ) as unknown as OpaqueRgb
  const match = /^(rgb|rgba)\(([^()]*)\)$/i.exec(value)
  if (!match) return null
  const body = match[2].trim(),
    comma = body.includes(','),
    halves = body.split('/')
  if (halves.length > 2 || (comma && halves.length > 1)) return null
  const parts = comma
    ? body.split(',').map((part) => part.trim())
    : [
        ...halves[0].trim().split(/\s+/),
        ...(halves[1] === undefined ? [] : [halves[1].trim()])
      ]
  if (
    parts.length < 3 ||
    parts.length > 4 ||
    (!comma &&
      (halves.length === 1 ? parts.length !== 3 : parts.length !== 4)) ||
    (comma &&
      parts
        .slice(0, 3)
        .some((part) => part.endsWith('%') !== parts[0].endsWith('%'))) ||
    parts.some((part) => !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(part)) ||
    (match[1].toLowerCase() === 'rgba' && parts.length !== 4)
  )
    return null
  const alpha = parts[3]
  if (
    alpha !== undefined &&
    Number(alpha.replace('%', '')) !== (alpha.endsWith('%') ? 100 : 1)
  )
    return null
  const channels = parts
    .slice(0, 3)
    .map((part) =>
      Math.max(
        0,
        Math.min(
          255,
          Number(part.replace('%', '')) * (part.endsWith('%') ? 2.55 : 1)
        )
      )
    )
  return channels.every(Number.isFinite)
    ? (channels as unknown as OpaqueRgb)
    : null
}
export function interpolateOpaqueColor(
  from: OpaqueRgb,
  to: OpaqueRgb,
  progress: number
): OpaqueRgb {
  return from.map(
    (value, index) => value + (to[index] - value) * progress
  ) as unknown as OpaqueRgb
}
export function rgbPaint(color: OpaqueRgb): string {
  return `rgb(${color.map((value) => Math.round(value)).join(' ')})`
}

function luminance(color: OpaqueRgb): number {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrastRatio(a: OpaqueRgb, b: OpaqueRgb): number {
  const first = luminance(a),
    second = luminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

const DARK_INK = '#0f172a'
const LIGHT_INK = '#ffffff'
const DARK_RGB: OpaqueRgb = [15, 23, 42]

/** Dark or light text for a background. White wins while it reads well. */
export function readableInk(background: OpaqueRgb | null): string {
  if (!background) return LIGHT_INK
  const light = contrastRatio(background, [255, 255, 255])
  return light >= 3 || light >= contrastRatio(background, DARK_RGB)
    ? LIGHT_INK
    : DARK_INK
}

/** A color area that a layer paints behind labels. */
export interface FilledArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly fill: string
  readonly opacity?: number
}

/** Splits a hex or `rgb()` color into its opaque color and its alpha. */
function parseTranslucentColor(
  value: string
): readonly [OpaqueRgb, number] | null {
  const opaque = parseOpaqueColor(value)
  if (opaque) return [opaque, 1]
  if (value.length > 128) return null
  const hex = /^#(?:([\da-f]{3})([\da-f])|([\da-f]{6})([\da-f]{2}))$/i.exec(
    value
  )
  if (hex) {
    const color = parseOpaqueColor(`#${hex[1] ?? hex[3]}`)
    const alpha = hex[2] ? hex[2] + hex[2] : hex[4]
    return color && [color, parseInt(alpha, 16) / 255]
  }
  const rgba = /^rgba?\((.*)[,/]\s*(\d*\.?\d+)(%?)\s*\)$/i.exec(value)
  const color = rgba && parseOpaqueColor(`rgb(${rgba[1]})`)
  if (!color) return null
  return [color, Math.min(1, Number(rgba[2]) / (rgba[3] ? 100 : 1))]
}

/**
 * The color at a point after painting the areas over an opaque background. A
 * color in another notation than hex or `rgb()` is left out.
 */
export function colorOver(
  background: string,
  areas: readonly FilledArea[],
  point: { readonly x: number; readonly y: number }
): string {
  let color: OpaqueRgb | null = null
  for (const { x, y, width, height, fill, opacity = 1 } of areas) {
    if (
      point.x < x ||
      point.y < y ||
      point.x > x + width ||
      point.y > y + height
    )
      continue
    const paint = parseTranslucentColor(fill)
    const below: OpaqueRgb | null = color ?? parseOpaqueColor(background)
    if (paint && below)
      color = interpolateOpaqueColor(below, paint[0], paint[1] * opacity)
  }
  return color ? rgbPaint(color) : background
}
