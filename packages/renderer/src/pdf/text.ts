import { FontFile } from './font-file.js'
import type { GraphPdfTextPicture } from './painter.js'
import { hex4, pdfNumber, utf16Hex, type PdfFile } from './pdf-file.js'
import {
  standardFontName,
  standardFontWidth,
  winAnsiCode,
  type StandardFontName
} from './standard-fonts.js'

export interface GraphPdfFont {
  /** Contents of a TTF, OTF or WOFF file. */
  readonly data: ArrayBuffer | Uint8Array
  /** CSS name that the graph uses for this font. Omitted: the name in the file. */
  readonly family?: string
  /** Omitted: the weight in the file. */
  readonly weight?: number
}

export interface TextStyle {
  readonly families: readonly string[]
  readonly weight: number
}

/** A font as the page content uses it. */
export interface TextFont {
  readonly resource: string
  /** The operand of `Tj` with the width in thousandths of the font size. */
  encode(text: string): { readonly operand: string; readonly width: number }
}

/** Thin and non-breaking spaces and hyphens look like the common ones. */
const COMMON: Readonly<Record<string, string>> = {
  '\u2009': '\u00a0',
  '\u202f': '\u00a0',
  '\u2010': '-',
  '\u2011': '-'
}

/**
 * Scripts where one character is one glyph, placed from left to right. Others,
 * such as Arabic or Hindi, need a shaping engine, which only the browser has.
 */
