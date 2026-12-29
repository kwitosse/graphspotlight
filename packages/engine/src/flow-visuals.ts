import type { Point } from '@graphspotlight/core'
import type {
  FlowArc,
  FlowBand,
  FlowLayout,
  FlowRibbon
} from '@graphspotlight/layouts'
import type {
  CanvasEdgeVisual,
  CanvasNodeVisual,
  CanvasVisualBounds,
  GraphSvgPathCommand,
  GraphSvgPrimitive,
  RenderEdge,
  RenderNode,
  RenderSnapshot,
  ViewportState
} from '@graphspotlight/renderer'
import { renderNodesByKey } from '@graphspotlight/renderer/internal'

export interface FlowVisualOptions<EdgeData = unknown> {
  /** The layout that arranges the graph, from `createSankeyLayout` or `createChordLayout`. */
  readonly layout: Pick<FlowLayout, 'getFlows' | 'getArcs'>
  /**
   * The color of the bands. `'source'` (default) and `'target'` take the fill of
   * that node, `'edge'` the line color of the edge.
   */
  readonly color?:
    'source' | 'target' | 'edge' | ((edge: RenderEdge<EdgeData>) => string)
  /** From 0 to 1. Active bands are stronger. Default 0.45. */
  readonly opacity?: number
}

/** Pass it on as `visuals`. `never` lets it fit graphs with any data. */
export interface FlowVisuals<EdgeData = unknown> {
  readonly node: (node: RenderNode) => CanvasNodeVisual<never, never> | null
  readonly edge: (
    edge: RenderEdge<EdgeData>,
    snapshot: RenderSnapshot<unknown, EdgeData>
  ) => CanvasEdgeVisual<never, never> | null
}

type Command = GraphSvgPathCommand
type Pair = readonly [along: number, across: number]

/** Control points of a quarter circle. */
const ROUND = 0.5523
const HALO_OPACITY = 0.24
/** How far from a band the pointer still hits it, in CSS pixels. */
const HIT_MARGIN = 3
/** Length of the tip that shows where a ribbon leads, in graph units. */
const TIP = 12
const OUTLINE = 1.5

/**
 * Draws the edges of a Sankey or chord diagram as bands that are as thick as
 * their amount, and the nodes of a chord diagram as parts of a ring. Edges
 * without an amount stay lines. The bands take part in picking, selection and
 * all exports. They show the last run of the layout and follow a dragged node.
 */
export function createFlowVisuals<EdgeData = unknown>(
  options: FlowVisualOptions<EdgeData>
): FlowVisuals<EdgeData> {
  const { layout, color = 'source', opacity = 0.45 } = options
  if (!(opacity >= 0 && opacity <= 1))
    throw new RangeError('opacity must be from 0 to 1.')
  const flowOf = byKey(() => layout.getFlows())
  const arcOf = byKey(() => layout.getArcs())
  const arcVisuals = new WeakMap<FlowArc, ReturnType<typeof arcVisual>>()
  const colorOf = (
    edge: RenderEdge<EdgeData>,
    { nodes }: Pick<RenderSnapshot, 'nodes'>
  ): string => {
    if (typeof color === 'function') return color(edge)
    if (color === 'edge') return edge.style.stroke
    const key = color === 'source' ? edge.sourceKey : edge.targetKey
    return renderNodesByKey(nodes).get(key)?.style.fill ?? edge.style.stroke
  }
  return Object.freeze<FlowVisuals<EdgeData>>({
    node(node) {
      const arc = arcOf(node.key)
      if (!arc) return null
      let visual = arcVisuals.get(arc)
      if (!visual) arcVisuals.set(arc, (visual = arcVisual(arc)))
      return visual
    },
    edge(edge, snapshot) {
      const flow = flowOf(edge.key)
      if (!flow) return null
      const { hoveredEdgeId, focusedEdgeId, ...state } = snapshot.interaction
      const { id } = edge
      const active =
        id === hoveredEdgeId ||
        id === focusedEdgeId ||
        state.selectedEdgeIds.includes(id) ||
        state.highlightedEdgeIds.includes(id)
      return flowVisual(
        flowOutline(flow, edge, snapshot.viewport),
        thickness(flow) * snapshot.viewport.zoom,
        () => colorOf(edge, snapshot),
        active ? opacity + (1 - opacity) * 0.5 : opacity,
        active
      )
    }
  })
}

