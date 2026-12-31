import type { BrowserTools } from './browser.js'
import type { Pixels } from './browser.js'
import {
  Bounds,
  ellipsePath,
  invert,
  multiply,
  parsePath,
  parseTransform,
  roundedRectangle,
  type Matrix,
  type PathSegment
} from './geometry.js'
import { pdfNumber, type PdfFile } from './pdf-file.js'
import type { SvgElement } from './svg-tree.js'
import {
  splitFamilies,
  visualOrder,
  type TextFonts,
  type TextProblem
} from './text.js'

export interface GraphPdfTextPicture {
  readonly text: string
  /**
   * `missing-characters`: no font has all characters. `complex-script`: the
   * script, such as Arabic or Hindi, joins or reorders its letters.
   */
  readonly reason: 'missing-characters' | 'complex-script'
  /** The characters that no font has. Empty for a complex script. */
  readonly missingCharacters: string
}

/** Presentation attributes that children take over from their parents. */
interface Style {
  readonly fill: string
  readonly stroke: string
  readonly strokeWidth: number
  readonly lineCap: string
  readonly lineJoin: string
  readonly dash: string
  readonly dashOffset: number
  readonly fillRule: string
  readonly paintOrder: string
  readonly fontFamily: string
  readonly fontSize: number
  readonly fontWeight: number
  readonly anchor: string
  readonly direction: 'ltr' | 'rtl'
}

const INITIAL_STYLE: Style = {
  fill: 'black',
  stroke: 'none',
  strokeWidth: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  dash: 'none',
  dashOffset: 0,
  fillRule: 'nonzero',
  paintOrder: 'normal',
  fontFamily: 'sans-serif',
  fontSize: 16,
  fontWeight: 400,
  anchor: 'start',
  direction: 'ltr'
}

function inherit(parent: Style, a: SvgElement['attributes']): Style {
  const number = (name: string, fallback: number) =>
    a[name] === undefined ? fallback : Number(a[name])
  const weight = a['font-weight']
  return {
    fill: a.fill ?? parent.fill,
    stroke: a.stroke ?? parent.stroke,
    strokeWidth: number('stroke-width', parent.strokeWidth),
    lineCap: a['stroke-linecap'] ?? parent.lineCap,
    lineJoin: a['stroke-linejoin'] ?? parent.lineJoin,
    dash: a['stroke-dasharray'] ?? parent.dash,
    dashOffset: number('stroke-dashoffset', parent.dashOffset),
    fillRule: a['fill-rule'] ?? parent.fillRule,
    paintOrder: a['paint-order'] ?? parent.paintOrder,
    fontFamily: a['font-family'] ?? parent.fontFamily,
    fontSize: number('font-size', parent.fontSize),
    fontWeight:
      weight === undefined
        ? parent.fontWeight
        : weight === 'bold'
          ? 700
          : Number(weight) || 400,
    anchor: a['text-anchor'] ?? parent.anchor,
    direction: (a.direction as Style['direction']) ?? parent.direction
  }
}

const LINE_CAPS: Readonly<Record<string, number>> = {
  butt: 0,
  round: 1,
  square: 2
}
const LINE_JOINS: Readonly<Record<string, number>> = {
  miter: 0,
  round: 1,
  bevel: 2
}

interface Color {
  /** Operands of `rg` and `RG`. */
  readonly operands: string
  readonly alpha: number
}

/** Page content, or the content of a group that is faded as a whole. */
interface Content {
  readonly parts: string[]
  /** What was painted, in points on the page. */
  readonly bounds: Bounds
}

const fills = (style: Style) => style.fill !== 'none'
const strokes = (style: Style) =>
  style.stroke !== 'none' && style.strokeWidth > 0

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** How far a stroke reaches out. Mitered corners go up to the limit of 4. */
const strokeReach = (style: Style) =>
  strokes(style)
    ? (style.strokeWidth / 2) * (style.lineJoin === 'miter' ? 4 : 1.5)
    : 0

function segmentBounds(segments: readonly PathSegment[]): Bounds {
  const bounds = new Bounds()
  for (const [, ...values] of segments)
    for (let at = 0; at < values.length; at += 2)
      bounds.addPoint(values[at], values[at + 1])
  return bounds
}

/** A line has no inside, whatever its fill says. */
const shapeStyle = (element: SvgElement, style: Style): Style =>
  element.name === 'line' ? { ...style, fill: 'none' } : style

