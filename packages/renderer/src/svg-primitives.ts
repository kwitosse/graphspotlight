import { resolveEdgeDash } from './edge-decorations.js'

/** Safe declarative SVG: fixed attributes only, no XML, links, CSS or events. */
export type GraphSvgPathCommand =
  | readonly ['M' | 'L', number, number]
  | readonly ['Q', number, number, number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['A', number, number, number, 0 | 1, 0 | 1, number, number]
  | readonly ['Z']
export interface GraphSvgPaint {
  readonly fill?: string
  readonly stroke?: string
  readonly strokeWidth?: number
  readonly strokeLineCap?: 'butt' | 'round' | 'square'
  readonly strokeLineJoin?: 'miter' | 'round' | 'bevel'
  readonly opacity?: number
  readonly fillRule?: 'nonzero' | 'evenodd'
  readonly strokeDash?: readonly number[]
  readonly strokeDashOffset?: number
}
export type GraphSvgPrimitive = GraphSvgPaint &
  (
    | {
        readonly type: 'rect'
        readonly x: number
        readonly y: number
        readonly width: number
        readonly height: number
        readonly rx?: number
      }
    | {
        readonly type: 'circle'
        readonly cx: number
        readonly cy: number
        readonly r: number
      }
    | {
        readonly type: 'ellipse'
        readonly cx: number
        readonly cy: number
        readonly rx: number
        readonly ry: number
      }
    | {
        readonly type: 'line'
        readonly x1: number
        readonly y1: number
        readonly x2: number
        readonly y2: number
      }
    | {
        readonly type: 'polygon' | 'polyline'
        readonly points: readonly (readonly [number, number])[]
      }
    | {
        readonly type: 'path'
        readonly commands: readonly GraphSvgPathCommand[]
      }
    | {
        readonly type: 'text'
        readonly x: number
        readonly y: number
        readonly text: string
        readonly fontSize?: number
        readonly fontFamily?: string
        /** 1 to 1000. */
        readonly fontWeight?: number
        readonly textAnchor?: 'start' | 'middle' | 'end'
        readonly direction?: 'ltr' | 'rtl'
      }
    | {
        readonly type: 'image'
        readonly x: number
        readonly y: number
        readonly width: number
        readonly height: number
        readonly href: string
      }
  )

type SvgVectorPrimitive = Exclude<GraphSvgPrimitive, { type: 'image' }>
const vectorCoordinates = {
  rect: ['x', 'y', 'width', 'height', 'rx'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polygon: [],
  polyline: [],
  path: [],
  text: [
    'x',
    'y',
    'text',
    'fontSize',
    'fontFamily',
    'fontWeight',
    'textAnchor',
    'direction'
  ]
} satisfies Record<SvgVectorPrimitive['type'], readonly string[]>
const vectorPaint = [
  'fill',
  'stroke',
  'strokeWidth',
  'strokeLineCap',
  'strokeLineJoin',
  'opacity',
  'fillRule',
  'strokeDashOffset'
] satisfies (keyof GraphSvgPaint)[]

/** Snapshot only known fields and bounded lists, including reactive arrays. */
export function snapshotSvgVectors(
  primitives: readonly SvgVectorPrimitive[]
): readonly SvgVectorPrimitive[] {
  let unitsRemaining = 8_000_000
  const consume = (units: number) => {
    unitsRemaining -= units
    if (unitsRemaining < 0)
      throw new RangeError('SVG companion exceeds the copy limit.')
  }
  const scalar = (value: unknown) => {
    if (typeof value === 'string') consume(value.length)
    else if (typeof value !== 'number')
      throw new TypeError('SVG companion attributes must be scalar values.')
    return value
  }
  const list = <T>(
    value: unknown,
    limit: number,
    copy: (entry: unknown) => T
  ): readonly T[] => {
    if (!Array.isArray(value))
      throw new TypeError('Expected an SVG companion array.')
    const length = value.length
    if (length > limit)
      throw new RangeError('SVG companion array length limit exceeded.')
    consume(length)
    const values: T[] = []
    for (let index = 0; index < length; index++) values.push(copy(value[index]))
    return Object.freeze(values)
  }
  return list(primitives, 250000, (value) => {
    if (!value || typeof value !== 'object')
      throw new TypeError('Image SVG companions require vector primitives.')
    const fields = value as Record<string, unknown>
    const type = fields.type as SvgVectorPrimitive['type']
    if (typeof type !== 'string' || !Object.hasOwn(vectorCoordinates, type))
      throw new TypeError('Image SVG companions require vector primitives.')
    const copy: Record<string, unknown> = { type }
    for (const name of [...vectorCoordinates[type], ...vectorPaint]) {
      const attribute = fields[name]
      if (attribute !== undefined) copy[name] = scalar(attribute)
    }
    const dash = fields.strokeDash
    if (dash !== undefined) copy.strokeDash = list(dash, 10000, scalar)
    if (type === 'polygon' || type === 'polyline')
      copy.points = list(fields.points, 10000, (point) =>
        list(point, 2, scalar)
      )
    if (type === 'path')
      copy.commands = list(fields.commands, 10000, (command) =>
        list(command, 8, scalar)
      )
    // The writer validates the projected fields and precise SVG value ranges.
    return Object.freeze(copy) as unknown as SvgVectorPrimitive
  })
}

/** Replace what XML cannot carry. Canvas draws such labels, so they must export. */
export function xmlSafeText(value: string): string {
  return value.replace(
    /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu,
    '\uFFFD'
  )
}

export function escapeSvg(value: string): string {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (
      (code < 32 && code !== 9 && code !== 10 && code !== 13) ||
      code === 65534 ||
      code === 65535
    )
      throw new TypeError('SVG text contains characters forbidden by XML 1.0.')
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++i)
      if (!(next >= 0xdc00 && next <= 0xdfff))
        throw new TypeError('SVG text contains an unpaired surrogate.')
    } else if (code >= 0xdc00 && code <= 0xdfff)
      throw new TypeError('SVG text contains an unpaired surrogate.')
  }
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;'
      })[char]!
  )
}
export function svgNumber(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) > 1e9)
    throw new RangeError(
      'SVG coordinates must be finite and within one billion units.'
    )
  return String(Object.is(value, -0) ? 0 : value)
}
export function svgPaint(value: string): string {
  if (
    typeof value !== 'string' ||
    value.length > 256 ||
    !/^(?:[a-z]+|#[\da-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color(?:-mix)?)\([a-z\d\s.,%+\-/#]*\))$/i.test(
      value
    )
  )
    throw new TypeError(
      'SVG paints must be plain CSS colors; URL paints and CSS expressions are unsupported.'
    )
  return escapeSvg(value)
}