/** Finds an item of the last run. */
function byKey<Item extends { readonly key: string }>(
  read: () => readonly Item[]
): (key: string) => Item | undefined {
  let items: readonly Item[] | undefined
  let known = new Map<string, Item>()
  return (key) => {
    const now = read()
    if (now !== items) {
      items = now
      known = new Map(now.map((item) => [item.key, item]))
    }
    return known.get(key)
  }
}

const thickness = (flow: FlowBand | FlowRibbon) =>
  flow.kind === 'band'
    ? flow.width
    : (flow.sourceAngles[1] - flow.sourceAngles[0]) * flow.radius

function flowVisual<N, E>(
  commands: readonly Command[],
  /** In CSS pixels. */
  width: number,
  color: () => string,
  opacity: number,
  active: boolean
): CanvasEdgeVisual<N, E> {
  let outline: readonly Point[] | undefined
  const paint = (edge: RenderEdge<E>): GraphSvgPrimitive[] => {
    const fill = color()
    const { stroke, haloWidth = 0 } = edge.style
    // Very thin bands stay one pixel wide.
    const extra = Math.max(0, 1 - width)
    const path = { type: 'path' as const, commands, fill: 'none' }
    return [
      ...(haloWidth > 0
        ? [
            {
              ...path,
              stroke,
              strokeWidth: haloWidth * 2,
              opacity: HALO_OPACITY
            }
          ]
        : []),
      {
        ...path,
        fill,
        stroke: extra > 0 ? fill : 'none',
        strokeWidth: extra,
        opacity
      },
      ...(active ? [{ ...path, stroke, strokeWidth: OUTLINE }] : [])
    ]
  }
  const visual: CanvasEdgeVisual<N, E> = {
    bounds: ({ edge }) =>
      boundsOf(commands, 2 + OUTLINE + (edge.style.haloWidth ?? 0)),
    draw: (context, { edge }) => paintPaths(context, paint(edge)),
    svg: ({ edge }) => paint(edge),
    hitTest(point) {
      outline ??= flatten(commands)
      // Where bands lie on each other, the thinner one is harder to hit.
      if (isInside(point, outline)) return Math.min(HIT_MARGIN, width / 1000)
      const distance = distanceTo(point, outline)
      return distance <= HIT_MARGIN && HIT_MARGIN + distance
    }
  }
  return { ...visual, simplified: visual }
}

function arcVisual(arc: FlowArc): CanvasNodeVisual {
  const { center, innerRadius, outerRadius, startAngle, endAngle } = arc
  const point = (angle: number, radius: number) => polar(center, angle, radius)
  const start = point(startAngle, outerRadius)
  const back = point(endAngle, innerRadius)
  const commands: Command[] = [
    ['M', start.x, start.y],
    ...turnAround(center, outerRadius, startAngle, endAngle),
    ['L', back.x, back.y],
    ...turnAround(center, innerRadius, endAngle, startAngle),
    ['Z']
  ]
  const bounds = boundsOf(commands, 12)
  let outline: readonly Point[] | undefined
  const paint: NonNullable<CanvasNodeVisual['svg']> = ({
    node: { style },
    snapshot
  }) => {
    const { zoom } = snapshot.viewport
    const { fill, stroke, strokeWidth, haloWidth = 0 } = style
    const path = { type: 'path' as const, commands, fill: 'none' }
    return [
      ...(haloWidth > 0
        ? [
            {
              ...path,
              stroke,
              strokeWidth: (haloWidth * 2) / zoom,
              opacity: HALO_OPACITY
            }
          ]
        : []),
      { ...path, fill, stroke, strokeWidth: strokeWidth / zoom }
    ]
  }
  const visual: CanvasNodeVisual = {
    measuredBody: 'replace',
    bounds: () => bounds,
    draw: (context, visual) => paintPaths(context, paint(visual)),
    svg: paint,
    hitTest: (at) => isInside(at, (outline ??= flatten(commands)))
  }
  return Object.freeze({ ...visual, simplified: visual })
}

/** The border of a band on screen. */
function flowOutline(
  flow: FlowBand | FlowRibbon,
  { sourcePoint, targetPoint }: Pick<RenderEdge, 'sourcePoint' | 'targetPoint'>,
  { center, zoom, width, height }: ViewportState
): Command[] {
  // The ends stay at their nodes while these move.
  const source = {
    x: sourcePoint.x - flow.source.x,
    y: sourcePoint.y - flow.source.y
  }
  const target = {
    x: targetPoint.x - flow.target.x,
    y: targetPoint.y - flow.target.y
  }
  const commands =
    flow.kind === 'band'
      ? bandOutline(flow, source, target)
      : ribbonOutline(flow, source, target)
  const moveX = width / 2 - center.x * zoom
  const moveY = height / 2 - center.y * zoom
  return commands.map(
    ([type, ...values]) =>
      [
        type,
        ...values.map(
          (value, index) => value * zoom + (index % 2 === 0 ? moveX : moveY)
        )
      ] as unknown as Command
  )
}

