import type { RenderLabel } from './contract.js'
import type { LabelTextMetrics } from './label-layout.js'
import { authoredLabelFontSize } from './label-rendering.js'

const MAX_ENTRIES = 2048
const MAX_KEY_UNITS = 262144
const MAX_SINGLE_KEY_UNITS = 4096
const METRIC_FIELDS = [
  'actualBoundingBoxAscent',
  'actualBoundingBoxDescent',
  'actualBoundingBoxLeft',
  'actualBoundingBoxRight',
  'fontBoundingBoxAscent',
  'fontBoundingBoxDescent'
] as const
interface TextState {
  font: string
  direction: string
  align: string
  baseline: string
  kerning: string | undefined
  stretch: string | undefined
  variant: string | undefined
  letter: string | undefined
  word: string | undefined
  rendering: string | undefined
  language: string | undefined
}

function inheritedLanguage(canvas: HTMLCanvasElement): string {
  let element: Element | null = canvas
  while (element) {
    const nearest = element.closest?.('[lang]')
    if (nearest) return nearest.getAttribute('lang') ?? ''
    // Language inheritance crosses ShadowRoot boundaries; closest() alone does not.
    const root = element.getRootNode?.() as
      (Node & { host?: Element }) | undefined
    element = root?.host ?? null
  }
  return ''
}

/** Internal context-owned scalar LRU; limits are UTF-16 key units, not heap bytes. */
export class CanvasLabelMetricsCache {
  private readonly entries = new Map<string, LabelTextMetrics>()
  private units = 0
  private generation = 0

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly canvas: HTMLCanvasElement
  ) {}

  clear(): void {
    this.generation++
    this.entries.clear()
    this.units = 0
  }

  /** Resolve inherited language once, and serialize state only when it changes. */
  createPass(): (text: string, label: RenderLabel) => LabelTextMetrics {
    const context = this.context
    const canvasLanguage = inheritedLanguage(this.canvas)
    const documentLanguage =
      this.canvas.ownerDocument?.documentElement?.lang ?? ''
    let prefix = ''
    let previous: TextState | undefined
    const read = (text: string, label: RenderLabel, fontSize: number) => {
      context.font = `${label.style.fontWeight} ${fontSize}px ${label.style.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.direction = label.style.direction ?? 'ltr'
      // Oversize strings are measured exactly, without constructing an oversized key.
      if (text.length > MAX_SINGLE_KEY_UNITS) return this.readMetrics(text)
      const font = context.font,
        direction = context.direction,
        align = context.textAlign,
        baseline = context.textBaseline,
        kerning = context.fontKerning,
        stretch = context.fontStretch,
        variant = context.fontVariantCaps,
        letter = context.letterSpacing,
        word = context.wordSpacing,
        rendering = context.textRendering,
        language = (context as CanvasRenderingContext2D & { lang?: string })
          .lang
      if (
        !previous ||
        font !== previous.font ||
        direction !== previous.direction ||
        align !== previous.align ||
        baseline !== previous.baseline ||
        kerning !== previous.kerning ||
        stretch !== previous.stretch ||
        variant !== previous.variant ||
        letter !== previous.letter ||
        word !== previous.word ||
        rendering !== previous.rendering ||
        language !== previous.language
      ) {
        previous = {
          font,
          direction,
          align,
          baseline,
          kerning,
          stretch,
          variant,
          letter,
          word,
          rendering,
          language
        }
        prefix =
          JSON.stringify([
            font,
            direction,
            align,
            baseline,
            kerning,
            stretch,
            variant,
            letter,
            word,
            rendering,
            language,
            canvasLanguage,
            documentLanguage
          ]) + '\0'
      }
      if (prefix.length + text.length > MAX_SINGLE_KEY_UNITS)
        return this.readMetrics(text)
      const key = prefix + text
      const cached = this.entries.get(key)
      if (cached) {
        this.entries.delete(key)
        this.entries.set(key, cached)
        return cached
      }
      const generation = this.generation
      const result = this.readMetrics(text)
      // A reentrant public invalidation cannot repopulate the old font generation.
      if (generation !== this.generation) return result
      while (
        this.entries.size >= MAX_ENTRIES ||
        this.units + key.length > MAX_KEY_UNITS
      ) {
        const oldest = this.entries.keys().next().value
        if (oldest === undefined) break
        this.entries.delete(oldest)
        this.units -= oldest.length
      }
      this.entries.set(key, result)
      this.units += key.length
      return result
    }
    return (text, label) => {
      const fontSize = authoredLabelFontSize(label)
      const metrics = read(text, label, fontSize)
      if (label.style.fontSize === fontSize) return metrics
      const scale = label.style.fontSize / fontSize
      const extent = (value: number | undefined) =>
        value === undefined ? undefined : value * scale
      return {
        width: metrics.width * scale,
        actualBoundingBoxAscent: extent(metrics.actualBoundingBoxAscent),
        actualBoundingBoxDescent: extent(metrics.actualBoundingBoxDescent),
        actualBoundingBoxLeft: extent(metrics.actualBoundingBoxLeft),
        actualBoundingBoxRight: extent(metrics.actualBoundingBoxRight),
        fontBoundingBoxAscent: extent(metrics.fontBoundingBoxAscent),
        fontBoundingBoxDescent: extent(metrics.fontBoundingBoxDescent)
      }
    }
  }

  private readMetrics(text: string): LabelTextMetrics {
    const metrics = this.context.measureText(text)
    const result: {
      -readonly [K in keyof LabelTextMetrics]: LabelTextMetrics[K]
    } = { width: metrics.width }
    for (const field of METRIC_FIELDS) {
      const value = metrics[field]
      if (value !== undefined) result[field] = value
    }
    return Object.freeze(result)
  }
}
