import { parseOpaqueColor } from './opaque-color.js'

const SVG = 'http://www.w3.org/2000/svg'
/** Shapes in one element. Longer paths would be drawn again for every tile. */
const MAX_JOINED = 64
/** Elements that a see-through shape looks for a free place in. */
const MAX_OPEN = 4
/** With more elements, a picture made of pixels is cheaper. */
const MAX_ELEMENTS = 3_000

interface Matrix {
  readonly a: number
  readonly b: number
  readonly c: number
  readonly d: number
  readonly e: number
  readonly f: number
}

interface PaintState {
  globalAlpha: number
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  lineCap: CanvasLineCap
  lineJoin: CanvasLineJoin
  lineDashOffset: number
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  direction: CanvasDirection
  dash: readonly number[]
  matrix: Matrix
}

const START: PaintState = {
  globalAlpha: 1,
  fillStyle: '#000000',
  strokeStyle: '#000000',
  lineWidth: 1,
  lineCap: 'butt',
  lineJoin: 'miter',
  lineDashOffset: 0,
  font: '10px sans-serif',
  textAlign: 'start',
  textBaseline: 'alphabetic',
  direction: 'inherit',
  dash: [],
  matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
}

interface Point {
  readonly x: number
  readonly y: number
}

/** The room that a shape takes. A line has a box that is mostly empty. */
interface Room {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
  readonly line: readonly [Point, Point] | null
  readonly reach: number
}

/** An element that more shapes with the same look can still join. */
interface OpenElement {
  readonly element: SVGElement
  readonly look: string
  readonly turn: number
  readonly rooms: Room[]
  d: string
  joined: number
}

/** Hundredths of a pixel are finer than what a screen shows. */
const short = (value: number) => Math.round(value * 100) / 100

/**
 * Writes the calls of a painter down as SVG. The browser moves such a picture
 * without painting it on the main thread again, where a canvas of the same size
 * is painted and copied there on computers without a graphics card.
 *
 * It knows what built-in edges, arrows and names need. Any other call throws, and
 * the caller paints pixels instead.
 */
export class VectorContext {
  private state: PaintState = { ...START }
  private readonly saved: PaintState[] = []
  private path = ''
  private hasPoint = false
  /** All of one color and opacity, so that their order makes no difference. */
  private open: OpenElement[] = []
  private paint = ''
  private isSeeThrough = false
  private elements = 0
  private readonly baselines = new Map<string, number>()
  /** Which way the lines of the path turn. 0 if joining it could cut a hole. */
  private area = 0
  private first: Point = { x: 0, y: 0 }
  private last: Point = { x: 0, y: 0 }
  private points: Point[] = []
  private parts = 0
  private hasCurves = false

  constructor(
    private readonly root: SVGElement,
    /** Measures text, because SVG has no em-box baselines. */
    private readonly measure: CanvasRenderingContext2D
  ) {}

  save(): void {
    this.saved.push({ ...this.state })
  }
  restore(): void {
    this.state = this.saved.pop() ?? this.state
  }

  get globalAlpha() {
    return this.state.globalAlpha
  }
  set globalAlpha(value) {
    this.state.globalAlpha = value
  }
  get fillStyle(): string {
    return this.state.fillStyle
  }
  set fillStyle(value: string) {
    this.state.fillStyle = color(value)
  }
  get strokeStyle(): string {
    return this.state.strokeStyle
  }
  set strokeStyle(value: string) {
    this.state.strokeStyle = color(value)
  }
  get lineWidth() {
    return this.state.lineWidth
  }
  set lineWidth(value) {
    this.state.lineWidth = value
  }
  get lineCap() {
    return this.state.lineCap
  }
  set lineCap(value) {
    this.state.lineCap = value
  }
  get lineJoin() {
    return this.state.lineJoin
  }
  set lineJoin(value) {
    this.state.lineJoin = value
  }
  get lineDashOffset() {
    return this.state.lineDashOffset
  }
  set lineDashOffset(value) {
    this.state.lineDashOffset = value
  }
  get font() {
    return this.state.font
  }
  set font(value) {
    this.state.font = value
  }
  get textAlign() {
    return this.state.textAlign
  }
  set textAlign(value) {
    this.state.textAlign = value
  }
  get textBaseline() {
    return this.state.textBaseline
  }
  set textBaseline(value) {
    this.state.textBaseline = value
  }
  get direction() {
    return this.state.direction
  }
  set direction(value) {
    this.state.direction = value
  }
  setLineDash(dash: readonly number[]): void {
    this.state.dash = dash
  }