/** The outline of a basic shape, or null for any other element. */
function shapePath({
  name,
  attributes: a
}: SvgElement): readonly PathSegment[] | null {
  const number = (key: string) => Number(a[key] ?? 0)
  switch (name) {
    case 'rect':
      return roundedRectangle(
        number('x'),
        number('y'),
        number('width'),
        number('height'),
        number('rx')
      )
    case 'circle':
      return ellipsePath(number('cx'), number('cy'), number('r'), number('r'))
    case 'ellipse':
      return ellipsePath(number('cx'), number('cy'), number('rx'), number('ry'))
    case 'line':
      return [
        ['m', number('x1'), number('y1')],
        ['l', number('x2'), number('y2')]
      ]
    case 'polygon':
    case 'polyline': {
      const points: PathSegment[] = a.points
        .split(' ')
        .filter(Boolean)
        .map((point, index) => {
          const [x, y] = point.split(',').map(Number)
          return [index ? 'l' : 'm', x, y]
        })
      if (name === 'polygon' && points.length) points.push(['h'])
      return points
    }
    case 'path':
      return parsePath(a.d)
    default:
      return null
  }
}

export class SvgPainter {
  readonly textPictures: GraphPdfTextPicture[] = []
  private readonly definitions = new Map<string, SvgElement>()
  private readonly colors = new Map<string, Color>()
  private readonly states = new Map<string, string>()
  private readonly images = new Map<string, Promise<string>>()
  private readonly xObjects: string[] = []
  private content: Content = { parts: [], bounds: new Bounds() }
  private matrix: Matrix
  private decimals = 3

  constructor(
    private readonly file: PdfFile,
    private readonly fonts: TextFonts,
    private readonly browser: BrowserTools,
    private readonly resources: number,
    page: Matrix,
    private readonly pageBounds: Bounds,
    private readonly textFallback: 'image' | 'error'
  ) {
    this.matrix = page
    this.write(`${page.map((value) => pdfNumber(value, 5)).join(' ')} cm`)
  }

  /** Paints the document and returns the operators of the page. */
  async paint(svg: SvgElement): Promise<string> {
    this.collectDefinitions(svg)
    for (const child of svg.children)
      await this.element(child, INITIAL_STYLE, 1)
    return this.content.parts.join('\n')
  }

  /** Entries of the resource dictionary, apart from the fonts. */
  resourceEntries(): string {
    const states = [...this.states].map(
      ([values, name]) => `/${name}<<${values}>>`
    )
    return (
      `/ExtGState<<${states.join('')}>>` +
      `/XObject<<${this.xObjects.join('')}>>`
    )
  }

  private collectDefinitions(element: SvgElement): void {
    if (element.name === 'clipPath' || element.name === 'symbol')
      this.definitions.set(element.attributes.id, element)
    else element.children.forEach((child) => this.collectDefinitions(child))
  }

  private definition(reference: string): SvgElement {
    const id = reference.slice(reference.indexOf('#') + 1).replace(')', '')
    const element = this.definitions.get(id)
    if (!element) throw new Error(`The SVG has no definition ${id}.`)
    return element
  }

  private write(operators: string): void {
    this.content.parts.push(operators)
  }

  private n(value: number): string {
    return pdfNumber(value, this.decimals)
  }

  private transform(matrix: Matrix): void {
    this.write(`${matrix.map((value) => pdfNumber(value, 6)).join(' ')} cm`)
    this.setMatrix(multiply(this.matrix, matrix))
  }

  private setMatrix(matrix: Matrix): void {
    this.matrix = matrix
    // Keep a thousandth of a point, however far a group is enlarged.
    const scale = Math.hypot(matrix[0], matrix[1])
    this.decimals = Math.min(
      8,
      Math.max(3, 3 + Math.ceil(Math.log10(Math.max(scale, 1e-6))))
    )
  }

  private async element(
    element: SvgElement,
    parent: Style,
    alpha: number
  ): Promise<void> {
    const { name, attributes } = element
    if (name === 'defs') return
    const style = inherit(parent, attributes)
    const opacity =
      attributes.opacity === undefined
        ? 1
        : Math.min(1, Math.max(0, Number(attributes.opacity)))
    if (opacity === 0) return
    // One paint can carry the opacity itself. Overlapping paints of a group
    // must not show through each other, so they are faded together.
    if (opacity < 1 && this.countPaints(element, style, 2) > 1) {
      if (this.fadedShapes(element, style, alpha * opacity)) return
      await this.group(alpha * opacity, () => this.inside(element, style, 1))
      return
    }
    await this.inside(element, style, alpha * opacity)
  }