function bandOutline(
  { points, vertical, width, turnRadius }: FlowBand,
  source: Point,
  target: Point
): Command[] {
  const pair = ({ x, y }: Point): Pair => (vertical ? [y, x] : [x, y])
  const flat = points.map(pair)
  const last = flat.length - 1
  const isTurn = (index: number) =>
    index > 0 && index <= last && flat[index]![0] === flat[index - 1]![0]
  // A turn belongs to its node. Points between bars stay where they are.
  const line = flat.map(([along, across], index): Pair => {
    const nearSource = index <= last / 2
    if (index > 0 && index < last && !isTurn(index) && !isTurn(index + 1))
      return [along, across]
    const [moveAlong, moveAcross] = pair(nearSource ? source : target)
    const turned = index > 0 && index < last
    return [
      along + moveAlong,
      // The lane between two turns stays level.
      turned && (nearSource ? isTurn(index) : isTurn(index + 1))
        ? across
        : across + moveAcross
    ]
  })
  const half = width / 2
  const turns = flat.filter((_, index) => isTurn(index)).length
  const put = (...values: number[]) =>
    vertical ? values.map((_, index) => values[index ^ 1]!) : values
  const commands: Command[] = []
  const side = (line: readonly Pair[], sign: number) => {
    let offset = half * sign
    const [x, y] = line[0]!
    commands.push([
      commands.length === 0 ? 'M' : 'L',
      ...put(x, y + offset)
    ] as unknown as Command)
    const curve = (...values: number[]) =>
      commands.push(['C', ...put(...values)] as unknown as Command)
    for (let index = 1; index < line.length; index++) {
      const [x0, y0] = line[index - 1]!
      const [x1, y1] = line[index]!
      if (x0 !== x1) {
        const middle = (x0 + x1) / 2
        curve(middle, y0 + offset, middle, y1 + offset, x1, y1 + offset)
        continue
      }
      const heading = Math.sign(x0 - (line[index - 2]?.[0] ?? x0)) || 1
      const way = Math.sign(y1 - y0) || 1
      const radius = Math.min(turnRadius, Math.abs(y1 - y0) / 2)
      const reach = Math.max(0, radius - way * offset)
      const out = x0 + heading * reach
      const bend = x0 + heading * reach * ROUND
      const first = y0 + way * radius
      const second = y1 - way * radius
      const round = way * reach * (1 - ROUND)
      curve(
        bend,
        first - way * reach,
        out,
        first - way * reach + round,
        out,
        first
      )
      commands.push(['L', ...put(out, second)] as unknown as Command)
      curve(
        out,
        second + way * reach - round,
        bend,
        second + way * reach,
        x0,
        second + way * reach
      )
      offset = -offset
    }
  }
  side(line, -1)
  side([...line].reverse(), turns % 2 === 0 ? 1 : -1)
  commands.push(['Z'])
  return commands
}

function ribbonOutline(
  { center, radius, sourceAngles, targetAngles, source, target }: FlowRibbon,
  moveSource: Point,
  moveTarget: Point
): Command[] {
  const [a0, a1] = sourceAngles
  const [b0, b1] = targetAngles
  const from = { x: center.x + moveSource.x, y: center.y + moveSource.y }
  const start = polar(from, a0, radius)
  const commands: Command[] = [
    ['M', start.x, start.y],
    ...turnAround(from, radius, a0, a1)
  ]
  const through = ({ x, y }: Point): Command => ['Q', center.x, center.y, x, y]
  if (source.x !== target.x || source.y !== target.y) {
    const to = { x: center.x + moveTarget.x, y: center.y + moveTarget.y }
    // The tip says which way the amount goes.
    const base = radius - Math.min(TIP, radius / 4)
    const tip = polar(to, (b0 + b1) / 2, radius)
    const other = polar(to, b1, base)
    commands.push(
      through(polar(to, b0, base)),
      ['L', tip.x, tip.y],
      ['L', other.x, other.y]
    )
  }
  commands.push(through(start), ['Z'])
  return commands
}

const polar = ({ x, y }: Point, angle: number, radius: number): Point => ({
  x: x + Math.cos(angle) * radius,
  y: y + Math.sin(angle) * radius
})

