import type {
  LabelHit,
  LabelPart,
  LabelParts,
  ResolvedLabelStyle
} from './contract.js'
import {
  canBreak,
  labelStyleBox,
  textDirection,
  type DrawnLabelParts,
  type LabelTextLayout,
  type LabelTextLine,
  type LabelTextMetrics
} from './label-layout.js'
import { escapeSvg, svgNumber, svgPaint } from './svg-primitives.js'
import type { ScreenPoint } from './viewport.js'

type Measure = (text: string, style?: ResolvedLabelStyle) => LabelTextMetrics
/** One letter, and the number of its part. */
interface Letter {
  readonly text: string
  readonly part: number
}

const MAX_PARTS = 32
const MAX_LETTERS = 10_000
const KEYS = ['text', 'fontWeight', 'color', 'size']

/**
 * A label text with several styles. Put the result into the `parts` of a label
 * style. A part keeps the weight, color and size of the label unless it has its
 * own. `\n` starts a new line.
 *
 * The text is drawn instead of the label of the node or edge. That label is still
 * needed: search, lists and screen readers use it, and without one nothing is
 * drawn. Parts are plain text, so data cannot bring markup into the page.
 *
 * ```ts
 * const styleRules = {
 *   nodes: [
 *     {
 *       id: 'title',
 *       appearance: ({ label, data }) => ({
 *         label: {
 *           parts: createLabelParts([
 *             { text: label ?? '', fontWeight: '700' },
 *             { text: `\n${data.orders} orders`, color: '#64748b', size: 0.85 }
 *           ])
 *         }
 *       })
 *     }
 *   ]
 * }
 * ```
 */
export function createLabelParts(input: readonly LabelPart[]): LabelParts {
  if (!Array.isArray(input) || input.length > MAX_PARTS)
    throw new TypeError(`A label needs a list of at most ${MAX_PARTS} parts.`)
  const parts = Object.freeze(input.map(readPart))
  return create(
    parts,
    parts.some(({ color }) => color !== undefined)
      ? create(
          Object.freeze(
            parts.map((part) => Object.freeze({ ...part, color: undefined }))
          )
        )
      : undefined
  )
}

function readPart(part: LabelPart, at: number): LabelPart {
  const wrong = (what: string) =>
    new TypeError(`Part ${at + 1} of a label ${what}.`)
  if (
    typeof part !== 'object' ||
    part === null ||
    typeof part.text !== 'string'
  )
    throw wrong('needs a text')
  const unknown = Object.keys(part).find((key) => !KEYS.includes(key))
  if (unknown !== undefined)
    throw wrong(
      `has the unknown key "${unknown}". It can have: ${KEYS.join(', ')}`
    )
  const { text, fontWeight, color, size } = part
  if (size !== undefined && !(size >= 0.25 && size <= 4))
    throw wrong('needs a size between 0.25 and 4')
  for (const [key, value] of Object.entries({ fontWeight, color }))
    if (value !== undefined && typeof value !== 'string')
      throw wrong(`needs a string as ${key}`)
  return Object.freeze({
    text,
    ...(fontWeight === undefined ? {} : { fontWeight }),
    ...(color === undefined ? {} : { color }),
    ...(size === undefined ? {} : { size })
  })
}

function create(
  parts: readonly LabelPart[],
  plain?: DrawnLabelParts
): DrawnLabelParts {
  const text = parts.map((part) => part.text).join('')
  const letters = splitLetters(parts)
  const cut = letters.length > MAX_LETTERS
  if (cut) letters.length = MAX_LETTERS
  const result = {
    text,
    parts,
    largest: Math.max(1, ...parts.map(({ size = 1 }) => size)),
    layout: (
      style: ResolvedLabelStyle,
      measure: Measure,
      scale: number
    ): LabelTextLayout =>
      layoutParts(result, letters, cut, style, measure, scale),
    svg: ({ fontWeight, color, size }: LabelPart, fontSize: number) =>
      (size ? ` font-size="${svgNumber(fontSize * size)}"` : '') +
      (fontWeight
        ? ` font-weight="${escapeSvg(fontWeight.slice(0, 64))}"`
        : '') +
      (color ? ` fill="${svgPaint(color)}"` : '')
  } as DrawnLabelParts
  // Not listed, because label styles are compared as JSON in some places.
  return Object.freeze(
    Object.defineProperty(result, 'plain', { value: plain ?? result })
  )
}

function splitLetters(parts: readonly LabelPart[]): Letter[] {
  const segmenter = new Intl.Segmenter()
  return parts.flatMap(({ text }, part) =>
    Array.from(segmenter.segment(text), ({ segment }) => ({
      text: segment,
      part
    }))
  )
}

const isSpace = (letter: Letter) => /^\s+$/u.test(letter.text)

/** Letters of one part that follow each other. */
interface Piece {
  readonly part: number
  readonly text: string
  readonly metrics: LabelTextMetrics
  readonly width: number
}