  private countPaints(
    element: SvgElement,
    style: Style,
    limit: number
  ): number {
    if (element.name === 'use') return 1
    if (element.name === 'defs') return 0
    if (element.name === 'g' || element.name === 'svg') {
      let count = 0
      for (const child of element.children) {
        count += this.countPaints(
          child,
          inherit(style, child.attributes),
          limit - count
        )
        if (count >= limit) break
      }
      return count
    }
    const paints = Number(fills(style)) + Number(strokes(style))
    return element.name === 'text'
      ? paints * Math.max(1, element.children.length)
      : paints
  }

  private async group(alpha: number, paint: () => Promise<void>) {
    const outer = this.content,
      matrix = this.matrix
    const inner: Content = { parts: [], bounds: new Bounds() }
    this.content = inner
    await paint()
    this.content = outer
    this.setMatrix(matrix)

    const visible = new Bounds()
    visible.minX = Math.max(inner.bounds.minX, this.pageBounds.minX)
    visible.minY = Math.max(inner.bounds.minY, this.pageBounds.minY)
    visible.maxX = Math.min(inner.bounds.maxX, this.pageBounds.maxX)
    visible.maxY = Math.min(inner.bounds.maxY, this.pageBounds.maxY)
    const inverse = invert(matrix)
    if (visible.empty || !inverse) return
    const box = new Bounds()
    box.addRectangle(visible, inverse)
    const id = await this.file.stream(
      '/Type/XObject/Subtype/Form/Group<</S/Transparency/CS/DeviceRGB/I true>>' +
        `/BBox[${[box.minX, box.minY, box.maxX, box.maxY].map((value) => this.n(value)).join(' ')}]` +
        `/Resources ${this.resources} 0 R`,
      inner.parts.join('\n')
    )
    this.xObjects.push(`/X${id} ${id} 0 R`)
    this.write(`q ${this.alphaState(alpha, alpha)}/X${id} Do Q`)
    outer.bounds.addRectangle(visible, IDENTITY)
  }

  private async inside(element: SvgElement, style: Style, alpha: number) {
    const { name, attributes: a } = element
    const number = (key: string) => Number(a[key] ?? 0)
    if (name === 'g' || name === 'svg') {
      const matrix = this.matrix
      this.write('q')
      if (a.transform) this.transform(parseTransform(a.transform))
      if (name === 'svg') {
        const [x, y, width, height] = ['x', 'y', 'width', 'height'].map(number)
        this.clip(x, y, width, height)
        const [boxX, boxY] = a.viewBox.split(' ').map(Number)
        // The view box always has the size of the element.
        if (boxX !== x || boxY !== y)
          this.transform([1, 0, 0, 1, x - boxX, y - boxY])
      }
      if (a['clip-path']) {
        const [rectangle] = this.definition(a['clip-path']).children
        this.clip(
          0,
          0,
          Number(rectangle.attributes.width),
          Number(rectangle.attributes.height)
        )
      }
      for (const child of element.children)
        await this.element(child, style, alpha)
      this.write('Q')
      this.setMatrix(matrix)
      return
    }
    if (name === 'text') {
      await this.text(element, style, alpha)
      return
    }
    if (name === 'use') {
      const symbol = this.definition(a.href)
      const image = symbol.children[0].attributes
      const [width, height] = ['width', 'height'].map(number)
      const [pixelsX, pixelsY] = [image.width, image.height].map(Number)
      // Like an SVG image, the picture keeps its shape and is centered.
      const scale = Math.min(width / pixelsX, height / pixelsY)
      if (!(scale > 0)) return
      this.drawImage(
        await this.embeddedImage(symbol.attributes.id, image.href),
        number('x') + (width - pixelsX * scale) / 2,
        number('y') + (height - pixelsY * scale) / 2,
        pixelsX * scale,
        pixelsY * scale,
        alpha
      )
      return
    }
    const segments = shapePath(element)
    if (!segments)
      throw new Error(`PDF export does not know the SVG element ${name}.`)
    this.path(segments, shapeStyle(element, style), alpha)
  }

