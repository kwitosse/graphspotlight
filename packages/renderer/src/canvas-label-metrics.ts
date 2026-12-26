import type { RenderLabel } from './contract.js'
import {
  textDirection,
  type LabelMeasure,
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'

// Large enough for every label of a 10,000-node graph. A smaller least recently
// used cache would miss on each of them in every frame.
const MAX_ENTRIES = 16384
const MAX_STATES = 256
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
  // Keys start with a short number instead of the full text state.
  private readonly states = new Map<string, string>()
  private layouts = new WeakMap<RenderLabel, LabelTextLayout>()
  private environment = ''
  private units = 0
  private generation = 0

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly canvas: HTMLCanvasElement
  ) {}

  clear(): void {
    this.generation++
    this.layouts = new WeakMap()
    this.states.clear()
    this.entries.clear()
    this.units = 0
  }

  /** Resolve inherited language once, and serialize state only when it changes. */
  createPass(visibleOnly = false): LabelMeasure {
    const context = this.context
    const canvasLanguage = inheritedLanguage(this.canvas)
    const documentLanguage =
      this.canvas.ownerDocument?.documentElement?.lang ?? ''
    const environment = JSON.stringify([
      context.fontKerning,
      context.fontStretch,
      context.fontVariantCaps,
      context.letterSpacing,
      context.wordSpacing,
      context.textRendering,
      (context as CanvasRenderingContext2D & { lang?: string }).lang,
      canvasLanguage,
      documentLanguage
    ])
    if (environment !== this.environment) {
      this.environment = environment
      this.layouts = new WeakMap()
    }
    let prefix: string | null = null
    let previous: TextState | undefined
    const measure = (text: string, label: RenderLabel): LabelTextMetrics => {
      context.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.direction = textDirection(label.text, label.style.direction)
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
        prefix = this.statePrefix(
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
          ])
        )
      }
      if (prefix === null) return this.readMetrics(text)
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
    return Object.assign(measure, { layouts: this.layouts, visibleOnly })
  }

  /** A short key prefix for this text state, or null if it is oversized. */
  private statePrefix(state: string): string | null {
    if (state.length > MAX_SINGLE_KEY_UNITS) return null
    let prefix = this.states.get(state)
    if (prefix === undefined) {
      if (this.states.size >= MAX_STATES) this.clear()
      prefix = `${this.states.size}\0`
      this.states.set(state, prefix)
    }
    return prefix
  }

  /**
   * How far below the drawing point Canvas puts the baseline of a label with
   * this `textBaseline`, in CSS pixels. Undefined if the browser does not tell.
   */
  baselineBelow(
    label: Pick<RenderLabel, 'style'> & { readonly authoredFontSize?: number },
    anchor: 'top' | 'middle'
  ): number | undefined {
    const { context } = this
    const { fontWeight, fontFamily, fontSize } = label.style
    const authored = label.authoredFontSize ?? fontSize
    context.font = `${fontWeight} ${authored}px ${fontFamily}`
    context.textBaseline = anchor
    const { alphabeticBaseline } = context.measureText('x')
    context.textBaseline = 'alphabetic'
    return alphabeticBaseline === undefined
      ? undefined
      : (-alphabeticBaseline * fontSize) / authored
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