const SIMPLE =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Common}]*$/u
const MARK_OR_DIRECTION =
  /\p{M}|[\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u
/** Color emoji are pictures in every font, and can be several characters. */
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f/u
const EMOJI_PARTS = /\p{Extended_Pictographic}/gu

export type TextProblem = GraphPdfTextPicture['reason']

export function splitFamilies(value: string): string[] {
  return value
    .split(',')
    .map((family) => family.trim().replace(/^(["'])(.*)\1$/, '$2'))
    .filter(Boolean)
}

class StandardFont implements TextFont {
  constructor(
    readonly resource: string,
    private readonly name: StandardFontName
  ) {}

  encode(text: string) {
    let hex = '',
      width = 0
    for (const character of text) {
      const code = winAnsiCode(character)!
      hex += code.toString(16).padStart(2, '0')
      width += standardFontWidth(this.name, code)
    }
    return { operand: `<${hex}>`, width }
  }
}

class EmbeddedFont implements TextFont {
  readonly glyphs = new Map<number, string>()

  constructor(
    readonly resource: string,
    readonly id: number,
    readonly file: FontFile,
    readonly family: string,
    readonly weight: number
  ) {}

  encode(text: string) {
    let hex = '',
      width = 0
    for (const character of text) {
      const glyph = this.file.glyphOf(character.codePointAt(0)!)
      if (!this.glyphs.has(glyph)) this.glyphs.set(glyph, character)
      hex += hex4(this.characterId(glyph))
      width += this.file.widthOf(glyph)
    }
    return { operand: `<${hex}>`, width }
  }

  characterId(glyph: number): number {
    return this.file.characterIds?.[glyph] ?? glyph
  }
}

const HIDDEN_WIDTH = 600

/** Text that people can find and copy, over a picture of the same text. */
class HiddenFont implements TextFont {
  readonly codes = new Map<string, number>()

  constructor(
    readonly resource: string,
    readonly id: number
  ) {}

  get full(): boolean {
    return this.codes.size > 200
  }

  encode(text: string) {
    let hex = '',
      count = 0
    for (const character of text) {
      let code = this.codes.get(character)
      if (code === undefined) {
        code = this.codes.size + 1
        this.codes.set(character, code)
      }
      hex += code.toString(16).padStart(2, '0')
      count++
    }
    return { operand: `<${hex}>`, width: count * HIDDEN_WIDTH }
  }
}

const mappingStream = (
  codeBytes: 1 | 2,
  entries: (readonly [string, string])[]
) => {
  const blocks: string[] = []
  // A block may have at most 100 entries.
  for (let at = 0; at < entries.length; at += 100) {
    const block = entries.slice(at, at + 100)
    blocks.push(
      `${block.length} beginbfchar\n` +
        block
          .map(([code, text]) => `<${code}> <${utf16Hex(text)}>\n`)
          .join('') +
        'endbfchar\n'
    )
  }
  const last = 'FF'.repeat(codeBytes)
  return (
    '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo <</Registry (Adobe)/Ordering (UCS)/Supplement 0>> def\n' +
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
    `1 begincodespacerange\n<${'00'.repeat(codeBytes)}> <${last}>\nendcodespacerange\n` +
    blocks.join('') +
    'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'
  )
}

/** Picks fonts for text and writes the ones that were used. */
export class TextFonts {
  private readonly supplied: EmbeddedFont[] = []
  private readonly standard = new Map<StandardFontName, StandardFont>()
  private readonly resources: string[] = []
  private readonly hidden: HiddenFont[] = []

  private constructor(private readonly file: PdfFile) {}

  static async create(
    file: PdfFile,
    fonts: readonly GraphPdfFont[]
  ): Promise<TextFonts> {
    const result = new TextFonts(file)
    for (const { data, family, weight } of fonts) {
      const program = await FontFile.read(data)
      result.supplied.push(
        new EmbeddedFont(
          `E${result.supplied.length}`,
          file.reserve(),
          program,
          family ?? program.family,
          weight ?? program.weight
        )
      )
    }
    return result
  }

  /** Text in the form in which fonts are most likely to have its characters. */
  normalize(text: string): string {
    return text
      .normalize('NFC')
      .replace(/[\u2009\u202f\u2010\u2011]/g, (character) => COMMON[character])
  }

  /** The font that can write the whole text, or why there is none. */
  find(
    text: string,
    style: TextStyle
  ): TextFont | { readonly problem: TextProblem; readonly missing: string } {
    if (EMOJI.test(text))
      return {
        problem: 'missing-characters',
        missing: [...new Set(text.match(EMOJI_PARTS))].join('')
      }
    if (!SIMPLE.test(text) || MARK_OR_DIRECTION.test(text))
      return { problem: 'complex-script', missing: '' }
    const names = style.families.map((family) => family.toLowerCase())
    const rank = (font: EmbeddedFont) => {
      const index = names.indexOf(font.family.toLowerCase())
      return index < 0 ? names.length : index
    }
    const candidates = [...this.supplied].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Math.abs(a.weight - style.weight) - Math.abs(b.weight - style.weight)
    )
    const characters = [...new Set(text)]
    for (const font of candidates)
      if (
        characters.every((character) =>
          font.file.glyphOf(character.codePointAt(0)!)
        )
      )
        return font
    const missing = characters.filter(
      (character) => winAnsiCode(character) === undefined
    )
    if (missing.length)
      return {
        problem: 'missing-characters',
        missing: missing
          .filter((character) =>
            this.supplied.every(
              (font) => !font.file.glyphOf(character.codePointAt(0)!)
            )
          )
          .join('')
      }
    const name = standardFontName(style.families, style.weight)
    let font = this.standard.get(name)
    if (!font) {
      font = new StandardFont(`S${this.standard.size}`, name)
      this.standard.set(name, font)
      const id = this.file.add(
        `<</Type/Font/Subtype/Type1/BaseFont/${name}/Encoding/WinAnsiEncoding>>`
      )
      this.resources.push(`/${font.resource} ${id} 0 R`)
    }
    return font
  }

  hiddenFont(): TextFont {
    let font = this.hidden[this.hidden.length - 1]
    if (!font || font.full) {
      font = new HiddenFont(`H${this.hidden.length}`, this.file.reserve())
      this.hidden.push(font)
    }
    return font
  }

  get embedded(): readonly string[] {
    return this.supplied
      .filter((font) => font.glyphs.size > 0)
      .map((font) => font.family)
  }

  /** Writes the used fonts and returns the entries of the font resources. */
  async write(): Promise<string> {
    for (const [index, font] of this.supplied.entries()) {
      if (font.glyphs.size === 0) {
        this.file.set(font.id, 'null')
        continue
      }
      await this.writeEmbedded(font, index)
      this.resources.push(`/${font.resource} ${font.id} 0 R`)
    }
    for (const font of this.hidden) {
      const codes = [...font.codes.values()]
      const glyph = await this.file.stream('', `${HIDDEN_WIDTH} 0 0 0 0 0 d1`)
      const mapping = await this.file.stream(
        '',
        mappingStream(
          1,
          [...font.codes].map(([character, code]) => [
            code.toString(16).padStart(2, '0'),
            character
          ])
        )
      )
      this.file.set(
        font.id,
        '<</Type/Font/Subtype/Type3/FontBBox[0 -250 600 750]' +
          '/FontMatrix[.001 0 0 .001 0 0]' +
          `/CharProcs<</n ${glyph} 0 R>>/Resources<<>>` +
          `/Encoding<</Type/Encoding/Differences[1${'/n'.repeat(codes.length)}]>>` +
          `/FirstChar 1/LastChar ${codes.length}` +
          `/Widths[${codes.map(() => HIDDEN_WIDTH).join(' ')}]` +
          `/ToUnicode ${mapping} 0 R>>`
      )
      this.resources.push(`/${font.resource} ${font.id} 0 R`)
    }
    return this.resources.join('')
  }

  private async writeEmbedded(font: EmbeddedFont, index: number) {
    const { file } = this
    const program = font.file.subset(font.glyphs.keys())
    const trueType = program.entry === 'FontFile2'
    const data = await file.stream(
      trueType ? `/Length1 ${program.bytes.length}` : '/Subtype/CIDFontType0C',
      program.bytes
    )
    // Six letters before the name mark a font with only some of its glyphs.
    const tag = String.fromCharCode(
      65 + (Math.floor(index / 26) % 26),
      65 + (index % 26)
    ).padStart(6, 'G')
    const plain = font.family.replace(/[^A-Za-z0-9-]/g, '') || 'Font'
    const name = `${tag}+${plain}-${font.weight}`
    const { ascent, descent, box } = font.file
    const descriptor = file.add(
      `<</Type/FontDescriptor/FontName/${name}/Flags 4` +
        `/FontBBox[${box.join(' ')}]/ItalicAngle 0/Ascent ${ascent}` +
        `/Descent ${descent}/CapHeight ${ascent}/StemV 80` +
        `/${program.entry} ${data} 0 R>>`
    )
    const glyphs = [...font.glyphs]
      .map(([glyph, text]) => [font.characterId(glyph), glyph, text] as const)
      .sort((a, b) => a[0] - b[0])
    const widths = glyphs
      .map(([id, glyph]) => `${id}[${pdfNumber(font.file.widthOf(glyph), 1)}]`)
      .join('')
    const descendant = file.add(
      `<</Type/Font/Subtype/CIDFontType${trueType ? 2 : 0}/BaseFont/${name}` +
        '/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>' +
        `/FontDescriptor ${descriptor} 0 R/DW 1000/W[${widths}]` +
        `${trueType ? '/CIDToGIDMap/Identity' : ''}>>`
    )
    const mapping = await file.stream(
      '',
      mappingStream(
        2,
        glyphs.map(([id, , text]) => [hex4(id), text])
      )
    )
    file.set(
      font.id,
      `<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H` +
        `/DescendantFonts[${descendant} 0 R]/ToUnicode ${mapping} 0 R>>`
    )
  }
}

const RIGHT_TO_LEFT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u
const LEFT_TO_RIGHT = /[\p{L}\p{N}]/u

/**
 * The order in which characters appear from left to right. PDF viewers expect
 * hidden text in this order and restore the reading order themselves.
 */
export function visualOrder(text: string, direction: 'ltr' | 'rtl'): string {
  if (!RIGHT_TO_LEFT.test(text)) return text
  const runs: { rtl: boolean; text: string }[] = []
  let neutral = ''
  for (const character of text) {
    const rtl = RIGHT_TO_LEFT.test(character)
    const last = runs[runs.length - 1]
    if (!rtl && !LEFT_TO_RIGHT.test(character)) neutral += character
    else if (last?.rtl === rtl) {
      last.text += neutral + character
      neutral = ''
    } else {
      // Space between two directions belongs to the direction of the line.
      if (neutral) runs.push({ rtl: direction === 'rtl', text: neutral })
      neutral = ''
      runs.push({ rtl, text: character })
    }
  }
  if (neutral) runs.push({ rtl: direction === 'rtl', text: neutral })
  if (direction === 'rtl') runs.reverse()
  return runs
    .map((run) => (run.rtl ? [...run.text].reverse().join('') : run.text))
    .join('')
}