  /**
   * Fades a line with its arrows without a group. Large graphs have thousands
   * of them, and viewers need long for that many groups. Every shape leaves out
   * the area of the shapes above it, so nothing shows through.
   */
  private fadedShapes(
    element: SvgElement,
    style: Style,
    alpha: number
  ): boolean {
    if (element.name !== 'g' || element.attributes.transform) return false
    const shapes = element.children.map((child) => ({
      segments: child.attributes.opacity ? null : shapePath(child),
      style: shapeStyle(child, inherit(style, child.attributes))
    }))
    if (
      shapes.length > 4 ||
      !shapes.every(
        (shape, index) =>
          shape.segments &&
          (index
            ? fills(shape.style) &&
              !strokes(shape.style) &&
              shape.style.fillRule === 'nonzero' &&
              this.color(shape.style.fill).alpha === 1
            : fills(shape.style) !== strokes(shape.style))
      )
    )
      return false
    shapes.forEach((shape, index) => {
      const above = shapes.slice(index + 1)
      if (above.length) {
        const area = new Bounds()
        for (const { segments, style: own } of shapes)
          area.addRectangle(
            segmentBounds(segments!),
            IDENTITY,
            strokeReach(own) + 1
          )
        const outside =
          [area.minX, area.minY, area.maxX - area.minX, area.maxY - area.minY]
            .map((value) => this.n(value))
            .join(' ') + ' re\n'
        this.write('q')
        for (const { segments } of above)
          this.write(`${outside}${this.trace(segments!)}W* n`)
      }
      this.path(shape.segments!, shape.style, alpha)
      if (above.length) this.write('Q')
    })
    return true
  }

  private clip(x: number, y: number, width: number, height: number): void {
    this.write(
      `${[x, y, width, height].map((v) => this.n(v)).join(' ')} re W n`
    )
  }

  private path(
    segments: readonly PathSegment[],
    style: Style,
    alpha: number
  ): void {
    const fill = fills(style) ? this.color(style.fill) : null
    const stroke = strokes(style) ? this.color(style.stroke) : null
    if (segments.length === 0 || (!fill?.alpha && !stroke?.alpha)) return
    const shape = this.trace(segments)
    this.content.bounds.addRectangle(
      segmentBounds(segments),
      this.matrix,
      strokeReach(style)
    )

    const even = style.fillRule === 'evenodd' ? '*' : ''
    const together = fill?.alpha === 1 && stroke?.alpha === 1 && alpha === 1
    let output = `q ${this.alphaState((fill?.alpha ?? 1) * alpha, (stroke?.alpha ?? 1) * alpha)}`
    if (fill) output += `${fill.operands} rg `
    if (stroke) output += this.strokeState(stroke, style)
    output += '\n'
    if (together) output += `${shape}B${even}`
    else
      output += [
        ...(fill?.alpha ? [`${shape}f${even}`] : []),
        ...(stroke?.alpha ? [`${shape}S`] : [])
      ].join('\n')
    this.write(`${output} Q`)
  }

  private trace(segments: readonly PathSegment[]): string {
    let shape = ''
    for (const [operator, ...values] of segments)
      shape += `${values.map((value) => this.n(value)).join(' ')} ${operator}\n`
    return shape
  }

  private strokeState(color: Color, style: Style): string {
    let state =
      `${color.operands} RG ${this.n(style.strokeWidth)} w ` +
      `${LINE_CAPS[style.lineCap]} J ${LINE_JOINS[style.lineJoin]} j 4 M `
    const dash =
      style.dash === 'none' ? [] : style.dash.split(/[\s,]+/).map(Number)
    const length =
      dash.reduce((sum, part) => sum + part, 0) * (dash.length % 2 ? 2 : 1)
    if (length > 0) {
      // PDF has no negative start.
      const start = ((style.dashOffset % length) + length) % length
      state += `[${dash.map((part) => this.n(part)).join(' ')}] ${this.n(start)} d `
    }
    return state
  }

  private alphaState(fill: number, stroke: number): string {
    if (fill >= 1 && stroke >= 1) return ''
    const values = `/ca ${pdfNumber(fill)}/CA ${pdfNumber(stroke)}`
    let name = this.states.get(values)
    if (!name) {
      name = `A${this.states.size}`
      this.states.set(values, name)
    }
    return `/${name} gs `
  }