  getTransform(): Matrix {
    return this.state.matrix
  }
  setTransform(matrix: Matrix): void
  setTransform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ): void
  setTransform(a: number | Matrix, b = 0, c = 0, d = 1, e = 0, f = 0): void {
    this.state.matrix = typeof a === 'number' ? { a, b, c, d, e, f } : a
  }
  transform(
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ): void {
    const m = this.state.matrix
    this.state.matrix = {
      a: m.a * a + m.c * b,
      b: m.b * a + m.d * b,
      c: m.a * c + m.c * d,
      d: m.b * c + m.d * d,
      e: m.a * e + m.c * f + m.e,
      f: m.b * e + m.d * f + m.f
    }
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y)
  }
  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0)
  }
  rotate(angle: number): void {
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    this.transform(cos, sin, -sin, cos, 0, 0)
  }

  beginPath(): void {
    this.path = ''
    this.hasPoint = this.hasCurves = false
    this.area = this.parts = 0
    this.points = []
  }
  moveTo(x: number, y: number): void {
    const point = this.at(x, y)
    this.path += `M${short(point.x)} ${short(point.y)}`
    this.hasPoint = true
    this.parts++
    this.first = this.last = point
    this.points.push(point)
  }
  lineTo(x: number, y: number): void {
    if (!this.hasPoint) return this.moveTo(x, y)
    const point = this.at(x, y)
    this.path += `L${short(point.x)} ${short(point.y)}`
    this.turnTo(point)
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    if (!this.hasPoint) this.moveTo(cx, cy)
    const control = this.at(cx, cy),
      point = this.at(x, y)
    this.path += `Q${short(control.x)} ${short(control.y)} ${short(point.x)} ${short(point.y)}`
    this.hasCurves = true
    this.points.push(control, point)
    this.last = point
  }
  arc(
    x: number,
    y: number,
    radius: number,
    start: number,
    end: number,
    counterclockwise = false
  ): void {
    const full = Math.PI * 2
    let sweep = counterclockwise ? start - end : end - start
    if (sweep >= full) sweep = full
    else sweep = ((sweep % full) + full) % full
    const place = (angle: number) => ({
      x: x + Math.cos(angle) * radius,
      y: y + Math.sin(angle) * radius
    })
    const from = place(start)
    this.lineTo(from.x, from.y)
    const reach = radius * this.zoom()
    const middle = this.at(x, y)
    this.points.push(
      { x: middle.x - reach, y: middle.y - reach },
      { x: middle.x + reach, y: middle.y + reach }
    )
    const r = short(reach)
    const steps = sweep === full ? 2 : 1
    for (let step = 1; step <= steps; step++) {
      const angle = start + ((counterclockwise ? -1 : 1) * sweep * step) / steps
      const to = place(angle)
      const point = this.at(to.x, to.y)
      this.path += `A${r} ${r} 0 ${sweep / steps > Math.PI ? 1 : 0} ${counterclockwise ? 0 : 1} ${short(point.x)} ${short(point.y)}`
      this.last = point
    }
    this.hasCurves = true
  }
  closePath(): void {
    if (!this.hasPoint) return
    this.path += 'Z'
    this.turnTo(this.first)
  }

  stroke(): void {
    const { state } = this
    const zoom = this.zoom()
    const width = short(state.lineWidth * zoom)
    const dash =
      state.dash.length > 0
        ? `${state.dash.map((length) => short(length * zoom)).join(' ')}/${short(state.lineDashOffset * zoom)}`
        : ''
    this.shape(
      `${width} ${state.lineCap} ${state.lineJoin} ${dash}`,
      () => {
        const [lengths, offset] = dash.split('/')
        return {
          fill: 'none',
          stroke: state.strokeStyle,
          'stroke-width': width,
          'stroke-linecap': state.lineCap,
          'stroke-linejoin': state.lineJoin,
          // As on a canvas, where SVG would have 4.
          'stroke-miterlimit': 10,
          ...(dash !== '' && {
            'stroke-dasharray': lengths,
            'stroke-dashoffset': offset
          })
        }
      },
      state.strokeStyle,
      1,
      // Round caps reach half a width further, sharp corners a little more.
      state.lineWidth * zoom
    )
  }
  fill(): void {
    const { fillStyle } = this.state
    this.shape(
      'fill',
      () => ({ fill: fillStyle }),
      fillStyle,
      this.parts === 1 && !this.hasCurves ? Math.sign(this.area) : 0,
      0
    )
  }
  fillRect(x: number, y: number, width: number, height: number): void {
    this.rectangle(x, y, width, height, () => this.fill())
  }
  strokeRect(x: number, y: number, width: number, height: number): void {
    this.rectangle(x, y, width, height, () => this.stroke())
  }

  fillText(text: string, x: number, y: number): void {
    this.text(text, x, y, { fill: this.state.fillStyle })
  }
  strokeText(text: string, x: number, y: number): void {
    const { strokeStyle, lineWidth, lineJoin } = this.state
    this.text(text, x, y, {
      fill: 'none',
      stroke: strokeStyle,
      'stroke-width': lineWidth,
      'stroke-linejoin': lineJoin,
      'stroke-miterlimit': 10
    })
  }

  /** Writes the elements that waited for more shapes. */
  end(): void {
    for (const { element, d } of this.open) element.setAttribute('d', d)
    this.open = []
  }

  private at(x: number, y: number): Point {
    const { a, b, c, d, e, f } = this.state.matrix
    return { x: a * x + c * y + e, y: b * x + d * y + f }
  }

  /** Nothing here scales one side more than the other. */
  private zoom(): number {
    const { a, b } = this.state.matrix
    return b === 0 ? Math.abs(a) : Math.hypot(a, b)
  }

  private turnTo(point: Point): void {
    const { first, last } = this
    this.area +=
      (last.x - first.x) * (point.y - first.y) -
      (point.x - first.x) * (last.y - first.y)
    this.points.push(point)
    this.last = point
  }

  private rectangle(
    x: number,
    y: number,
    width: number,
    height: number,
    paint: () => void
  ): void {
    this.beginPath()
    this.moveTo(x, y)
    this.lineTo(x + width, y)
    this.lineTo(x + width, y + height)
    this.lineTo(x, y + height)
    this.closePath()
    paint()
    this.beginPath()
  }

  /**
   * Shapes with one color look the same in one element, as long as those that
   * can be seen through do not overlap: there, both of them count. `turn` tells
   * areas apart that would cut holes into each other, and is 0 if unknown.
   */
  private shape(
    /** Names everything but the color. */
    look: string,
    attributes: () => Record<string, string | number>,
    paint: string,
    turn: number,
    reach: number
  ): void {
    if (this.path === '') return
    const { globalAlpha } = this.state
    const color = `${paint} ${globalAlpha}`
    if (color !== this.paint) {
      this.end()
      this.paint = color
      this.isSeeThrough = globalAlpha < 1 || !parseOpaqueColor(paint)
    }
    const room = this.isSeeThrough && turn !== 0 ? this.room(reach) : null
    const found =
      turn === 0
        ? undefined
        : this.open.find(
            (other) =>
              other.look === look &&
              other.turn === turn &&
              other.joined < MAX_JOINED &&
              (!room || other.rooms.every((taken) => !overlap(room, taken)))
          )
    if (found) {
      found.d += this.path
      found.joined++
      if (room) found.rooms.push(room)
      return
    }
    if (this.open.length === MAX_OPEN) {
      const { element, d } = this.open.shift()!
      element.setAttribute('d', d)
    }
    this.open.push({
      element: this.add('path', attributes()),
      look,
      turn,
      rooms: room ? [room] : [],
      d: this.path,
      joined: 1
    })
  }

  private room(reach: number): Room {
    const { points } = this
    const room = {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
      line:
        points.length === 2 && !this.hasCurves
          ? ([points[0], points[1]] as const)
          : null,
      reach
    }
    for (const { x, y } of points) {
      room.minX = Math.min(room.minX, x - reach)
      room.minY = Math.min(room.minY, y - reach)
      room.maxX = Math.max(room.maxX, x + reach)
      room.maxY = Math.max(room.maxY, y + reach)
    }
    return room
  }

  private text(
    text: string,
    x: number,
    y: number,
    look: Record<string, string | number>
  ): void {
    this.end()
    const { font, textAlign, textBaseline, direction, matrix } = this.state
    if (textAlign !== 'center')
      throw new TypeError('A vector picture only has centered text.')
    const point = this.at(x, y + this.baseline(font, textBaseline))
    const { a, b, c, d } = matrix
    const isPlain = a === 1 && b === 0 && c === 0 && d === 1
    const element = this.add('text', {
      ...look,
      'text-anchor': 'middle',
      ...(isPlain
        ? { x: short(point.x), y: short(point.y) }
        : {
            transform: `matrix(${a} ${b} ${c} ${d} ${short(point.x)} ${short(point.y)})`
          })
    }) as SVGTextElement
    element.style.font = font
    element.style.whiteSpace = 'pre'
    element.style.direction = direction === 'rtl' ? 'rtl' : 'ltr'
    element.textContent = text
  }

  /** How far the alphabetic baseline is below the one of the text. */
  private baseline(font: string, baseline: CanvasTextBaseline): number {
    if (baseline === 'alphabetic') return 0
    const key = `${baseline} ${font}`
    let below = this.baselines.get(key)
    if (below === undefined) {
      const { measure } = this
      measure.font = font
      measure.textBaseline = baseline
      const { alphabeticBaseline } = measure.measureText('x')
      if (alphabeticBaseline === undefined)
        throw new TypeError('This browser does not tell where a baseline is.')
      this.baselines.set(key, (below = -alphabeticBaseline))
    }
    return below
  }

  private add(
    type: string,
    attributes: Record<string, string | number>
  ): SVGElement {
    if (++this.elements > MAX_ELEMENTS)
      throw new RangeError('Too many elements for a vector picture.')
    const element = this.root.ownerDocument.createElementNS(SVG, type)
    for (const [name, value] of Object.entries(attributes))
      element.setAttribute(name, String(value))
    if (this.state.globalAlpha < 1)
      element.setAttribute('opacity', String(this.state.globalAlpha))
    this.root.append(element)
    return element as SVGElement
  }
}

