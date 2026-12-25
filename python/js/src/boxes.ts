import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  GRAPHORA_STYLE_ATTRIBUTE,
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
    lines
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

export const boxAttributes = ({ width, height }: Boxes) => ({
  [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height },
  [GRAPHORA_STYLE_ATTRIBUTE]: { shape: 'rounded-rect' }
})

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
    hitTest: () => true
  }
}

/** The color as a light tint, so that text on it stays readable. */
export function tint(color: string, surface: string, share: number): string {
  const read = (hex: string) =>
    [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
  const back = read(surface)
  return `#${read(color)
    .map((value, index) =>
      Math.round(value * share + back[index]! * (1 - share))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}