/** A part of a circle from its current point, as curves. */
function turnAround(
  center: Point,
  radius: number,
  from: number,
  to: number
): Command[] {
  const pieces = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)))
  const step = (to - from) / pieces
  const handle = (4 / 3) * Math.tan(step / 4) * radius
  return Array.from({ length: pieces }, (_, index): Command => {
    const start = from + step * index
    const end = index === pieces - 1 ? to : start + step
    const a = polar(center, start, radius)
    const b = polar(center, end, radius)
    return [
      'C',
      a.x - Math.sin(start) * handle,
      a.y + Math.cos(start) * handle,
      b.x + Math.sin(end) * handle,
      b.y - Math.cos(end) * handle,
      b.x,
      b.y
    ]
  })
}

function paintPaths(
  context: CanvasRenderingContext2D,
  paths: readonly GraphSvgPrimitive[]
): void {
  const opacity = context.globalAlpha
  context.lineJoin = 'round'
  for (const path of paths) {
    if (path.type !== 'path') continue
    context.beginPath()
    for (const [type, ...values] of path.commands) {
      const [a, b, c, d, e, f] = values as number[]
      if (type === 'M') context.moveTo(a!, b!)
      else if (type === 'L') context.lineTo(a!, b!)
      else if (type === 'Q') context.quadraticCurveTo(a!, b!, c!, d!)
      else if (type === 'C') context.bezierCurveTo(a!, b!, c!, d!, e!, f!)
      else context.closePath()
    }
    context.globalAlpha = opacity * (path.opacity ?? 1)
    if (path.fill && path.fill !== 'none') {
      context.fillStyle = path.fill
      context.fill()
    }
    if (!path.strokeWidth || !path.stroke || path.stroke === 'none') continue
    context.strokeStyle = path.stroke
    context.lineWidth = path.strokeWidth
    context.stroke()
  }
  context.globalAlpha = opacity
}

/** Curves stay inside of their control points. */
function boundsOf(
  commands: readonly Command[],
  margin: number
): CanvasVisualBounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [, ...values] of commands)
    for (let index = 0; index < values.length; index += 2) {
      minX = Math.min(minX, values[index]!)
      maxX = Math.max(maxX, values[index]!)
      minY = Math.min(minY, values[index + 1]!)
      maxY = Math.max(maxY, values[index + 1]!)
    }
  return {
    minX: minX - margin,
    minY: minY - margin,
    maxX: maxX + margin,
    maxY: maxY + margin
  }
}

const FLAT_STEPS = 16

function flatten(commands: readonly Command[]): readonly Point[] {
  const points: Point[] = []
  for (const [type, ...values] of commands) {
    const [a, b, c, d, e, f] = values as number[]
    const last = points[points.length - 1]
    if (type === 'M' || type === 'L') points.push({ x: a!, y: b! })
    else if (last && (type === 'C' || type === 'Q'))
      for (let step = 1; step <= FLAT_STEPS; step++) {
        const t = step / FLAT_STEPS
        const u = 1 - t
        points.push(
          type === 'Q'
            ? {
                x: u * u * last.x + 2 * u * t * a! + t * t * c!,
                y: u * u * last.y + 2 * u * t * b! + t * t * d!
              }
            : {
                x:
                  u ** 3 * last.x +
                  3 * u * u * t * a! +
                  3 * u * t * t * c! +
                  t ** 3 * e!,
                y:
                  u ** 3 * last.y +
                  3 * u * u * t * b! +
                  3 * u * t * t * d! +
                  t ** 3 * f!
              }
        )
      }
  }
  return points
}

/** Every turn around the point counts, so an outline may cross itself. */
function isInside({ x, y }: Point, outline: readonly Point[]): boolean {
  let turns = 0
  outline.forEach((b, index) => {
    const a = outline[index === 0 ? outline.length - 1 : index - 1]!
    if (a.y <= y === b.y <= y) return
    if (a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x) > x)
      turns += b.y > a.y ? 1 : -1
  })
  return turns !== 0
}

function distanceTo({ x, y }: Point, outline: readonly Point[]): number {
  let least = Infinity
  outline.forEach((b, index) => {
    const a = outline[index === 0 ? outline.length - 1 : index - 1]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const square = dx * dx + dy * dy
    const share = square
      ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / square))
      : 0
    least = Math.min(
      least,
      Math.hypot(x - a.x - dx * share, y - a.y - dy * share)
    )
  })
  return least
}