function layoutParts(
  { text, parts }: LabelParts,
  letters: readonly Letter[],
  cut: boolean,
  style: ResolvedLabelStyle,
  measure: Measure,
  scale: number
): LabelTextLayout {
  const { maxWidth, maxLines, lineHeight, left, right, top, bottom } =
    labelStyleBox(style)
  const direction = textDirection(text, style.direction)
  const isMixed = parts.some((part) => textDirection(part.text) === 'rtl')
  // The metrics belong to the label before it was scaled for the zoom.
  const fontSize = style.fontSize / scale
  const styles = parts.map(({ fontWeight, size = 1 }) => ({
    ...style,
    fontSize: fontSize * size,
    fontWeight: fontWeight ?? style.fontWeight
  }))
  const number = (value: number) => {
    if (!Number.isFinite(value))
      throw new RangeError('Label metrics must be finite.')
    return value * scale
  }
  const known = new Map<string, LabelTextMetrics>()
  const metricsOf = (value: string, part: number) => {
    const key = part + ' ' + value
    let metrics = known.get(key)
    if (!metrics) known.set(key, (metrics = measure(value, styles[part])))
    return metrics
  }
  const piecesOf = (line: readonly Letter[]): Piece[] => {
    const groups: { part: number; text: string }[] = []
    for (const { text, part } of line) {
      const last = groups.at(-1)
      if (last?.part === part) last.text += text
      else groups.push({ part, text })
    }
    // Spaces between two directions belong to the label, not to their part.
    const pieces = isMixed
      ? groups.flatMap(({ part, text }) =>
          text
            .split(/^(\s+)|(\s+)$/u)
            .flatMap((text) => (text ? [{ part, text }] : []))
        )
      : groups
    return pieces.map(({ part, text }) => {
      const metrics = metricsOf(text, part)
      return { part, text, metrics, width: number(metrics.width) }
    })
  }
  const widthOf = (line: readonly Letter[]) =>
    piecesOf(line).reduce((sum, { width }) => sum + width, 0)
  /** How many of these letters fit into a line together with the last ones. */
  const fitting = (line: readonly Letter[], suffix: readonly Letter[] = []) => {
    if (widthOf([...line, ...suffix]) <= maxWidth) return line.length
    let low = 0
    let high = line.length
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (widthOf([...line.slice(0, middle), ...suffix]) <= maxWidth)
        low = middle
      else high = middle - 1
    }
    return low
  }
  const trimEnd = (line: readonly Letter[]) => {
    let end = line.length
    while (end > 0 && isSpace(line[end - 1])) end--
    return line.slice(0, end)
  }

  const lines: (readonly Letter[])[] = []
  let truncated = cut
  outer: for (const paragraph of paragraphsOf(letters)) {
    let rest = paragraph
    do {
      if (lines.length === maxLines) {
        truncated = true
        break outer
      }
      let count = fitting(rest)
      if (count === 0 && rest.length > 0) {
        lines.push([])
        truncated = true
        break outer
      }
      if (count < rest.length) {
        const starts = wordStarts(rest)
        let end = count
        while (
          end > 1 &&
          !isSpace(rest[end - 1]) &&
          !canBreak(
            rest[end - 1].text + '\n' + rest[end].text,
            starts?.has(end) ?? false
          )
        )
          end--
        if (end > 1) count = end
        // A line does not start with the space between two words.
        else if (isSpace(rest[count])) count++
      }
      lines.push(trimEnd(rest.slice(0, count)))
      rest = rest.slice(count)
    } while (rest.length > 0)
  }
  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1]
    const part = last.at(-1)?.part ?? 0
    const ellipsis = Array.from(style.ellipsis ?? '…', (text) => ({
      text,
      part
    }))
    const suffix = ellipsis.slice(0, fitting(ellipsis))
    lines[lines.length - 1] = [
      ...trimEnd(last.slice(0, fitting(last, suffix))),
      ...suffix
    ]
  }

  const extent = (value = 0) => Math.abs(number(value))
  // Browsers round the height of a font to pixels. Small parts would move by
  // almost one pixel, so their height comes from the size of the label.
  const own = measure(text, { ...style, fontSize })
  const ascent = Math.max(
    style.fontSize * 0.8,
    extent(own.fontBoundingBoxAscent)
  )
  const descent = Math.max(
    style.fontSize * 0.2,
    extent(own.fontBoundingBoxDescent)
  )
  const rows = lines.map((line) => {
    const pieces = piecesOf(line)
    const sizes = pieces.map(({ part }) => parts[part].size ?? 1)
    const largest = sizes.length ? Math.max(...sizes) : 1
    const width = pieces.reduce((sum, piece) => sum + piece.width, 0)
    return {
      pieces: inReadingOrder(pieces, direction),
      width,
      height: lineHeight * largest,
      ascent: ascent * largest,
      descent: descent * largest
    }
  })
  const total = rows.reduce((sum, { height }) => sum + height, 0)
  let halfWidth = 0
  let halfHeight = 0
  let rowTop = -total / 2
  let nodeAnchorOffset = 0
  const result: LabelTextLine[] = []
  for (const [at, row] of rows.entries()) {
    const center = rowTop + row.height / 2
    const half = (row.ascent + row.descent) / 2
    const baseline = center + (row.ascent - row.descent) / 2
    rowTop += row.height
    if (at === 0) nodeAnchorOffset = half - center
    halfHeight = Math.max(halfHeight, half - center, half + center)
    halfWidth = Math.max(halfWidth, row.width / 2)
    let x = -row.width / 2
    for (const { part, text, metrics, width } of row.pieces) {
      const middle = x + width / 2
      x += width
      halfWidth = Math.max(
        halfWidth,
        extent(metrics.actualBoundingBoxLeft) - middle,
        extent(metrics.actualBoundingBoxRight) + middle
      )
      halfHeight = Math.max(
        halfHeight,
        extent(metrics.actualBoundingBoxAscent) - baseline,
        extent(metrics.actualBoundingBoxDescent) + baseline
      )
      result.push(
        Object.freeze({
          text,
          width,
          x: middle + (left - right) / 2,
          baseline: baseline + (top - bottom) / 2,
          part: parts[part]
        })
      )
    }
  }
  return Object.freeze({
    fullText: text,
    lines: Object.freeze(result),
    width: halfWidth * 2 + left + right + 3,
    height: halfHeight * 2 + top + bottom + 3,
    nodeAnchorOffset,
    direction,
    truncated
  })
}

