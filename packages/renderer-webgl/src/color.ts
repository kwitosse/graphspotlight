import { warnUndrawableColor } from '@graphspotlight/renderer'

/**
 * Straight (non-premultiplied) RGBA channels in [0, 1].
 *
 * @internal
 */
export type RgbaColor = readonly [number, number, number, number]

const TRANSPARENT: RgbaColor = Object.freeze([0, 0, 0, 0]) as RgbaColor
const BLACK: RgbaColor = Object.freeze([0, 0, 0, 1]) as RgbaColor

/**
 * Parse the serialized forms a Canvas 2D context produces (`#rrggbb`,
 * `rgba(r, g, b, a)`) plus short hex, 8-digit hex and `transparent`.
 * Returns null for anything else so callers can normalize through Canvas.
 *
 * @internal
 */
export function parseSerializedColor(value: string): RgbaColor | null {
  const text = value.trim().toLowerCase()
  if (text === 'transparent') return TRANSPARENT
  if (text.startsWith('#')) {
    const hex = text.slice(1)
    if (!/^[0-9a-f]+$/.test(hex)) return null
    const expand =
      hex.length === 3 || hex.length === 4
        ? [...hex].map((digit) => digit + digit).join('')
        : hex
    if (expand.length !== 6 && expand.length !== 8) return null
    const channel = (index: number) =>
      parseInt(expand.slice(index * 2, index * 2 + 2), 16) / 255
    return Object.freeze([
      channel(0),
      channel(1),
      channel(2),
      expand.length === 8 ? channel(3) : 1
    ]) as RgbaColor
  }
  const match = /^rgba?\(([^)]*)\)$/.exec(text)
  if (!match) return null
  const parts = match[1].split(/[\s,/]+/).filter((part) => part.length > 0)
  if (parts.length !== 3 && parts.length !== 4) return null
  const numbers = parts.map((part, index) => {
    const percent = part.endsWith('%')
    const parsed = Number(percent ? part.slice(0, -1) : part)
    if (!Number.isFinite(parsed)) return Number.NaN
    if (index === 3) return clamp01(percent ? parsed / 100 : parsed)
    return clamp01(percent ? parsed / 100 : parsed / 255)
  })
  if (numbers.some(Number.isNaN)) return null
  return Object.freeze([
    numbers[0],
    numbers[1],
    numbers[2],
    numbers[3] ?? 1
  ]) as RgbaColor
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/** Browsers keep `oklch()`, `lab()` and the like as written, so paint them. */
function paintedColor(context: CanvasRenderingContext2D): RgbaColor {
  context.clearRect(0, 0, 1, 1)
  context.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
  return Object.freeze([r / 255, g / 255, b / 255, a / 255]) as RgbaColor
}

/** @internal */
export type ColorResolver = (css: string) => RgbaColor

/**
 * Resolve any CSS color the same way Canvas 2D does by round-tripping it
 * through `fillStyle`, with a bounded cache. Without a document only the
 * serialized forms are understood and unknown colors become opaque black,
 * matching Canvas' fallback for an invalid first assignment.
 *
 * @internal
 */
export function createColorResolver(
  document: Document | undefined = globalThis.document,
  limit = 2048
): ColorResolver {
  const cache = new Map<string, RgbaColor>()
  let context: CanvasRenderingContext2D | null | undefined
  return (css) => {
    const cached = cache.get(css)
    if (cached) return cached
    let resolved = parseSerializedColor(css)
    if (resolved === null) {
      warnUndrawableColor(css)
      if (context === undefined)
        context =
          document
            ?.createElement('canvas')
            .getContext('2d', { willReadFrequently: true }) ?? null
      if (context) {
        context.fillStyle = '#000000'
        context.fillStyle = css
        resolved =
          parseSerializedColor(String(context.fillStyle)) ??
          paintedColor(context)
      } else resolved = BLACK
    }
    if (cache.size >= limit) cache.delete(cache.keys().next().value!)
    cache.set(css, resolved)
    return resolved
  }
}