/** Internal bounded serializer shared by all declarative hooks. */
export class SvgWriter {
  private readonly parts: string[] = []
  private readonly rasterDefinitions: string[] = []
  private readonly rasterIds = new Map<string, string>()
  private bytes = 0
  private elements = 0
  readonly fontFamilies = new Set<string>()
  rasterCount = 0
  private rasterPixels = 0
  constructor(
    readonly maxElements: number,
    readonly maxBytes: number,
    readonly maxRasterPixels = 4_000_000
  ) {}
  append(markup: string, elements = 1): void {
    this.count(markup, elements)
    this.parts.push(markup)
  }
  private count(markup: string, elements: number): void {
    this.elements += elements
    // TextEncoder gives the true UTF-8 budget, including non-ASCII labels.
    this.bytes += new TextEncoder().encode(markup).length
    if (this.elements > this.maxElements || this.bytes > this.maxBytes)
      throw new RangeError('SVG output exceeds element/byte limits.')
  }
  appendRasterDefinitions(): void {
    if (this.rasterDefinitions.length === 0) return
    this.append('<defs>')
    for (const definition of this.rasterDefinitions) this.parts.push(definition)
    this.append('</defs>', 0)
  }
  private rasterId(href: string): string {
    const cached = this.rasterIds.get(href)
    if (cached !== undefined) return cached
    if (
      typeof href !== 'string' ||
      !/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z\d+/]+=*$/i.test(href)
    )
      throw new TypeError(
        'SVG images require embedded base64 PNG/JPEG/WebP/GIF data URLs.'
      )
    if (href.length > this.maxBytes)
      throw new RangeError('SVG embedded image exceeds byte limits.')

    const comma = href.indexOf(',')
    const binary = atob(href.slice(comma + 1))
    const { width, height } = svgRasterDimensions(href, binary)
    const canonical = href.slice(0, comma + 1).toLowerCase() + btoa(binary)
    const existing = this.rasterIds.get(canonical)
    if (existing !== undefined) return existing

