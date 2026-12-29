import type { GraphImageExport } from './contract.js'
import {
  escapeSvg,
  svgNumber,
  svgPaint,
  xmlSafeText
} from './svg-primitives.js'
import type { GraphSvgExport } from './svg-export.js'

export type WatermarkPosition =
  'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface WatermarkOptions {
  readonly text: string
  /**
   * `center` runs in large letters from the lower left to the upper right, the
   * others stand small in a corner. Defaults to `center`.
   */
  readonly position?: WatermarkPosition
  /** Any CSS color that SVG knows. Defaults to a gray for light and dark. */
  readonly color?: string
  /** From 0 to 1. Defaults to 0.2 in the center and 0.8 in a corner. */
  readonly opacity?: number
  /** In CSS pixels. By default it fits the picture. */
  readonly fontSize?: number
  /** Defaults to `system-ui, sans-serif`. */
  readonly fontFamily?: string
}

const CORNER_MARGIN = 12
/** The width of a letter as a part of its height, for a first guess. */
const LETTER_WIDTH = 0.58

interface PlacedMark {
  readonly x: number
  readonly y: number
  /** In degrees. */
  readonly angle: number
  readonly anchor: 'start' | 'middle' | 'end'
  readonly text: string
  readonly color: string
  readonly opacity: number
  readonly fontSize: number
  readonly fontFamily: string
}

function placeMark(
  width: number,
  height: number,
  options: WatermarkOptions
): PlacedMark {
  const { text, position = 'center', color = '#64748b' } = options
  if (typeof text !== 'string' || !text.trim())
    throw new TypeError('A watermark needs a text.')
  const isCenter = position === 'center'
  const opacity = options.opacity ?? (isCenter ? 0.2 : 0.8)
  if (!(opacity >= 0 && opacity <= 1))
    throw new RangeError('The opacity of a watermark must be from 0 to 1.')
  if (options.fontSize !== undefined && !(options.fontSize > 0))
    throw new RangeError('The font size of a watermark must be positive.')
  const room = isCenter ? Math.hypot(width, height) * 0.7 : width / 2
  const fontSize =
    options.fontSize ??
    Math.min(
      room / (text.length * LETTER_WIDTH),
      isCenter ? height / 3 : Math.max(12, height / 40)
    )
  const shared = {
    text,
    color,
    opacity,
    fontSize,
    fontFamily: options.fontFamily ?? 'system-ui, sans-serif'
  }
  // Half of a capital letter, so that the text has its middle on the point.
  const middle = fontSize * 0.36
  if (isCenter) {
    const angle = -Math.atan2(height, width)
    return {
      ...shared,
      x: width / 2 - Math.sin(angle) * middle,
      y: height / 2 + Math.cos(angle) * middle,
      angle: (angle * 180) / Math.PI,
      anchor: 'middle'
    }
  }
  const isLeft = position.endsWith('left')
  return {
    ...shared,
    x: isLeft ? CORNER_MARGIN : width - CORNER_MARGIN,
    y: position.startsWith('top')
      ? CORNER_MARGIN + 2 * middle
      : height - CORNER_MARGIN,
    angle: 0,
    anchor: isLeft ? 'start' : 'end'
  }
}

function markSvg(
  exported: GraphSvgExport,
  options: WatermarkOptions
): GraphSvgExport {
  const mark = placeMark(exported.width, exported.height, options)
  const { fontFamily } = mark
  const [x, y, angle] = [mark.x, mark.y, mark.angle].map(svgNumber)
  const element =
    `<g transform="rotate(${angle} ${x} ${y})" opacity="${svgNumber(mark.opacity)}">` +
    `<text x="${x}" y="${y}" text-anchor="${mark.anchor}" font-family="${escapeSvg(fontFamily)}" font-size="${svgNumber(mark.fontSize)}" font-weight="600" fill="${svgPaint(mark.color)}">${escapeSvg(xmlSafeText(mark.text))}</text></g>`
  const end = exported.svg.lastIndexOf('</svg>')
  const svg = exported.svg.slice(0, end) + element + '</svg>'
  return Object.freeze({
    ...exported,
    svg,
    dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    fontFamilies: Object.freeze([
      ...new Set([...exported.fontFamilies, fontFamily])
    ])
  })
}

async function markImage(
  exported: GraphImageExport,
  options: WatermarkOptions
): Promise<GraphImageExport> {
  const mark = placeMark(exported.displayWidth, exported.displayHeight, options)
  const image = new Image()
  image.src = exported.dataUrl
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = exported.width
  canvas.height = exported.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('A watermark needs a 2D canvas context.')
  context.drawImage(image, 0, 0)
  context.scale(
    exported.width / exported.displayWidth,
    exported.height / exported.displayHeight
  )
  context.translate(mark.x, mark.y)
  context.rotate((mark.angle * Math.PI) / 180)
  context.globalAlpha = mark.opacity
  context.fillStyle = mark.color
  context.font = `600 ${mark.fontSize}px ${mark.fontFamily}`
  context.textAlign =
    mark.anchor === 'middle'
      ? 'center'
      : mark.anchor === 'start'
        ? 'left'
        : 'right'
  context.fillText(mark.text, 0, 0)
  return Object.freeze({
    ...exported,
    dataUrl: canvas.toDataURL(exported.type, 0.95)
  })
}

/**
 * Writes a text over a finished picture, such as a draft note or the source. An
 * SVG is ready at once and keeps the text as text. A PNG, JPEG or WebP picture
 * has to be painted again, so it comes as a promise. For a PDF, give
 * `exportGraphPdf` an `exportSvg` that adds it.
 */
export function addWatermark(
  exported: GraphSvgExport,
  options: WatermarkOptions
): GraphSvgExport
export function addWatermark(
  exported: GraphImageExport,
  options: WatermarkOptions
): Promise<GraphImageExport>
export function addWatermark(
  exported: GraphSvgExport | GraphImageExport,
  options: WatermarkOptions
): GraphSvgExport | Promise<GraphImageExport> {
  return 'svg' in exported
    ? markSvg(exported, options)
    : markImage(exported, options)
}