  private color(value: string): Color {
    let color = this.colors.get(value)
    if (color) return color
    const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value)?.[1]
    let channels: readonly number[]
    if (hex) {
      const long = hex.length > 4
      channels = Array.from(
        { length: long ? hex.length / 2 : hex.length },
        (_, i) =>
          long
            ? parseInt(hex.slice(i * 2, i * 2 + 2), 16)
            : parseInt(hex[i] + hex[i], 16)
      )
    } else if (value === 'black') channels = [0, 0, 0]
    else if (value === 'white') channels = [255, 255, 255]
    else if (value === 'transparent') channels = [0, 0, 0, 0]
    else channels = this.browser.color(value)
    const [red, green, blue, alpha = 255] = channels
    color = {
      operands: [red, green, blue].map((v) => pdfNumber(v / 255)).join(' '),
      alpha: alpha / 255
    }
    this.colors.set(value, color)
    return color
  }

  private async text(element: SvgElement, style: Style, alpha: number) {
    const { attributes: a } = element
    const matrix = this.matrix
    this.write('q')
    if (a.transform) this.transform(parseTransform(a.transform))
    const lines = element.children.length ? element.children : [element]
    for (const line of lines) {
      const text =
        a['xml:space'] === 'preserve'
          ? line.text.replace(/[\t\n\r]/g, ' ')
          : line.text.replace(/\s+/g, ' ').trim()
      if (!text.trim()) continue
      await this.textLine(
        text,
        Number(line.attributes.x ?? a.x ?? 0),
        Number(line.attributes.y ?? a.y ?? 0),
        inherit(style, line.attributes),
        alpha
      )
    }
    this.write('Q')
    this.setMatrix(matrix)
  }

  private async textLine(
    original: string,
    x: number,
    y: number,
    style: Style,
    alpha: number
  ) {
    const size = style.fontSize
    if (!(size > 0)) return
    const fill = fills(style) ? this.color(style.fill) : null
    const stroke = strokes(style) ? this.color(style.stroke) : null
    const paints = [
      ...(fill?.alpha ? ['fill' as const] : []),
      ...(stroke?.alpha ? ['stroke' as const] : [])
    ]
    if (paints.length === 0) return
    if (style.paintOrder.startsWith('stroke')) paints.reverse()

    const text = this.fonts.normalize(original)
    const canvasFont = `${style.fontWeight} ${size}px ${style.fontFamily}`
    const found = this.fonts.find(text, {
      families: splitFamilies(style.fontFamily),
      weight: style.fontWeight
    })
    const picture = 'problem' in found
    if (picture) this.reportPicture(original, found)
    const font = picture ? this.fonts.hiddenFont() : found
    const { operand, width: natural } = font.encode(
      picture ? visualOrder(text, style.direction) : text
    )
    const own = (natural * size) / 1000
    // Text takes the room that it has on screen, so it stays in its box.
    const width = this.browser.textWidth(original, canvasFont) || own
    const stretch = own > 0 ? pdfNumber((width / own) * 100, 2) : '100'
    const atEnd =
      (style.anchor === 'end') !== (style.direction === 'rtl') &&
      style.anchor !== 'middle'
    const left = x - (style.anchor === 'middle' ? width / 2 : atEnd ? width : 0)

    const local = new Bounds()
    local.addPoint(left - size / 2, y - size * 1.2)
    local.addPoint(left + width + size / 2, y + size * 0.5)
    this.content.bounds.addRectangle(
      local,
      this.matrix,
      stroke ? style.strokeWidth / 2 : 0
    )

    if (picture) {
      const image = this.browser.drawText({
        text: original,
        font: canvasFont,
        direction: style.direction,
        align:
          style.anchor === 'middle'
            ? 'center'
            : (style.anchor as 'start' | 'end'),
        paints: paints.map((paint) =>
          paint === 'fill'
            ? { color: style.fill }
            : { color: style.stroke, strokeWidth: style.strokeWidth }
        )
      })
      if (image)
        this.drawImage(
          await this.writePixels(image),
          x + image.x,
          y + image.y,
          image.width / image.scale,
          image.height / image.scale,
          alpha
        )
    }
    const show = (mode: number) =>
      // Glyphs would stand on their heads, because the page counts downwards.
      `BT /${font.resource} ${this.n(size)} Tf ${mode} Tr ${stretch} Tz ` +
      `1 0 0 -1 ${this.n(left)} ${this.n(y)} Tm ${operand} Tj ET`
    if (picture) {
      this.write(show(3))
      return
    }
    this.write(
      `q ${this.alphaState((fill?.alpha ?? 1) * alpha, (stroke?.alpha ?? 1) * alpha)}`
    )
    for (const paint of paints)
      this.write(
        paint === 'fill'
          ? `${fill!.operands} rg\n${show(0)}`
          : `${this.strokeState(stroke!, { ...style, dash: 'none' })}\n${show(1)}`
      )
    this.write('Q')
  }

  private reportPicture(
    text: string,
    found: { problem: TextProblem; missing: string }
  ): void {
    if (this.textFallback === 'error')
      throw new Error(
        found.problem === 'complex-script'
          ? `PDF text ${JSON.stringify(text)} needs a script that joins or ` +
              "reorders its letters. Use textFallback: 'image' to draw it as a picture."
          : `No PDF font has all characters of ${JSON.stringify(text)}` +
              `${found.missing ? `, missing: ${found.missing}` : ''}. ` +
              'Pass a TTF, OTF or WOFF file that has them in "fonts".'
      )
    this.textPictures.push(
      Object.freeze({
        text,
        reason: found.problem,
        missingCharacters: found.missing
      })
    )
  }

  private drawImage(
    resource: string,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number
  ): void {
    const local = new Bounds()
    local.addPoint(x, y)
    local.addPoint(x + width, y + height)
    this.content.bounds.addRectangle(local, this.matrix)
    // Images fill the unit square and start at the bottom.
    this.write(
      `q ${this.alphaState(alpha, alpha)}${this.n(width)} 0 0 ${this.n(-height)} ` +
        `${this.n(x)} ${this.n(y + height)} cm /${resource} Do Q`
    )
  }

  private embeddedImage(id: string, href: string): Promise<string> {
    let image = this.images.get(id)
    if (!image) {
      image = this.writeImage(href)
      this.images.set(id, image)
    }
    return image
  }

  private async writeImage(href: string): Promise<string> {
    const comma = href.indexOf(',')
    const bytes = Uint8Array.from(atob(href.slice(comma + 1)), (character) =>
      character.charCodeAt(0)
    )
    const type = href.slice(5, href.indexOf(';'))
    const jpeg = type === 'image/jpeg' ? readJpeg(bytes) : null
    if (!jpeg)
      return this.writePixels(
        await this.browser.decode(new Blob([bytes], { type }))
      )
    return this.addImage(
      `/Width ${jpeg.width}/Height ${jpeg.height}/BitsPerComponent 8` +
        `/ColorSpace/Device${jpeg.gray ? 'Gray' : 'RGB'}/Filter/DCTDecode`,
      bytes
    )
  }

  private async writePixels(pixels: Pixels): Promise<string> {
    const size =
      `/Type/XObject/Subtype/Image/Width ${pixels.width}` +
      `/Height ${pixels.height}/BitsPerComponent 8`
    const mask = pixels.alpha
      ? await this.file.stream(`${size}/ColorSpace/DeviceGray`, pixels.alpha)
      : null
    return this.addImage(
      `/Width ${pixels.width}/Height ${pixels.height}/BitsPerComponent 8` +
        `/ColorSpace/DeviceRGB${mask ? `/SMask ${mask} 0 R` : ''}`,
      pixels.color
    )
  }

  private async addImage(
    dictionary: string,
    bytes: Uint8Array<ArrayBuffer>
  ): Promise<string> {
    const id = await this.file.stream(
      `/Type/XObject/Subtype/Image${dictionary}`,
      bytes
    )
    this.xObjects.push(`/X${id} ${id} 0 R`)
    return `X${id}`
  }
}

/** Size of a JPEG that PDF can hold as it is, or null to decode it first. */
function readJpeg(
  bytes: Uint8Array
): { width: number; height: number; gray: boolean } | null {
  let at = 2
  while (at + 9 < bytes.length && bytes[at] === 255) {
    const marker = bytes[at + 1]
    if (marker === 255) {
      at++
      continue
    }
    // Exif can say that a photo is turned, and Adobe that its colors differ.
    if (marker === 0xe1 || marker === 0xee) return null
    if (marker >= 0xc0 && marker <= 0xc2) {
      const components = bytes[at + 9]
      return bytes[at + 4] === 8 && (components === 1 || components === 3)
        ? {
            height: bytes[at + 5] * 256 + bytes[at + 6],
            width: bytes[at + 7] * 256 + bytes[at + 8],
            gray: components === 1
          }
        : null
    }
    at += 2 + bytes[at + 2] * 256 + bytes[at + 3]
  }
  return null
}
