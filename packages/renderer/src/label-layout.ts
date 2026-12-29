import type {
  LabelPart,
  LabelParts,
  RenderLabel,
  ResolvedLabelStyle
} from './contract.js'
import type { ViewportPadding } from './viewport.js'

const insetSides = ['top', 'right', 'bottom', 'left'] as const

export function normalizeLabelInsets(
  input: Partial<ViewportPadding>
): Partial<ViewportPadding> {
  if (
    !input ||
    typeof input !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
    Object.keys(input).some(
      (key) => !(insetSides as readonly string[]).includes(key)
    )
  ) {
    throw new TypeError(
      'Label background insets require top, right, bottom or left values.'
    )
  }
  const result: Partial<Record<keyof ViewportPadding, number>> = {}
  for (const side of insetSides) {
    const value = input[side]
    if (value === undefined) continue
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError(
        'Label background insets must be finite and nonnegative.'
      )
    result[side] = value
  }
  return Object.freeze(result)
}

export interface LabelTextMetrics {
  readonly width: number
  readonly actualBoundingBoxAscent?: number
  readonly actualBoundingBoxDescent?: number
  readonly actualBoundingBoxLeft?: number
  readonly actualBoundingBoxRight?: number
  readonly fontBoundingBoxAscent?: number
  readonly fontBoundingBoxDescent?: number
}
/** What the built-in renderers pass as `measure`: it can also keep layouts. */
export interface LabelMeasure {
  (text: string, label: RenderLabel): LabelTextMetrics
  /** Finished layouts of frozen labels, dropped when their metrics change. */
  readonly layouts?: WeakMap<RenderLabel, LabelTextLayout>
  /** The caller draws the labels, so ones outside the viewport may be left out. */
  readonly visibleOnly?: boolean
}
export interface LabelTextLine {
  readonly text: string
  readonly width: number
  readonly x: number
  /** Alphabetic baseline relative to the block center, in CSS pixels. */
  readonly baseline: number
  /** Its own look. A line of text can have several of them side by side. */
  readonly part?: LabelPart
}
export interface LabelTextLayout {
  readonly fullText: string
  readonly lines: readonly LabelTextLine[]
  readonly width: number
  readonly height: number
  /** From a node's existing top/em anchor to the complete block center. */
  readonly nodeAnchorOffset: number
  readonly direction: 'ltr' | 'rtl'
  readonly truncated: boolean
}

/**
 * What `createLabelParts` really returns. The code that lays out parts comes with
 * it, so that only apps with such labels load it.
 */
export interface DrawnLabelParts extends LabelParts {
  /** Largest size of a part, at least 1. */
  readonly largest: number
  /** The same parts without colors. */
  readonly plain: DrawnLabelParts
  readonly layout: (
    style: ResolvedLabelStyle,
    measure: (text: string, style?: ResolvedLabelStyle) => LabelTextMetrics,
    scale: number
  ) => LabelTextLayout
  /** Attributes of a part in an SVG text. */
  readonly svg: (part: LabelPart, fontSize: number) => string
}

const RTL_LETTERS =
  /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u

/**
 * The reading direction of a text: the wanted one, or that of its first letter.
 *
 * @hidden
 */
export function textDirection(
  text: string,
  wanted?: 'ltr' | 'rtl'
): 'ltr' | 'rtl' {
  if (wanted !== undefined) return wanted
  if (!RTL_LETTERS.test(text)) return 'ltr'
  return RTL_LETTERS.test(/\p{L}/u.exec(text)?.[0] ?? '') ? 'rtl' : 'ltr'
}

/**
 * Where Canvas anchors the em box of an unformatted single line. Other labels
 * return null and draw their lines at the measured baselines.
 */
export function emBoxAnchor(
  label: Pick<RenderLabel, 'ownerType' | 'layoutCenter' | 'style'> & {
    readonly textLayout: Pick<LabelTextLayout, 'lines' | 'truncated'>
  }
): 'top' | 'middle' | null {
  const { style, textLayout } = label
  if (
    textLayout.truncated ||
    textLayout.lines.length !== 1 ||
    style.parts ||
    style.maxWidth !== undefined ||
    style.maxLines !== undefined ||
    style.lineHeight !== undefined ||
    style.backgroundFill !== undefined ||
    style.backgroundPadding !== undefined ||
    style.backgroundInsets !== undefined
  )
    return null
  return label.ownerType === 'node' && label.layoutCenter === undefined
    ? 'top'
    : 'middle'
}

