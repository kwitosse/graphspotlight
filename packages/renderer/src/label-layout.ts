import type { RenderLabel, ResolvedLabelStyle } from './contract.js'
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
  readonly emHeightAscent?: number
  readonly emHeightDescent?: number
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
  /** The em box of a single line around its baseline, if the browser tells it. */
  readonly emBox?: { readonly ascent: number; readonly descent: number }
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

/** The same baseline that Canvas uses for that anchor, from the block center. */
export function drawnBaseline(
  label: Parameters<typeof emBoxAnchor>[0] & {
    readonly textLayout: LabelTextLayout
  },
  line: LabelTextLine
): number {
  const { emBox, nodeAnchorOffset } = label.textLayout
  const anchor = emBox ? emBoxAnchor(label) : null
  if (!emBox || anchor === null) return line.baseline
  return anchor === 'top'
    ? emBox.ascent - nodeAnchorOffset
    : (emBox.ascent - emBox.descent) / 2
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
    (style.maxWidth !== undefined && !Number.isFinite(maxWidth)) ||
    maxWidth <= 0 ||
    !Number.isFinite(lineHeight) ||
    lineHeight <= 0 ||
    !Number.isFinite(style.fontSize) ||
    style.fontSize <= 0 ||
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

/** Bounded plain-text layout shared by drawing, placement and vector export. */
export function layoutLabelText(
  text: string,
  style: ResolvedLabelStyle,
  measure: (text: string) => LabelTextMetrics
): LabelTextLayout {
  return layoutScaledLabelText(text, style, measure, 1)
}

export function layoutScaledLabelText(
  text: string,
  style: ResolvedLabelStyle,
  measure: (text: string) => LabelTextMetrics,
  metricScale: number
): LabelTextLayout {
  const { maxWidth, maxLines, lineHeight, left, right, top, bottom } =
    labelStyleBox(style)
  const metrics = (value: string) => {
    const result = measure(value)
    const width = metricScale === 1 ? result.width : result.width * metricScale
    if (!Number.isFinite(width) || width < 0)
      throw new RangeError(
        'Label metrics width must be finite and nonnegative.'
      )
    return result
  }
  let segmenter: Intl.Segmenter | undefined
  const graphemes = (value: string) => {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    return Array.from(segmenter.segment(value), (part) => part.segment)
  }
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
    if (
      (measuredWidth ?? metrics(parts.join('') + suffix).width * metricScale) <=
      maxWidth
    )
      return high
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (
        metrics(parts.slice(0, middle).join('') + suffix).width * metricScale <=
        maxWidth
      )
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
    const paragraphWidth = metrics(paragraph).width * metricScale
    if (paragraphWidth <= maxWidth) {
      lines.push(paragraph.trimEnd())
      continue
    }
    const parts = graphemes(paragraph)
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
        let whitespace = -1
        for (let index = count - 1; index >= 0; index--) {
          if (/\s/u.test(remaining[index])) {
            whitespace = index
            break
          }
        }
        if (whitespace > 0) count = whitespace + 1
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
  let halfWidth = 0
  let fontAscent = style.fontSize * 0.8
  let fontDescent = style.fontSize * 0.2
  const measured = lines.map((line) => {
    const value = metrics(line)
    halfWidth = Math.max(
      halfWidth,
      (value.width * metricScale) / 2,
      finiteExtent(value.actualBoundingBoxLeft, metricScale),
      finiteExtent(value.actualBoundingBoxRight, metricScale)
    )
    fontAscent = Math.max(
      fontAscent,
      finiteExtent(value.fontBoundingBoxAscent, metricScale)
    )
    fontDescent = Math.max(
      fontDescent,
      finiteExtent(value.fontBoundingBoxDescent, metricScale)
    )
    return value
  })
  const { emHeightAscent: emAscent, emHeightDescent: emDescent } =
    measured.length === 1 ? measured[0] : {}
  const firstCenter = (-Math.max(0, lines.length - 1) * lineHeight) / 2
  const baseline = firstCenter + (fontAscent - fontDescent) / 2
  let halfHeight = -firstCenter + (fontAscent + fontDescent) / 2
  measured.forEach((value, index) => {
    const y = baseline + index * lineHeight
    halfHeight = Math.max(
      halfHeight,
      finiteExtent(value.actualBoundingBoxAscent, metricScale) - y,
      finiteExtent(value.actualBoundingBoxDescent, metricScale) + y
    )
  })
  const textHeight = halfHeight * 2
  const width = halfWidth * 2 + (left + right) + 3
  const height = textHeight + (top + bottom) + 3
  if (![width, height].every(Number.isFinite))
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
    direction: style.direction ?? 'ltr',
    truncated,
    ...(emAscent !== undefined &&
      emDescent !== undefined && {
        emBox: Object.freeze({
          ascent: emAscent * metricScale,
          descent: emDescent * metricScale
        })
      })
  })
}

function finiteExtent(value: number | undefined, scale: number): number {
  if (value === undefined) return 0
  const scaled = scale === 1 ? value : value * scale
  if (!Number.isFinite(scaled))
    throw new RangeError('Label glyph extents must be finite.')
  return Math.abs(scaled)
}