function paragraphsOf(letters: readonly Letter[]): (readonly Letter[])[] {
  const result: Letter[][] = [[]]
  for (const letter of letters)
    if (/^[\r\n]+$/.test(letter.text)) result.push([])
    else result[result.length - 1].push(letter)
  return result
}

/** Where words start in texts with few spaces, from Thai to Japanese. */
function wordStarts(line: readonly Letter[]): Set<number> | undefined {
  const text = line.map((letter) => letter.text).join('')
  if (!/[\u0e00-\u1aff\u3040-\ud7ff]/.test(text)) return undefined
  const words = new Set(
    Array.from(
      new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text),
      ({ index }) => index
    )
  )
  const starts = new Set<number>()
  let at = 0
  for (const [index, letter] of line.entries()) {
    if (words.has(at)) starts.add(index)
    at += letter.text.length
  }
  return starts
}

/**
 * The pieces from left to right. Each one keeps its own order inside, and
 * neighbors that read against the direction of the label swap places.
 */
function inReadingOrder(
  pieces: readonly Piece[],
  direction: 'ltr' | 'rtl'
): Piece[] {
  const result: Piece[] = []
  let against: Piece[] = []
  let neutral: Piece[] = []
  // An invisible mark, so that a renderer needs no direction for each piece.
  const mark = direction === 'ltr' ? '\u2067' : '\u2066'
  const turn = (piece: Piece) => ({
    ...piece,
    text: `${mark}${piece.text}\u2069`
  })
  const close = () => {
    result.push(...against.reverse().map(turn), ...neutral)
    against = []
    neutral = []
  }
  for (const piece of pieces) {
    const letters = /\p{L}/u.test(piece.text)
    if (!letters && against.length === 0) result.push(piece)
    else if (!letters && !/\p{N}/u.test(piece.text)) neutral.push(piece)
    // A number goes along with the text before it.
    else if (letters && textDirection(piece.text) === direction) {
      close()
      result.push(piece)
    } else {
      against.push(...neutral, piece)
      neutral = []
    }
  }
  close()
  return direction === 'rtl' ? result.reverse() : result
}

/**
 * The part of a label under a point, for example for a link in it. Use it with
 * the `label` and the screen point of a click event. Returns undefined beside
 * the text and for a label without parts.
 *
 * ```ts
 * engine.on('node:click', ({ label, screenPoint }) => {
 *   if (label && labelPartAt(label, screenPoint)?.text === 'Open') openPage()
 * })
 * ```
 */
export function labelPartAt(
  label: LabelHit,
  point: ScreenPoint
): LabelPart | undefined {
  // The renderer adds these two when it draws the label.
  const { rotation = 0, textLayout } = label as LabelHit & {
    readonly rotation?: number
    readonly textLayout?: LabelTextLayout
  }
  const dx = point.x - label.screenCenter.x
  const dy = point.y - label.screenCenter.y
  const x = dx * Math.cos(rotation) + dy * Math.sin(rotation)
  const y = dy * Math.cos(rotation) - dx * Math.sin(rotation)
  return textLayout?.lines.find((line) => {
    const size = (line.part?.size ?? 1) * label.style.fontSize
    return (
      Math.abs(x - line.x) <= line.width / 2 &&
      y >= line.baseline - size &&
      y <= line.baseline + size * 0.3
    )
  })?.part
}
