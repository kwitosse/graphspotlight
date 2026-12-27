import type {
  NodeLabelFit,
  RenderNode,
  RenderSize,
  ResolvedLabelStyle,
  ResolvedNodeStyle
} from './contract.js'
import {
  layoutLabelText,
  textDirection,
  type LabelTextMetrics
} from './label-layout.js'
import { nodeContains } from './node-shapes.js'

/** Graph units between the text and the sides of its node. */
const DEFAULT_PADDING = Object.freeze({ x: 12, y: 8 })
/** Longer texts continue on the next line. */
const DEFAULT_MAX_WIDTH = 240
const DEFAULT_FIT: NodeLabelFit = Object.freeze({})
const FIT_FIELDS = [
  'padding',
  'maxWidth',
  'maxLines',
  'minWidth',
  'minHeight'
] as const

const normalizedFits = new WeakSet<object>([DEFAULT_FIT])

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

function isValid(key: string, value: unknown): boolean {
  switch (key) {
    case 'padding':
      return (
        isSize(value) ||
        (typeof value === 'object' &&
          value !== null &&
          Object.entries(value).every(
            ([side, size]) => (side === 'x' || side === 'y') && isSize(size)
          ))
      )
    case 'maxLines':
      return (
        Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 256
      )
    case 'maxWidth':
      return isSize(value) && value > 0
    default:
      return (FIT_FIELDS as readonly string[]).includes(key) && isSize(value)
  }
}

/** Undefined for a value that is no fit. With `strict` it throws instead. */
export function normalizeLabelFit(
  input: unknown,
  strict = false
): NodeLabelFit | false | undefined {
  if (input === false) return false
  if (input === true) return DEFAULT_FIT
  if (typeof input !== 'object' || input === null) {
    if (strict) throw new TypeError('fitLabel must be a boolean or an object.')
    return undefined
  }
  if (normalizedFits.has(input)) return input
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue
    if (!isValid(key, value)) {
      if (strict) throw new TypeError(`Invalid fitLabel option: ${key}.`)
      continue
    }
    result[key] =
      typeof value === 'object' ? Object.freeze({ ...value }) : value
  }
  normalizedFits.add(Object.freeze(result))
  return result
}

const fittedStyles = new WeakMap<
  NodeLabelFit,
  WeakMap<ResolvedLabelStyle, ResolvedLabelStyle>
>()

/** The style of a label that its node grows with. */
export function fittedLabelStyle(
  style: ResolvedLabelStyle,
  fit: NodeLabelFit
): ResolvedLabelStyle {
  let styles = fittedStyles.get(fit)
  if (!styles) fittedStyles.set(fit, (styles = new WeakMap()))
  let result = styles.get(style)
  if (!result) {
    const maxLines = fit.maxLines ?? style.maxLines
    result = Object.freeze({
      ...style,
      placement: 'inside',
      maxWidth: fit.maxWidth ?? style.maxWidth ?? DEFAULT_MAX_WIDTH,
      ...(maxLines === undefined ? {} : { maxLines })
    })
    styles.set(style, result)
  }
  return result
}

let ruler: CanvasRenderingContext2D | null | undefined

function measure(text: string, style: ResolvedLabelStyle): LabelTextMetrics {
  if (ruler === undefined && typeof document !== 'undefined')
    ruler = document.createElement('canvas').getContext?.('2d') ?? null
  if (ruler) {
    ruler.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
    ruler.direction = textDirection(text, style.direction)
    return ruler.measureText(text)
  }
  // Without a page, such as on a server: wide enough for common fonts.
  let width = 0
  for (const sign of text) width += sign.codePointAt(0)! <= 0x2ff ? 0.6 : 1
  return { width: width * style.fontSize }
}

/** Sizes that come from a label. They tell such nodes from measured ones. */
const fittedSizes = new WeakSet<RenderSize>()

export function isFittedSize(size: RenderSize): boolean {
  return fittedSizes.has(size)
}

/**
 * The size at which a body has room for its label in each of these styles, so
 * that it stays the same when a selected node gets bold text.
 */
export function fitNodeToLabel(
  text: string,
  shape: ResolvedNodeStyle['shape'],
  fit: NodeLabelFit,
  styles: readonly ResolvedLabelStyle[]
): RenderSize {
  let x = 0,
    y = 0
  for (const style of styles) {
    const { lines, height } = layoutLabelText(
      text,
      fittedLabelStyle(style, fit),
      (line) => measure(line, style)
    )
    for (const line of lines) x = Math.max(x, line.width / 2)
    y = Math.max(y, height / 2)
  }
  const { padding } = fit
  const side = (axis: 'x' | 'y') =>
    typeof padding === 'number'
      ? padding
      : (padding?.[axis] ?? DEFAULT_PADDING[axis])
  const width = Math.max(2 * (x + side('x')), fit.minWidth ?? 0, 1)
  const height = Math.max(2 * (y + side('y')), fit.minHeight ?? 0, 1)
  // Slanted and round sides need more room than a box.
  const holds = (scale: number) => {
    const body = {
      boundary: 'rectangle',
      size: { width: width * scale, height: height * scale },
      style: { shape }
    } as RenderNode
    return (
      nodeContains(body, { x, y }) &&
      nodeContains(body, { x: -x, y }) &&
      nodeContains(body, { x, y: -y }) &&
      nodeContains(body, { x: -x, y: -y })
    )
  }
  let low = 1,
    high = 1
  while (high < 64 && !holds(high)) {
    low = high
    high *= 2
  }
  for (let step = 0; step < 10 && high > 1; step++) {
    const middle = (low + high) / 2
    if (holds(middle)) high = middle
    else low = middle
  }
  const size = Object.freeze({
    width: Math.ceil(width * high),
    height: Math.ceil(height * high)
  })
  fittedSizes.add(size)
  return size
}
