import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  exportGraphPdf,
  type GraphPdfExportOptions,
  type GraphPdfSource
} from '@graphspotlight/renderer/pdf'
import { cidKeyed, openType, trueType, woff } from './fixtures/pdf-fonts.js'

const drawing = (body: string): GraphPdfSource => ({
  exportSvg: () => ({
    type: 'image/svg+xml',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">${body}</svg>`,
    dataUrl: '',
    width: 200,
    height: 100,
    viewBox: [0, 0, 200, 100],
    scope: 'graph',
    empty: false,
    omittedLayerIds: [],
    includedLayerIds: [],
    unboundedLayerIds: [],
    omittedVisuals: [],
    rasterVisualIds: [],
    containsRasterImages: false,
    fontFamilies: []
  })
})
const text = (value: string, attributes = '') =>
  `<text x="100" y="50" font-size="10" fill="#000" ${attributes}>${value}</text>`

async function read(body: string, options: GraphPdfExportOptions = {}) {
  const pdf = await exportGraphPdf(drawing(body), options)
  const file = Buffer.from(await pdf.blob.arrayBuffer())
  const latin = file.toString('latin1')
  const streams: { dictionary: string; data: Buffer }[] = []
  for (const match of latin.matchAll(/<<([^\n]*)\/Length (\d+)>>\nstream\n/g)) {
    const start = match.index + match[0].length
    const bytes = file.subarray(start, start + Number(match[2]))
    streams.push({
      dictionary: match[1],
      data: match[1].includes('/FlateDecode') ? inflateSync(bytes) : bytes
    })
  }
  return {
    pdf,
    latin,
    streams,
    content: streams.map(({ data }) => data.toString('latin1')).join('\n')
  }
}

describe('PDF fonts', () => {
  it.each([
    // The composite Á keeps its parts A (1) and acute (2). B (4) is unused.
    ['TrueType', trueType, '<00030005>'],
    ['WOFF', woff, '<00030005>'],
    ['OpenType', openType, '<00030005>'],
    // This font has its own numbers for characters: 101 and 900.
    ['CID-keyed OpenType', cidKeyed, '<00650384>']
  ])('embeds the used glyphs of a %s font', async (_, data, operand) => {
    const { pdf, latin, content, streams } = await read(text('Áカ'), {
      fonts: [{ data }],
      textFallback: 'error'
    })
    expect(pdf.embeddedFonts).toEqual(['Test Boxes'])
    expect(latin).toMatch(/\/FontName\/[A-Z]{6}\+TestBoxes-400/)
    expect(content).toContain(`${operand} Tj`)
    const [first, second] = [operand.slice(1, 5), operand.slice(5, 9)]
    // What a viewer needs for search and copy.
    expect(content).toContain(`<${first}> <00C1>`)
    expect(content).toContain(`<${second}> <30AB>`)
    expect(latin).toContain(
      `/W[${parseInt(first, 16)}[600]${parseInt(second, 16)}[1000]]`
    )
    expect(latin).not.toContain('/Helvetica')
    expect(streams.some(({ dictionary }) => dictionary.includes('Image'))).toBe(
      false
    )
  })

  it('drops the outlines of unused TrueType glyphs and keeps parts of used ones', async () => {
    const { streams } = await read(text('Á'), { fonts: [{ data: trueType }] })
    const { data } = streams.find(({ dictionary }) =>
      dictionary.includes('/Length1')
    )!
    const tables = new Map<string, number>()
    for (let index = 0; index < data.readUInt16BE(4); index++)
      tables.set(
        data.toString('latin1', 12 + index * 16, 16 + index * 16),
        data.readUInt32BE(20 + index * 16)
      )
    const loca = tables.get('loca')!
    const sizes = Array.from(
      { length: 6 },
      (_, glyph) =>
        data.readUInt32BE(loca + glyph * 4 + 4) -
        data.readUInt32BE(loca + glyph * 4)
    )
    expect(sizes.map((size) => size > 0)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false
    ])
  })

  it('takes a font for its family first and only where it has the characters', async () => {
    const fonts = [
      { data: trueType, family: 'Other' },
      { data: openType, family: 'Brand' }
    ]
    const both = await read(
      text('A', 'font-family="Brand, sans-serif"') +
        text('AZ', 'font-family="Georgia, serif" font-weight="700"'),
      { fonts }
    )
    expect(both.pdf.embeddedFonts).toEqual(['Brand'])
    expect(both.latin).toContain('/BaseFont/Times-Bold')
    expect(both.latin).toContain('+Brand-400')
    expect(both.latin).not.toContain('+Other-400')
  })
})

describe('PDF drawing', () => {
  it('places text by its anchor and direction', async () => {
    // "AB" in Courier is 2 x 6 wide at size 10.
    const at = async (attributes: string) =>
      /1 0 0 -1 (\S+) 50 Tm/.exec(
        (await read(text('AB', `font-family="monospace" ${attributes}`)))
          .content
      )![1]
    expect(await at('')).toBe('100')
    expect(await at('text-anchor="middle"')).toBe('94')
    expect(await at('text-anchor="end"')).toBe('88')
    expect(await at('direction="rtl"')).toBe('88')
    expect(await at('text-anchor="end" direction="rtl"')).toBe('100')
  })

  it('converts curves, arcs, dashes and nested coordinates', async () => {
    const { content } = await read(
      '<g transform="matrix(2 0 0 2 10 20)">' +
        '<path d="M0 0 Q3 3 6 0 A5 5 0 0 1 16 0 Z" fill="none" stroke="#f00" stroke-width="2" stroke-dasharray="4 2" stroke-dashoffset="-1"></path>' +
        '</g>' +
        '<rect x="1" y="2" width="3" height="4" fill="#00ff0080"></rect>'
    )
    expect(content).toContain('2 0 0 2 10 20 cm')
    expect(content).toContain('2 2 4 2 6 0 c')
    // Half a circle of radius 5 over the top, as two quarters.
    expect(content).toMatch(/6 -2\.761\d* 8\.238\d* -5 11 -5 c/)
    expect(content).toContain('[4 2] 5 d')
    expect(content).toContain('1 0 0 RG 2 w')
    expect(content).toMatch(/\/A0 gs 0 1 0 rg \n1 2 m/)
  })

  it('scales a drawing that is larger than a PDF page can be', async () => {
    const source = drawing('')
    const pdf = await exportGraphPdf({
      exportSvg: () => ({ ...source.exportSvg!()!, width: 28_800, height: 200 })
    })
    expect(pdf.width).toBe(14_400)
    expect(pdf.height).toBe(100)
  })
})