    this.rasterPixels += width * height
    if (this.rasterPixels > this.maxRasterPixels)
      throw new RangeError('SVG embedded images exceed raster pixel budget.')
    const id = 'graphora-raster-' + this.rasterIds.size
    // The symbol fits the original image aspect ratio into each use viewport.
    const definition = `<symbol id="${id}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" href="${escapeSvg(canonical)}"/></symbol>`
    this.count(definition, 2)
    this.rasterDefinitions.push(definition)
    this.rasterIds.set(canonical, id)
    return id
  }
  primitives(primitives: readonly GraphSvgPrimitive[]): void {
    if (!Array.isArray(primitives) || primitives.length > this.maxElements)
      throw new TypeError('SVG hooks must return a bounded primitive array.')
    for (const primitive of primitives) this.primitive(primitive)
  }
  private primitive(primitive: GraphSvgPrimitive): void {
    if (!primitive || typeof primitive !== 'object')
      throw new TypeError('Invalid SVG primitive.')
    const attr = (name: string, value: number) =>
      ` ${name}="${svgNumber(value)}"`
    let attributes = '',
      content = ''
    let type: string = primitive.type
    const p = primitive
    switch (p.type) {
      case 'rect':
      case 'image':
        if (p.width < 0 || p.height < 0)
          throw new RangeError('SVG dimensions must be nonnegative.')
        attributes =
          attr('x', p.x) +
          attr('y', p.y) +
          attr('width', p.width) +
          attr('height', p.height)
        if (p.type === 'rect' && p.rx !== undefined) {
          if (p.rx < 0) throw new RangeError('SVG radius must be nonnegative.')
          attributes += attr('rx', p.rx)
        }
        if (p.type === 'image') {
          type = 'use'
          attributes += ` href="#${this.rasterId(p.href)}"`
          this.rasterCount++
        }
        break
      case 'circle':
        if (p.r < 0) throw new RangeError('SVG radius must be nonnegative.')
        attributes = attr('cx', p.cx) + attr('cy', p.cy) + attr('r', p.r)
        break
      case 'ellipse':
        if (p.rx < 0 || p.ry < 0)
          throw new RangeError('SVG radii must be nonnegative.')
        attributes =
          attr('cx', p.cx) +
          attr('cy', p.cy) +
          attr('rx', p.rx) +
          attr('ry', p.ry)
        break
      case 'line':
        attributes =
          attr('x1', p.x1) +
          attr('y1', p.y1) +
          attr('x2', p.x2) +
          attr('y2', p.y2)
        break
      case 'polygon':
      case 'polyline':
        if (!Array.isArray(p.points) || p.points.length > 10000)
          throw new RangeError('SVG point limit exceeded.')
        attributes = ` points="${p.points
          .map((point) => {
            if (!Array.isArray(point) || point.length !== 2)
              throw new TypeError('Invalid SVG point.')
            return point.map(svgNumber).join(',')
          })
          .join(' ')}"`
        break
      case 'path':
        attributes = ` d="${svgPath(p.commands)}"`
        break
      case 'text':
        if (typeof p.text !== 'string' || p.text.length > this.maxBytes)
          throw new TypeError('SVG text must be a bounded string.')
        attributes =
          attr('x', p.x) + attr('y', p.y) + attr('font-size', p.fontSize ?? 12)
        if (p.textAnchor !== undefined) {
          if (!['start', 'middle', 'end'].includes(p.textAnchor))
            throw new TypeError('Invalid SVG text anchor.')
          attributes += ` text-anchor="${p.textAnchor}"`
        }
        if (p.direction !== undefined) {
          if (p.direction !== 'ltr' && p.direction !== 'rtl')
            throw new TypeError('Invalid SVG text direction.')
          attributes += ` direction="${p.direction}"`
        }
        if (p.fontFamily !== undefined) {
          if (typeof p.fontFamily !== 'string' || p.fontFamily.length > 512)
            throw new TypeError('Invalid SVG font family.')
          attributes += ` font-family="${escapeSvg(p.fontFamily)}"`
          this.fontFamilies.add(p.fontFamily)
        }
        if (p.fontWeight !== undefined) {
          if (!(p.fontWeight >= 1 && p.fontWeight <= 1000))
            throw new RangeError('SVG font weight must be from 1 to 1000.')
          attributes += attr('font-weight', p.fontWeight)
        }
        content = escapeSvg(p.text)
        break
      default:
        throw new TypeError('Unsupported SVG primitive type.')
    }
    if (p.fill !== undefined) attributes += ` fill="${svgPaint(p.fill)}"`
    if (p.stroke !== undefined) attributes += ` stroke="${svgPaint(p.stroke)}"`
    if (p.strokeWidth !== undefined) {
      if (p.strokeWidth < 0)
        throw new RangeError('SVG stroke must be nonnegative.')
      attributes += attr('stroke-width', p.strokeWidth)
    }
    if (p.strokeLineCap !== undefined) {
      if (!['butt', 'round', 'square'].includes(p.strokeLineCap))
        throw new TypeError('Invalid SVG stroke line cap.')
      attributes += ` stroke-linecap="${p.strokeLineCap}"`
    }
    if (p.strokeLineJoin !== undefined) {
      if (!['miter', 'round', 'bevel'].includes(p.strokeLineJoin))
        throw new TypeError('Invalid SVG stroke line join.')
      attributes += ` stroke-linejoin="${p.strokeLineJoin}"`
      // Canvas and PDF keep sharper corners than SVG does by default.
      if (p.strokeLineJoin === 'miter') attributes += ' stroke-miterlimit="10"'
    }
    if (p.strokeDash !== undefined || p.strokeDashOffset !== undefined) {
      const dash = resolveEdgeDash(p)
      if (dash.dash.length > 0)
        attributes += ` stroke-dasharray="${dash.dash.map(svgNumber).join(' ')}"`
      if (p.strokeDashOffset !== undefined)
        attributes += attr('stroke-dashoffset', dash.offset)
    }
    if (p.opacity !== undefined) {
      if (p.opacity < 0 || p.opacity > 1)
        throw new RangeError('SVG opacity must be in [0,1].')
      attributes += attr('opacity', p.opacity)
    }
    if (p.fillRule !== undefined) {
      if (!['nonzero', 'evenodd'].includes(p.fillRule))
        throw new TypeError('Invalid SVG fill rule.')
      attributes += ` fill-rule="${p.fillRule}"`
    }
    this.append(`<${type}${attributes}>${content}</${type}>`)
  }
  toString(): string {
    return this.parts.join('')
  }
}