/** Checked box dimensions of a label style, before any text is measured. */
export function labelStyleBox(style: ResolvedLabelStyle) {
  const maxWidth = style.maxWidth ?? Number.POSITIVE_INFINITY
  const maxLines = style.maxLines ?? 64
  const lineHeight = style.lineHeight ?? style.fontSize * 1.2
  const padding = style.backgroundPadding ?? 0
  const insets =
    style.backgroundInsets && normalizeLabelInsets(style.backgroundInsets)
  const left = insets?.left ?? padding,
    right = insets?.right ?? padding,
    top = insets?.top ?? padding,
    bottom = insets?.bottom ?? padding
  if (
    [style.maxWidth ?? 1, lineHeight, style.fontSize].some(
      (size) => !Number.isFinite(size) || size <= 0
    ) ||
    !Number.isFinite(padding) ||
    padding < 0 ||
    (style.backgroundStrokeWidth !== undefined &&
      (!Number.isFinite(style.backgroundStrokeWidth) ||
        style.backgroundStrokeWidth < 0)) ||
    !Number.isSafeInteger(maxLines) ||
    maxLines < 1 ||
    maxLines > 256 ||
    (style.direction !== undefined &&
      style.direction !== 'ltr' &&
      style.direction !== 'rtl')
  )
    throw new RangeError('Invalid label layout dimensions or direction.')
  return { maxWidth, maxLines, lineHeight, left, right, top, bottom }
}

/**
 * Whether a line may end between two letters, given with a line break between
 * them. Chinese and Japanese have no spaces, but a line must not start with
 * their closing marks. Thai, Lao, Khmer and Burmese have none either and break
 * only where a word starts.
 */
export const canBreak = (pair: string, startsWord: boolean) =>
  (startsWord || /[\u3040-\u9fff]|^-\n\p{L}/u.test(pair)) &&
  !/^[\p{Ps}\p{Pi}]|\n[\p{Pe}\p{Pf}\p{Po}]/u.test(pair)

/** Bounded plain-text layout shared by drawing, placement and vector export. */
export function layoutLabelText(
  text: string,
  style: ResolvedLabelStyle,
  measure: (text: string, style?: ResolvedLabelStyle) => LabelTextMetrics
): LabelTextLayout {
  return layoutScaledLabelText(text, style, measure, 1)
}

