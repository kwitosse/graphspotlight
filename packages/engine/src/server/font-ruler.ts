import {
  FontFile,
  splitFamilies,
  standardFontName,
  standardFontWidth,
  winAnsiCode
} from '@graphspotlight/renderer/pdf/internal'

/** A font file for text in a picture that is made without a browser. */
export interface GraphServerFont {
  /** Contents of a TTF, OTF or WOFF file. */
  readonly data: ArrayBuffer | Uint8Array
  /** The name that `fontFamily` uses for it. Omitted: the name in the file. */
  readonly family?: string
  /** Omitted: the weight in the file. */
  readonly weight?: number
}

/** The font of a text, as `measureText` gets it. */
export interface GraphServerTextStyle {
  /** A CSS list of names, such as `Inter, sans-serif`. */
  readonly fontFamily: string
  readonly fontSize: number
  readonly fontWeight: number
}

/** The width of a text in the unit of `fontSize`. */
export type GraphServerTextMeasure = (
  text: string,
  style: GraphServerTextStyle
) => number

export interface LoadedFont {
  readonly file: FontFile
  readonly data: Uint8Array
  readonly family: string
  readonly weight: number
}

export async function loadFonts(
  fonts: readonly GraphServerFont[]
): Promise<readonly LoadedFont[]> {
  return Promise.all(
    fonts.map(async ({ data, family, weight }) => {
      const file = await FontFile.read(data)
      return {
        file,
        data: data instanceof Uint8Array ? data : new Uint8Array(data),
        family: family ?? file.family,
        weight: weight ?? file.weight
      }
    })
  )
}

const FONT = /^(?:normal |italic |oblique )*(\S+) ([\d.e+-]+)px (.+)$/s
const DEFAULT_STYLE: GraphServerTextStyle = {
  fontFamily: 'sans-serif',
  fontSize: 10,
  fontWeight: 400
}

export function parseFont(font: string): GraphServerTextStyle {
  const [, weight, size, family] = FONT.exec(font) ?? []
  if (family === undefined) {
    const short = /^([\d.e+-]+)px (.+)$/s.exec(font)
    return short
      ? {
          fontFamily: short[2]!,
          fontSize: Number(short[1]),
          fontWeight: 400
        }
      : DEFAULT_STYLE
  }
  return {
    fontFamily: family,
    fontSize: Number(size),
    fontWeight:
      weight === 'bold'
        ? 700
        : weight === 'normal'
          ? 400
          : Number(weight) || 400
  }
}

/** Marks and controls take no room of their own, and no font has to show them. */
const WITHOUT_WIDTH = /[\p{M}\p{C}]/u
const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\u3000-\u303f\uff00-\uff60]/u

/** Measures text with font files instead of a browser. */
export class FontRuler {
  /** Characters that no font file has. */
  readonly missing = new Set<string>()
  private readonly orders = new Map<string, readonly LoadedFont[]>()

  constructor(
    private readonly fonts: readonly LoadedFont[],
    private readonly own?: GraphServerTextMeasure
  ) {}

  /** The files for this style, the closest one first. */
  private order(style: GraphServerTextStyle): readonly LoadedFont[] {
    const key = `${style.fontWeight} ${style.fontFamily}`
    let order = this.orders.get(key)
    if (!order) {
      const names = splitFamilies(style.fontFamily).map((name) =>
        name.toLowerCase()
      )
      const rank = ({ family }: LoadedFont) => {
        const index = names.indexOf(family.toLowerCase())
        return index < 0 ? names.length : index
      }
      const distance = ({ weight }: LoadedFont) =>
        Math.abs(weight - style.fontWeight)
      order = [...this.fonts].sort(
        (a, b) => rank(a) - rank(b) || distance(a) - distance(b)
      )
      this.orders.set(key, order)
    }
    return order
  }

  /** Remembers what no font file can write. */
  check(text: string, baseline: string): void {
    // The renderer measures this letter to find a line, and does not draw it.
    if (text === 'x' && baseline !== 'alphabetic') return
    if (this.fonts.length === 0) return
    for (const character of text) {
      if (/\s/u.test(character) || WITHOUT_WIDTH.test(character)) continue
      const code = character.codePointAt(0)!
      if (!this.fonts.some(({ file }) => file.glyphOf(code)))
        this.missing.add(character)
    }
  }

  measure(text: string, font: string): number {
    const style = parseFont(font)
    if (this.own) {
      const width = this.own(text, style)
      if (!Number.isFinite(width) || width < 0)
        throw new RangeError('measureText must return a width of 0 or more.')
      return width
    }
    const order = this.order(style)
    const standard = standardFontName(
      splitFamilies(style.fontFamily),
      style.fontWeight
    )
    let width = 0
    for (const character of text) {
      const code = character.codePointAt(0)!
      const found = order.find(({ file }) => file.glyphOf(code))
      if (found) {
        width += found.file.widthOf(found.file.glyphOf(code))
        continue
      }
      const common = winAnsiCode(character)
      if (common !== undefined) width += standardFontWidth(standard, common)
      else if (WIDE.test(character)) width += 1000
      else if (!WITHOUT_WIDTH.test(character)) width += 600
    }
    return (width * style.fontSize) / 1000
  }

  /** What the renderer reads from `measureText` of a canvas. */
  metrics(text: string, font: string, baseline: string): TextMetrics {
    this.check(text, baseline)
    const style = parseFont(font)
    const { file } = this.order(style)[0] ?? {}
    const { fontSize } = style
    const middle = ((file?.middle ?? 300) * fontSize) / 1000
    return {
      width: this.measure(text, font),
      ...(file && {
        // Browsers round both to whole pixels.
        fontBoundingBoxAscent: Math.round((file.ascent * fontSize) / 1000),
        fontBoundingBoxDescent: Math.round((-file.descent * fontSize) / 1000)
      }),
      alphabeticBaseline:
        baseline === 'middle'
          ? -middle
          : baseline === 'top'
            ? -middle - fontSize / 2
            : 0
    } as TextMetrics
  }
}
