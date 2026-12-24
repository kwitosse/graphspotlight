import type { GraphAttributes, Point } from '@graphspotlight/core'
import type { Notices, Owner } from './shared.js'

export const YED_NS = 'http://www.yworks.com/xml/graphml'

/** Style attribute read by the renderer. Named here to keep Core the only dependency. */
const STYLE_ATTRIBUTE = 'graphora:style'
const SIZE_ATTRIBUTE = 'graphora:nodeSize'

const shapes: Readonly<Record<string, string>> = {
  rectangle: 'square',
  roundrectangle: 'rounded-rect',
  ellipse: 'ellipse',
  triangle: 'triangle',
  hexagon: 'hexagon',
  octagon: 'octagon'
}

export interface YedVisuals {
  label?: string
  position?: Point
  attributes?: GraphAttributes
}

/**
 * Reads the parts of one yEd graphics block that a raw graph can hold: label,
 * center, size, shape, fill and line. Everything else becomes a notice.
 */
export class YedGraphics {
  private readonly path: string[] = []
  private readonly style: GraphAttributes = {}
  private size: GraphAttributes | undefined
  private position: Point | undefined
  private label: string | undefined
  private text: string[] | undefined

  constructor(
    private readonly domain: 'node' | 'edge',
    private readonly owner: Owner,
    private readonly notices: Notices
  ) {}

  open(name: string, attributes: ReadonlyMap<string, string>): void {
    this.path.push(name)
    if (this.path.length === 1) {
      if (name !== (this.domain === 'node' ? 'ShapeNode' : 'PolyLineEdge'))
        this.skip(`yEd ${name} is read as a plain ${this.domain}.`)
      return
    }
    const parent = this.path[1]!
    if (this.path.length > 2) {
      if (this.path.length === 3)
        this.skip(`Skipped yEd <${name}> in <${parent}>.`)
      return
    }
    const get = (key: string) => attributes.get(key)
    if (this.domain === 'node' && name === 'Geometry') this.geometry(get)
    else if (this.domain === 'node' && name === 'Fill') {
      this.color('fill', get, name)
      if (get('color2') !== undefined)
        this.skip('Skipped yEd gradient colors; the first color is kept.')
    } else if (this.domain === 'node' && name === 'BorderStyle')
      this.line(get, name)
    else if (this.domain === 'edge' && name === 'LineStyle')
      this.line(get, name)
    else if (this.domain === 'node' && name === 'Shape') {
      const type = get('type') ?? ''
      if (Object.hasOwn(shapes, type)) this.style.shape = shapes[type]!
      else this.skip(`Skipped yEd shape ${JSON.stringify(type)}.`)
    } else if (name === (this.domain === 'node' ? 'NodeLabel' : 'EdgeLabel')) {
      if (this.label === undefined) this.text = []
      else this.skip(`Skipped additional yEd ${this.domain} labels.`)
      if (attributes.size)
        this.skip(`Skipped yEd ${this.domain} label placement, font and color.`)
    } else this.skip(`Skipped yEd <${name}>.`)
  }

  /** Label text sits directly in the label element, next to layout elements. */
  characters(value: string): void {
    if (this.path.length === 2) this.text?.push(value)
  }

  close(): void {
    if (this.path.pop() && this.path.length === 1 && this.text) {
      this.label = this.text.join('').trim() || undefined
      this.text = undefined
    }
  }

  result(): YedVisuals {
    const attributes: GraphAttributes = {
      ...(this.size === undefined ? {} : { [SIZE_ATTRIBUTE]: this.size }),
      ...(Object.keys(this.style).length
        ? { [STYLE_ATTRIBUTE]: Object.freeze(this.style) }
        : {})
    }
    return {
      ...(this.label === undefined ? {} : { label: this.label }),
      ...(this.position === undefined ? {} : { position: this.position }),
      ...(Object.keys(attributes).length
        ? { attributes: Object.freeze(attributes) }
        : {})
    }
  }

  private skip(message: string): void {
    this.notices.add('GRAPHML_UNSUPPORTED', message, this.owner)
  }

  /** yEd stores the top left corner, a raw graph the center. Y points down in both. */
  private geometry(get: (key: string) => string | undefined): void {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) =>
      finite(get(key))
    )
    const sized =
      width !== undefined && height !== undefined && width > 0 && height > 0
    if (sized) this.size = Object.freeze({ width, height })
    if (x === undefined || y === undefined || !sized) {
      this.skip('Skipped incomplete yEd geometry.')
      return
    }
    const center = { x: x + width / 2, y: y + height / 2 }
    if (Number.isFinite(center.x) && Number.isFinite(center.y))
      this.position = Object.freeze(center)
  }

  private color(
    key: 'fill' | 'stroke',
    get: (key: string) => string | undefined,
    name: string
  ): boolean {
    const value = get('color')
    if (
      value !== undefined &&
      get('transparent') !== 'true' &&
      /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)
    ) {
      this.style[key] = value
      return true
    }
    this.skip(`Skipped a yEd <${name}> without a visible color.`)
    return false
  }

  private line(get: (key: string) => string | undefined, name: string): void {
    const width = finite(get('width'))
    if (this.color('stroke', get, name) && width !== undefined && width >= 0)
      this.style.strokeWidth = width
    const type = get('type')
    if (type !== undefined && type !== 'line')
      this.skip(`Skipped yEd line type ${JSON.stringify(type)}.`)
  }
}

function finite(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}