export function layoutScaledLabelText(
  text: string,
  style: ResolvedLabelStyle,
  measure: (text: string, style?: ResolvedLabelStyle) => LabelTextMetrics,
  metricScale: number
): LabelTextLayout {
  if (style.parts)
    return (style.parts as DrawnLabelParts).layout(style, measure, metricScale)
  const { maxWidth, maxLines, lineHeight, left, right, top, bottom } =
    labelStyleBox(style)
  const metrics = (value: string) => {
    const result = measure(value)
    const width = result.width * metricScale
    if (!Number.isFinite(width) || width < 0)
      throw new RangeError(
        'Label metrics width must be finite and nonnegative.'
      )
    return result
  }
  const widthOf = (value: string) => metrics(value).width * metricScale
  const segments = (value: string, segmenter: Intl.Segmenter) =>
    Array.from(segmenter.segment(value), (part) => part.segment)
  let byLetter: Intl.Segmenter | undefined
  const graphemes = (value: string) =>
    segments(value, (byLetter ??= new Intl.Segmenter()))
  // Do not cut a surrogate pair at the bounded input boundary.
  let input = text.slice(0, 65536)
  if (input.length < text.length && /[\uD800-\uDBFF]$/.test(input))
    input = input.slice(0, -1)
  const paragraphs = input.split(/\r\n|\r|\n/)
  const lines: string[] = []
  let truncated = input.length < text.length
  const fitting = (
    parts: readonly string[],
    suffix = '',
    measuredWidth?: number
  ) => {
    let low = 0
    let high = parts.length
    if ((measuredWidth ?? widthOf(parts.join('') + suffix)) <= maxWidth)
      return high
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (widthOf(parts.slice(0, middle).join('') + suffix) <= maxWidth)
        low = middle
      else high = middle - 1
    }
    return low
  }
  outer: for (const paragraph of paragraphs) {
    if (style.maxWidth === undefined) {
      if (lines.length === maxLines) {
        truncated = true
        break
      }
      lines.push(paragraph)
      continue
    }
    if (lines.length === maxLines) {
      truncated = true
      break
    }
    if (paragraph.length === 0) {
      lines.push('')
      continue
    }
    // Test the raw paragraph before paying for segmentation; preserve the prior
    // measurement sequence when wrapping by reusing this first full-width value.
    const paragraphWidth = widthOf(paragraph)
    if (paragraphWidth <= maxWidth) {
      lines.push(paragraph.trimEnd())
      continue
    }
    const parts = graphemes(paragraph)
    let start = 0
    // From Thai to Khmer and from Japanese to Korean: texts with few spaces.
    const wordStarts =
      /[\u0e00-\u1aff\u3040-\ud7ff]/.test(paragraph) &&
      new Set(
        segments(
          paragraph,
          new Intl.Segmenter(undefined, { granularity: 'word' })
        ).map((word) => (start += graphemes(word).length))
      )
    let offset = 0
    while (offset < parts.length) {
      if (lines.length === maxLines) {
        truncated = true
        break outer
      }
      const remaining = parts.slice(offset)
      let count = fitting(
        remaining,
        '',
        offset === 0 ? paragraphWidth : undefined
      )
      if (count === 0) {
        lines.push('')
        truncated = true
        break outer
      }
      if (count < remaining.length) {
        let end = count
        while (
          end > 1 &&
          !/\s/u.test(remaining[end - 1]) &&
          !canBreak(
            remaining[end - 1] + '\n' + remaining[end],
            wordStarts && wordStarts.has(offset + end)
          )
        )
          end--
        if (end > 1) count = end
        // A line does not start with the space between two words.
        if (wordStarts && /\s/u.test(remaining[count])) count++
      }
      lines.push(remaining.slice(0, count).join('').trimEnd())
      offset += count
    }
  }
  if (truncated && lines.length > 0) {
    const suffixParts = graphemes((style.ellipsis ?? '…').slice(0, 1024))
    const suffix = suffixParts.slice(0, fitting(suffixParts)).join('')
    const last = graphemes(lines[lines.length - 1])
    lines[lines.length - 1] =
      last.slice(0, fitting(last, suffix)).join('').trimEnd() + suffix
  }
  const extent = (value = 0) => {
    const scaled = value * metricScale
    if (!Number.isFinite(scaled))
      throw new RangeError('Label glyph extents must be finite.')
    return Math.abs(scaled)
  }
  let halfWidth = 0
  let fontAscent = style.fontSize * 0.8
  let fontDescent = style.fontSize * 0.2
  const measured = lines.map((line) => {
    const value = metrics(line)
    halfWidth = Math.max(
      halfWidth,
      (value.width * metricScale) / 2,
      extent(value.actualBoundingBoxLeft),
      extent(value.actualBoundingBoxRight)
    )
    fontAscent = Math.max(fontAscent, extent(value.fontBoundingBoxAscent))
    fontDescent = Math.max(fontDescent, extent(value.fontBoundingBoxDescent))
    return value
  })
  const firstCenter = (-Math.max(0, lines.length - 1) * lineHeight) / 2
  const baseline = firstCenter + (fontAscent - fontDescent) / 2
  let halfHeight = -firstCenter + (fontAscent + fontDescent) / 2
  measured.forEach((value, index) => {
    const y = baseline + index * lineHeight
    halfHeight = Math.max(
      halfHeight,
      extent(value.actualBoundingBoxAscent) - y,
      extent(value.actualBoundingBoxDescent) + y
    )
  })
  const width = halfWidth * 2 + (left + right) + 3
  const height = halfHeight * 2 + (top + bottom) + 3
  if (!Number.isFinite(width + height))
    throw new RangeError('Label layout dimensions overflowed.')
  return Object.freeze({
    fullText: text,
    lines: Object.freeze(
      lines.map((line, index) =>
        Object.freeze({
          text: line,
          width: measured[index].width * metricScale,
          x: (left - right) / 2,
          baseline: baseline + index * lineHeight + (top - bottom) / 2
        })
      )
    ),
    width,
    height,
    nodeAnchorOffset: -firstCenter + (fontAscent + fontDescent) / 2,
    direction: textDirection(text, style.direction),
    truncated
  })
}
