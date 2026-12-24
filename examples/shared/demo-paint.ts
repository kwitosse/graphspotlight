import {
  networkTheme,
  darkNetwork,
  storageTeal,
  diagramOutline
} from './quick-start.js'
import type { RenderSnapshot } from '@graphspotlight/renderer'

/**
 * Dark counterpart of a light demo color, for examples that keep their light
 * engine theme and paint dark at render time (see `demo-shell.ts`).
 *
 * - Neutral colors (low chroma: grays, slate, white, near-black) mirror their lightness onto the
 *   product slate scale: a white canvas becomes the dark page surface, dark
 *   gray labels become light gray.
 * - Saturated colors keep hue and saturation. Dark accents are lifted so they
 *   stay visible on the dark canvas, pale tints become dark tints, and mid
 *   tones (category fills such as `#2563eb`) stay unchanged.
 *
 * Unknown color syntax (named colors, gradients, `var()`) is returned as is.
 */
export function darkPaint(color: string): string {
  const cached = cache.get(color)
  if (cached !== undefined) return cached
  // The built-in highlight has its own dark counterpart.
  if (color === '#1d3fc4') return '#b9c7ff'
  const rgba = parseColor(color)
  let result = color
  if (rgba !== null) {
    const [h, s, l] = rgbToHsl(rgba[0], rgba[1], rgba[2])
    // Chroma, not HSL saturation: dark slate text such as #172033 has a high
    // saturation but reads as neutral gray.
    const chroma =
      (Math.max(rgba[0], rgba[1], rgba[2]) -
        Math.min(rgba[0], rgba[1], rgba[2])) /
      255
    let next: readonly [number, number, number]
    if (chroma < 0.16 || l > 0.94 || l < 0.06) {
      // Neutral: mirror onto the slate scale of the product tokens.
      next = [218, Math.min(s, 0.12) + 0.18, 0.12 + (1 - l) * 0.8]
    } else if (l < 0.42) {
      // Lift dark accents just enough to read on the dark canvas.
      next = [h, Math.min(s, 0.6), 0.46 + (0.42 - l) * 0.35]
    } else if (l > 0.86) {
      next = [h, Math.min(s, 0.5), 0.2]
    } else {
      next = [h, s, l]
    }
    result = formatColor(hslToRgb(next[0], next[1], next[2]), rgba[3])
  }
  if (cache.size > 512) cache.clear()
  cache.set(color, result)
  return result
}

/** Background of a dark demo canvas; equals `--product-page` in dark mode. */
export const darkCanvas = '#171d29'

const cache = new Map<string, string>()

// The generic HSL conversion treats deep navy label ink as a saturated
// accent. Only use these role pairs on the examples using the network palette.
const networkPairs = new Map([
  [networkTheme.label.fill, darkNetwork.label.fill],
  [networkTheme.node.stroke, darkNetwork.node.stroke],
  [networkTheme.edge.stroke, darkNetwork.edge.stroke],
  [storageTeal, storageTeal],
  [diagramOutline, '#96b9ff'],
  ['#ceddff', '#1f3358'],
  ['#c6d9ff', '#20355a'],
  ['#abc8ff', '#263f69'],
  ['#d7e4ff', '#1b3152'],
  ['#8db6ff', '#274572']
])

/** Copies a render snapshot with every resolved paint color made dark. */
export function darkSnapshot<N, E>(
  snapshot: RenderSnapshot<N, E>
): RenderSnapshot<N, E> {
  const network =
    snapshot.theme.backgroundColor === networkTheme.backgroundColor
  const paint = network
    ? (color: string) => networkPairs.get(color) ?? darkPaint(color)
    : darkPaint
  const background = parseColor(snapshot.theme.backgroundColor)
  const lightBackground =
    background !== null &&
    rgbToHsl(background[0], background[1], background[2])[2] > 0.7
  return {
    ...snapshot,
    theme: {
      ...snapshot.theme,
      backgroundColor: lightBackground
        ? network
          ? darkNetwork.backgroundColor
          : darkCanvas
        : snapshot.theme.backgroundColor
    },
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      style: {
        ...node.style,
        fill: paint(node.style.fill),
        stroke: paint(node.style.stroke)
      }
    })),
    edges: snapshot.edges.map((edge) => ({
      ...edge,
      style: { ...edge.style, stroke: paint(edge.style.stroke) }
    })),
    labels: snapshot.labels.map((label) => ({
      ...label,
      style: {
        ...label.style,
        fill: paint(label.style.fill),
        ...(label.style.backgroundFill === undefined
          ? {}
          : { backgroundFill: paint(label.style.backgroundFill) })
      }
    }))
  }
}

type Rgba = readonly [number, number, number, number]

export function parseColor(color: string): Rgba | null {
  const value = color.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1]
  if (hex !== undefined) {
    if (hex.length === 3 || hex.length === 4) {
      const [r, g, b, a = 'f'] = hex
      return [
        parseInt(r! + r!, 16),
        parseInt(g! + g!, 16),
        parseInt(b! + b!, 16),
        parseInt(a + a, 16) / 255
      ]
    }
    if (hex.length === 6 || hex.length === 8) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      ]
    }
    return null
  }
  const rgb =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
      value
    )
  if (rgb === null) return null
  const alpha =
    rgb[4] === undefined
      ? 1
      : rgb[4].endsWith('%')
        ? Number.parseFloat(rgb[4]) / 100
        : Number.parseFloat(rgb[4])
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha]
}

function formatColor(
  [r, g, b]: readonly [number, number, number],
  alpha: number
): string {
  const hex = [r, g, b]
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('')
  return alpha >= 1
    ? `#${hex}`
    : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Number(alpha.toFixed(3))})`
}

function rgbToHsl(
  r: number,
  g: number,
  b: number
): readonly [number, number, number] {
  const red = r / 255
  const green = g / 255
  const blue = b / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h =
    max === red
      ? (green - blue) / d + (green < blue ? 6 : 0)
      : max === green
        ? (blue - red) / d + 2
        : (red - green) / d + 4
  return [h * 60, s, l]
}

function hslToRgb(
  h: number,
  s: number,
  l: number
): readonly [number, number, number] {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [f(0), f(8), f(4)]
}