function color(value: unknown): string {
  if (typeof value !== 'string')
    throw new TypeError('A vector picture only has plain colors.')
  return value
}

function overlap(a: Room, b: Room): boolean {
  if (a.minX > b.maxX || b.minX > a.maxX || a.minY > b.maxY || b.minY > a.maxY)
    return false
  if (!a.line || !b.line) return true
  const gap = a.reach + b.reach
  return !isBeside(a.line, b.line, gap) && !isBeside(b.line, a.line, gap)
}

/** Whether both ends of a line are on one side of another, away from it. */
function isBeside(
  [from, to]: readonly [Point, Point],
  other: readonly [Point, Point],
  gap: number
): boolean {
  const x = to.x - from.x,
    y = to.y - from.y
  const away = gap * Math.hypot(x, y)
  const [a, b] = other
  const first = x * (a.y - from.y) - y * (a.x - from.x),
    second = x * (b.y - from.y) - y * (b.x - from.x)
  return (first > away && second > away) || (first < -away && second < -away)
}

/** Undefined if the painter needs more than a vector picture can show. */
export function drawVectors(
  document: Document,
  measure: CanvasRenderingContext2D,
  paint: (context: CanvasRenderingContext2D) => void
): SVGSVGElement | undefined {
  const root = document.createElementNS(SVG, 'svg')
  // What a canvas shows for a color that it cannot read.
  root.setAttribute('fill', '#000')
  const context = new VectorContext(root, measure)
  measure.save()
  try {
    paint(context as unknown as CanvasRenderingContext2D)
    context.end()
    return root
  } catch {
    return undefined
  } finally {
    measure.restore()
  }
}
