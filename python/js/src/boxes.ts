import type { GraphAttributes } from '@graphspotlight/core'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  GRAPHORA_STYLE_ATTRIBUTE,
  type BuiltInNodeShape,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import type { EdgeData, GraphData, NodeData } from './model'

const FONT = '500 13px system-ui, sans-serif'
const LINE = 17
const PADDING = { x: 14, y: 10 }
const WIDTH = { min: 84, text: 150 }

/** All boxes of a graph have the same size, so that rows and columns align. */
export interface Boxes {
  readonly width: number
  readonly height: number
  readonly lines: ReadonlyMap<string, readonly string[]>
  /** A diamond cannot stretch, so each one is as large as its own name needs. */
  readonly diamonds: ReadonlyMap<string, number>
}

export function measureBoxes({ nodes }: GraphData): Boxes {
  const context = document.createElement('canvas').getContext('2d')!
  context.font = FONT
  const measure = (text: string) => context.measureText(text).width
  const lines = new Map(
    nodes.map(({ id, label }) => [id, wrap(label, measure)] as const)
  )
  const all = [...lines.values()]
  const widest = Math.max(0, ...all.flat().map(measure))
  return {
    width: Math.ceil(Math.max(WIDTH.min, widest + 2 * PADDING.x)),
    height:
      Math.max(1, ...all.map(({ length }) => length)) * LINE + 2 * PADDING.y,
    lines,
    diamonds: new Map(
      nodes
        .filter(({ shape }) => shape === 'diamond')
        .map(({ id }) => {
          const own = lines.get(id)!
          const room = Math.max(...own.map(measure)) + own.length * LINE
          return [id, Math.ceil(room / 2 + PADDING.y)]
        })
    )
  }
}

/** One or two lines. What does not fit ends with an ellipsis. */
function wrap(text: string, measure: (text: string) => number): string[] {
  const fits = (line: string) => measure(line) <= WIDTH.text
  if (fits(text)) return [text]
  const words = text.split(/\s+/)
  let first = ''
  while (words.length > 0) {
    const longer = `${first} ${words[0]}`.trim()
    if (!fits(longer)) break
    first = longer
    words.shift()
  }
  let rest = words.join(' ')
  if (!fits(rest)) {
    while (rest && !fits(`${rest}…`)) rest = rest.slice(0, -1)
    rest = `${rest.trimEnd()}…`
  }
  return first ? [first, rest] : [rest]
}

/** Outlines with less room for a name in their corners are larger. */
const ROOM: Partial<Record<BuiltInNodeShape, readonly [number, number]>> = {
  square: [1, 1],
  'rounded-rect': [1, 1],
  pill: [1.1, 1],
  hexagon: [1.25, 1.1],
  octagon: [1.15, 1.2],
  ellipse: [1.25, 1.3],
  circle: [1.25, 1.3]
}

export function boxAttributes(
  { width, height }: Pick<Boxes, 'width' | 'height'>,
  wanted: BuiltInNodeShape = 'rounded-rect',
  diamond?: number
): GraphAttributes {
  if (diamond)
    return { [GRAPHORA_STYLE_ATTRIBUTE]: { shape: wanted, radius: diamond } }
  const shape = ROOM[wanted] ? wanted : 'rounded-rect'
  const [x, y] = ROOM[shape]!
  return {
    [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: width * x, height: height * y },
    [GRAPHORA_STYLE_ATTRIBUTE]: {
      shape: shape === 'circle' ? 'ellipse' : shape
    }
  }
}

export function createBoxText(
  boxes: () => Boxes | undefined,
  color: () => string
): CanvasNodeVisual<NodeData, EdgeData> {
  return {
    bounds() {
      const { width, height } = boxes()!
      return {
        minX: -width / 2,
        minY: -height / 2,
        maxX: width / 2,
        maxY: height / 2
      }
    },
    draw(context, { node }) {
      const lines = boxes()?.lines.get(node.key) ?? []
      context.font = FONT
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = color()
      lines.forEach((line, index) =>
        context.fillText(line, 0, (index - (lines.length - 1) / 2) * LINE)
      )
    },
    // The shape of the node goes below the name, in the colors of its style.
    body: () => ({}),
    hitTest: () => true
  }
}
