import type { GraphSvgExport, GraphSvgExportOptions } from './svg-export.js'
import { BrowserTools } from './pdf/browser.js'
import { Bounds } from './pdf/geometry.js'
import { SvgPainter, type GraphPdfTextPicture } from './pdf/painter.js'
import { PdfFile, pdfNumber, pdfTextString } from './pdf/pdf-file.js'
import { parseSvg } from './pdf/svg-tree.js'
import { TextFonts, type GraphPdfFont } from './pdf/text.js'

export type { GraphPdfFont, GraphPdfTextPicture }

/**
 * A renderer, or the graph handle of React, Vue, Svelte or Angular. Both have
 * `exportSvg()`.
 */
export interface GraphPdfSource {
  exportSvg?(options?: GraphSvgExportOptions): GraphSvgExport | null
}

/** The options of the SVG export, with fonts for the text. */
export interface GraphPdfExportOptions extends GraphSvgExportOptions {
  /**
   * Font files to embed. Text uses the first one that has all its characters,
   * those with the font family of the text first. Without a match,
   * Western European text uses Helvetica, Times or Courier, which every PDF viewer has.
   */
  readonly fonts?: readonly GraphPdfFont[]
  /**
   * What happens to text that no font can write. `image` draws it as the
   * browser shows it, with hidden text on top for search and copy. `error`
   * rejects and names the missing characters. Default `image`.
   */
  readonly textFallback?: 'image' | 'error'
  /** Shown by PDF viewers in place of the file name. */
  readonly title?: string
}

type SvgOnly =
  | 'type'
  | 'svg'
  | 'dataUrl'
  | 'width'
  | 'height'
  | 'viewBox'
  | 'containsRasterImages'
  | 'fontFamilies'
const SVG_ONLY: ReadonlySet<string> = new Set<SvgOnly>([
  'type',
  'svg',
  'dataUrl',
  'width',
  'height',
  'viewBox',
  'containsRasterImages',
  'fontFamilies'
])

export interface GraphPdfExport extends Omit<GraphSvgExport, SvgOnly> {
  readonly type: 'application/pdf'
  readonly blob: Blob
  /** Page width in points. One CSS pixel is 0.75 points. */
  readonly width: number
  /** Page height in points. */
  readonly height: number
  /** Families of the font files that are part of the document. */
  readonly embeddedFonts: readonly string[]
  /** Lines of text that no font could write and that are pictures instead. */
  readonly textPictures: readonly GraphPdfTextPicture[]
}

/** Longest side of a page that every PDF viewer opens. */
const MAX_PAGE = 14_400

/**
 * Exports the current drawing as a PDF with one page of the size of the
 * drawing. Shapes, lines and text stay sharp at any size. Runs in the browser.
 * Custom visuals without an `svg` hook become pictures by default.
 */
export async function exportGraphPdf(
  source: GraphPdfSource,
  options: GraphPdfExportOptions = {}
): Promise<GraphPdfExport> {
  const { fonts = [], textFallback = 'image', title, ...svgOptions } = options
  if (textFallback !== 'image' && textFallback !== 'error')
    throw new TypeError("PDF textFallback must be 'image' or 'error'.")
  if (!source.exportSvg)
    throw new Error('Graph PDF export is not supported by this renderer.')
  // Taken before the first wait, so later changes do not get into the file.
  const drawing = source.exportSvg({
    unsupportedVisuals: 'raster',
    ...svgOptions
  })
  if (!drawing) throw new Error('The graph is not ready for a PDF export yet.')

  const scale = Math.min(
    0.75,
    MAX_PAGE / Math.max(drawing.width, drawing.height)
  )
  const width = drawing.width * scale,
    height = drawing.height * scale
  const page = new Bounds()
  page.addPoint(0, 0)
  page.addPoint(width, height)

  const file = new PdfFile()
  const root = file.reserve(),
    pages = file.reserve(),
    leaf = file.reserve(),
    resources = file.reserve()
  const text = await TextFonts.create(file, fonts)
  const browser = new BrowserTools()
  const painter = new SvgPainter(
    file,
    text,
    browser,
    resources,
    [scale, 0, 0, -scale, 0, height],
    page,
    textFallback
  )
  let content: number
  try {
    content = await file.stream('', await painter.paint(parseSvg(drawing.svg)))
  } finally {
    browser.dispose()
  }
  file.set(
    resources,
    `<<${painter.resourceEntries()}/Font<<${await text.write()}>>>>`
  )
  file.set(
    leaf,
    `<</Type/Page/Parent ${pages} 0 R/MediaBox[0 0 ${pdfNumber(width)} ${pdfNumber(height)}]` +
      '/Group<</S/Transparency/CS/DeviceRGB>>' +
      `/Resources ${resources} 0 R/Contents ${content} 0 R>>`
  )
  file.set(pages, `<</Type/Pages/Kids[${leaf} 0 R]/Count 1>>`)
  file.set(
    root,
    `<</Type/Catalog/Pages ${pages} 0 R` +
      `${title ? '/ViewerPreferences<</DisplayDocTitle true>>' : ''}>>`
  )
  const info = file.add(
    `<</Producer(GraphSpotlight)${title ? `/Title${pdfTextString(title)}` : ''}>>`
  )

  const report = Object.fromEntries(
    Object.entries(drawing).filter(([name]) => !SVG_ONLY.has(name))
  ) as Omit<GraphSvgExport, SvgOnly>
  return Object.freeze({
    ...report,
    type: 'application/pdf',
    blob: file.toBlob(root, info),
    width,
    height,
    embeddedFonts: Object.freeze([...text.embedded]),
    textPictures: Object.freeze([...painter.textPictures])
  })
}
