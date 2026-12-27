import { pdfNumber, type PdfFile } from './pdf-file.js'

/** Splits the drawing across printable pages. */
export interface GraphPdfPageOptions {
  /** A paper size, or width and height in points (72 per inch). Default `a4`. */
  readonly format?: GraphPdfPageFormat
  /** `auto` takes the one that needs fewer pages. Default `auto`. */
  readonly orientation?: 'auto' | 'portrait' | 'landscape'
  /** Empty border of every page in points. Default 28, about one centimeter. */
  readonly margin?: number
  /**
   * How much two neighbors both show, in points, so that you can glue them
   * together. Default 14.
   */
  readonly overlap?: number
  /**
   * Makes the drawing smaller until this many pages are enough. 1 fits it onto
   * one page. Without it, the drawing keeps its size, and more than 100 pages
   * are an error.
   */
  readonly maxPages?: number
  /**
   * Prints the place of a page, such as B2 for the second column and row, into
   * the border when there are several. Default true.
   */
  readonly marks?: boolean
}

export type GraphPdfPageFormat =
  | 'a3'
  | 'a4'
  | 'a5'
  | 'letter'
  | 'legal'
  | 'tabloid'
  | { readonly width: number; readonly height: number }

export interface PageGrid {
  readonly width: number
  readonly height: number
  readonly margin: number
  readonly columns: number
  readonly rows: number
  /** Size of the drawing on paper, relative to its own size in points. */
  readonly scale: number
  /** Lower left corner of the drawing on the page in this column and row. */
  offset(column: number, row: number): readonly [number, number]
}

const FORMATS = {
  a3: [841.89, 1190.55],
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
  letter: [612, 792],
  legal: [612, 1008],
  tabloid: [792, 1224]
} as const
const PAGE_LIMIT = 100

function paper(format: GraphPdfPageFormat): readonly [number, number] {
  if (typeof format === 'string') {
    if (!Object.hasOwn(FORMATS, format))
      throw new TypeError(`Unknown PDF page format ${JSON.stringify(format)}.`)
    return FORMATS[format]
  }
  const { width, height } = format
  if (![width, height].every((size) => size >= 36 && size <= 14_400))
    throw new RangeError('A PDF page has sides of 36 to 14,400 points.')
  return [Math.min(width, height), Math.max(width, height)]
}

/** Places a drawing with this size in points on as few pages as possible. */
export function planPages(
  width: number,
  height: number,
  options: GraphPdfPageOptions
): PageGrid {
  const {
    format = 'a4',
    orientation = 'auto',
    margin = 28,
    overlap = 14,
    maxPages
  } = options
  const [short, long] = paper(format)
  if (!['auto', 'portrait', 'landscape'].includes(orientation))
    throw new TypeError(
      "PDF page orientation must be 'auto', 'portrait' or 'landscape'."
    )
  if (!(margin >= 0 && overlap >= 0 && short - 2 * margin - overlap >= 18))
    throw new RangeError(
      'PDF page margin and overlap must leave room for the drawing.'
    )
  if (
    maxPages !== undefined &&
    !(Number.isSafeInteger(maxPages) && maxPages >= 1 && maxPages <= PAGE_LIMIT)
  )
    throw new RangeError(`PDF maxPages must be a whole number up to 100.`)

  const papers = (
    orientation === 'portrait'
      ? [[short, long]]
      : orientation === 'landscape'
        ? [[long, short]]
        : // The first one wins when both need the same number of pages.
          width > height
          ? [
              [long, short],
              [short, long]
            ]
          : [
              [short, long],
              [long, short]
            ]
  ).map(([pageWidth, pageHeight]) => ({
    width: pageWidth!,
    height: pageHeight!
  }))
  // The tolerance keeps rounding from adding an empty page.
  const count = (size: number, page: number) =>
    size <= page - 2 * margin + 0.01
      ? 1
      : Math.ceil((size - overlap - 0.01) / (page - 2 * margin - overlap))
  const best = (scale: number) =>
    papers
      .map((page) => ({
        ...page,
        columns: count(width * scale, page.width),
        rows: count(height * scale, page.height)
      }))
      .reduce((one, two) =>
        two.columns * two.rows < one.columns * one.rows ? two : one
      )

  let scale = 1
  let grid = best(1)
  if (maxPages !== undefined && grid.columns * grid.rows > maxPages) {
    let tooLarge = 1
    let fits = 0
    for (let step = 0; step < 24; step++) {
      const middle = (tooLarge + fits) / 2
      const { columns, rows } = best(middle)
      if (columns * rows > maxPages) tooLarge = middle
      else fits = middle
    }
    scale = fits
    grid = best(scale)
  }
  const { columns, rows } = grid
  if (columns * rows > PAGE_LIMIT)
    throw new RangeError(
      `The drawing needs ${columns * rows} PDF pages, and 100 is the limit. Pass maxPages, a larger format or a smaller scale.`
    )
  const inner = {
    width: grid.width - 2 * margin,
    height: grid.height - 2 * margin
  }
  // What is left over goes to both sides, so that the drawing is centered.
  const left =
    (inner.width + (columns - 1) * (inner.width - overlap) - width * scale) / 2
  const below =
    (inner.height + (rows - 1) * (inner.height - overlap) - height * scale) / 2
  return {
    width: grid.width,
    height: grid.height,
    margin,
    columns,
    rows,
    scale,
    offset: (column, row) => [
      margin + left - column * (inner.width - overlap),
      margin + below - (rows - 1 - row) * (inner.height - overlap)
    ]
  }
}

/** A for the first column, then B, and AA after Z. */
function columnName(index: number): string {
  const rest = Math.floor(index / 26)
  return (
    (rest > 0 ? columnName(rest - 1) : '') +
    String.fromCharCode(65 + (index % 26))
  )
}

/** Writes the pages, row by row. Each one shows its part of the same drawing. */
export async function writePages(
  file: PdfFile,
  parent: number,
  drawing: number,
  grid: PageGrid,
  marks: boolean
): Promise<number[]> {
  const { width, height, margin, columns, rows, scale } = grid
  const size = Math.min(8, margin * 0.5)
  const isMarked = marks && columns * rows > 1 && size >= 4
  const font = isMarked
    ? file.add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>')
    : 0
  const resources = file.add(
    `<</XObject<</Drawing ${drawing} 0 R>>` +
      `${isMarked ? `/Font<</Mark ${font} 0 R>>` : ''}>>`
  )
  const numbers = (...values: number[]) =>
    values.map((value) => pdfNumber(value, 5)).join(' ')
  const pages: number[] = []
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const [x, y] = grid.offset(column, row)
      const operators = [
        'q',
        `${numbers(margin, margin, width - 2 * margin, height - 2 * margin)} re W n`,
        `${numbers(scale, 0, 0, scale, x, y)} cm`,
        '/Drawing Do',
        'Q'
      ]
      if (isMarked)
        operators.push(
          `BT 0.35 g /Mark ${numbers(size)} Tf ` +
            `${numbers(margin, (margin - size) / 2)} Td ` +
            `(${columnName(column)}${row + 1}) Tj ET`
        )
      const content = await file.stream('', operators.join('\n'))
      pages.push(
        file.add(
          `<</Type/Page/Parent ${parent} 0 R/MediaBox[0 0 ${numbers(width, height)}]` +
            '/Group<</S/Transparency/CS/DeviceRGB>>' +
            `/Resources ${resources} 0 R/Contents ${content} 0 R>>`
        )
      )
    }
  return pages
}