function svgRasterDimensions(
  href: string,
  binary: string
): { width: number; height: number } {
  const at = (i: number) => binary.charCodeAt(i)
  const big = (i: number) =>
    at(i) * 16777216 + at(i + 1) * 65536 + at(i + 2) * 256 + at(i + 3)
  const little = (i: number) => at(i) + at(i + 1) * 256 + at(i + 2) * 65536
  let width = 0,
    height = 0
  if (
    href.startsWith('data:image/png;') &&
    binary.slice(1, 4) === 'PNG' &&
    binary.slice(12, 16) === 'IHDR'
  ) {
    width = big(16)
    height = big(20)
  } else if (href.startsWith('data:image/gif;') && /^GIF8[79]a/.test(binary)) {
    width = at(6) + at(7) * 256
    height = at(8) + at(9) * 256
  } else if (
    href.startsWith('data:image/jpeg;') &&
    at(0) === 255 &&
    at(1) === 216
  ) {
    let offset = 2
    while (offset + 8 < binary.length) {
      if (at(offset++) !== 255) break
      while (at(offset) === 255) offset++
      const marker = at(offset++)
      if (marker === 217 || marker === 218) break
      const length = at(offset) * 256 + at(offset + 1)
      if (length < 2) break
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207
        ].includes(marker)
      ) {
        height = at(offset + 3) * 256 + at(offset + 4)
        width = at(offset + 5) * 256 + at(offset + 6)
        break
      }
      offset += length
    }
  } else if (
    href.startsWith('data:image/webp;') &&
    binary.slice(0, 4) === 'RIFF' &&
    binary.slice(8, 12) === 'WEBP'
  ) {
    const kind = binary.slice(12, 16)
    if (kind === 'VP8X') {
      width = little(24) + 1
      height = little(27) + 1
    } else if (
      kind === 'VP8 ' &&
      at(23) === 157 &&
      at(24) === 1 &&
      at(25) === 42
    ) {
      width = (at(26) + at(27) * 256) & 16383
      height = (at(28) + at(29) * 256) & 16383
    } else if (kind === 'VP8L' && at(20) === 47) {
      width = 1 + at(21) + ((at(22) & 63) << 8)
      height = 1 + (at(22) >> 6) + (at(23) << 2) + ((at(24) & 15) << 10)
    }
  }
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 16_000_000
  )
    throw new RangeError(
      'SVG embedded image dimensions are invalid or exceed hard raster limits.'
    )
  return { width, height }
}

export function svgPath(commands: readonly GraphSvgPathCommand[]): string {
  if (!Array.isArray(commands) || commands.length > 10000)
    throw new RangeError('SVG path command limit exceeded.')
  return commands
    .map((command) => {
      if (!Array.isArray(command))
        throw new TypeError('Invalid SVG path command.')
      const length = (
        { M: 3, L: 3, Q: 5, C: 7, A: 8, Z: 1 } as Record<string, number>
      )[command[0]]
      if (!length || command.length !== length)
        throw new TypeError('Invalid SVG path command.')
      if (
        command[0] === 'A' &&
        (command[1] < 0 ||
          command[2] < 0 ||
          ![0, 1].includes(command[4]) ||
          ![0, 1].includes(command[5]))
      )
        throw new RangeError('Invalid SVG arc.')
      return (
        command[0] +
        command
          .slice(1)
          .map((value) => svgNumber(value as number))
          .join(' ')
      )
    })
    .join(' ')
}
