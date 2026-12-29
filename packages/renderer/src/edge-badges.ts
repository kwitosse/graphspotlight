import type {
  NodeBadge,
  RenderEdge,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import { createEdgeShaper } from './edge-geometry.js'
import { samplePath } from './label-placement.js'
import type { CanvasGraphLayer } from './layers.js'
import {
  badgeBounds,
  CanvasDecorations,
  decorateNode,
  ICON_LINES_GRID,
  ICON_LINE_WIDTH,
  normalizeNodeBadges,
  TEXT_BASELINE,
  type DecorationTarget
} from './node-decorations.js'
import { ICON_GRID, resolveNodeIcon } from './node-icons.js'
import type {
  GraphSvgPathCommand,
  GraphSvgPrimitive
} from './svg-primitives.js'
import type { ScreenPoint } from './viewport.js'

/** A badge as on a node, without a corner. */
export type EdgeBadge = Omit<NodeBadge, 'position'>

export interface EdgeBadgesOptions<EdgeData = unknown> {
  /** The badges of an edge, next to each other. Nothing draws none. */
  readonly badges: (
    edge: RenderEdge<EdgeData>
  ) => readonly EdgeBadge[] | null | undefined
  /**
   * Where along the edge, from 0 at its source to 1 at its target. Defaults to
   * the middle, and to 0.25 when the edge has a label, which sits in the middle.
   */
  readonly at?: number | ((edge: RenderEdge<EdgeData>) => number)
  /** Height in graph units of badges without their own `size`. Defaults to 16. */
  readonly size?: number
  /** Defaults to `edge-badges`. A second layer needs another one. */
  readonly id?: string
}

/** The point at a part of the length of a path. */
function pointAt(points: readonly ScreenPoint[], part: number): ScreenPoint {
  const lengths = points
    .slice(1)
    .map(({ x, y }, index) =>
      Math.hypot(x - points[index].x, y - points[index].y)
    )
  let rest = lengths.reduce((sum, length) => sum + length, 0) * part
  for (const [index, length] of lengths.entries()) {
    if (rest <= length && length > 0) {
      const [from, to] = [points[index], points[index + 1]]
      return {
        x: from.x + ((to.x - from.x) * rest) / length,
        y: from.y + ((to.y - from.y) * rest) / length
      }
    }
    rest -= length
  }
  return points.at(-1)!
}

/** Writes the same marks as the Canvas for the SVG and the PDF. */
class SvgMarks implements DecorationTarget {
  readonly marks: GraphSvgPrimitive[] = []
  opacity = 1
  constructor(private readonly fontFamily: string) {}

  icon(icon: string, x: number, y: number, size: number, color: string): void {
    const shape = resolveNodeIcon(icon)!
    const { opacity } = this
    if (shape.kind === 'path') {
      const scale = size / ICON_GRID
      const left = x - size / 2
      const top = y - size / 2
      this.marks.push({
        type: 'path',
        commands: shape.commands.map((command) =>
          placeCommand(command, left, top, scale)
        ),
        fill: color,
        opacity
      })
      return
    }
    const scale = size / ICON_LINES_GRID
    for (const line of shape.lines)
      this.marks.push({
        type: 'polyline',
        points: line.map(([px, py]) => [x + px * scale, y + py * scale]),
        fill: 'none',
        stroke: color,
        strokeWidth: ICON_LINE_WIDTH * scale,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        opacity
      })
  }

  badge(
    { x, y, width, height }: Parameters<DecorationTarget['badge']>[0],
    color: string,
    ring: string,
    ringWidth: number
  ): void {
    const { opacity } = this
    for (const [grow, fill] of [
      [ringWidth, ring],
      [0, color]
    ] as const)
      this.marks.push({
        type: 'rect',
        x: x - grow,
        y: y - grow,
        width: width + 2 * grow,
        height: height + 2 * grow,
        rx: height / 2 + grow,
        fill,
        opacity
      })
  }

  text(
    text: string,
    x: number,
    y: number,
    size: number,
    _maxWidth: number,
    color: string
  ): void {
    this.marks.push({
      type: 'text',
      x,
      y: y + size * TEXT_BASELINE,
      text,
      fontSize: size,
      fontFamily: this.fontFamily,
      fontWeight: 600,
      textAnchor: 'middle',
      fill: color,
      opacity: this.opacity
    })
  }
}

function placeCommand(
  command: GraphSvgPathCommand,
  left: number,
  top: number,
  scale: number
): GraphSvgPathCommand {
  const [name, ...values] = command
  if (command[0] === 'A') {
    const [, rx, ry, turn, large, sweep, x, y] = command
    return [
      'A',
      rx * scale,
      ry * scale,
      turn,
      large,
      sweep,
      left + x * scale,
      top + y * scale
    ]
  }
  return [
    name,
    ...values.map((value, index) => (index % 2 ? top : left) + value * scale)
  ] as unknown as GraphSvgPathCommand
}

/**
 * A layer with badges on edges, for example a warning or the number of messages.
 * They look like the badges of nodes, grow with the zoom, lie below the labels
 * and are part of every export. Add it with `renderer.addLayer()`.
 */
export function createEdgeBadges<NodeData = unknown, EdgeData = unknown>({
  badges,
  at,
  size = 16,
  id = 'edge-badges'
}: EdgeBadgesOptions<EdgeData>): CanvasGraphLayer<NodeData, EdgeData> {
  if (!(size > 0 && Number.isFinite(size)))
    throw new RangeError('The size of edge badges must be more than 0.')

  function paint(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    targetFor: (opacity: number) => DecorationTarget
  ): void {
    const { viewport, theme, edges } = snapshot
    const marked = new Map<number, readonly NodeBadge[]>()
    const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
    for (let place = 0; place < edges.length; place++) {
      const edge = edgeAt(place)
      if (!edge.style.visible || !(edge.style.opacity > 0)) continue
      const wanted = badges(edge)
      const found = wanted?.length ? normalizeNodeBadges(wanted) : undefined
      if (found?.length)
        marked.set(
          place,
          found.map((badge) => ({
            ...badge,
            position: 'bottom-right',
            size: badge.size ?? size
          }))
        )
    }
    for (const [place, list] of marked) {
      const edge = edgeAt(place)
      const part =
        (typeof at === 'function' ? at(edge) : at) ?? (edge.label ? 0.25 : 0.5)
      if (!(part >= 0 && part <= 1))
        throw new RangeError('The place of an edge badge must be from 0 to 1.')
      const point = pointAt(samplePath(shapeAt(place)), part)
      // Badges line up at the corner of a node. This one is only a point.
      const anchor = {
        id: edge.id,
        key: edge.key,
        position: { x: 0, y: 0 },
        radius: 0,
        size: { width: 0, height: 0 },
        attributes: {},
        needsLayout: false,
        style: { shape: 'circle', badges: list }
      } as unknown as RenderNode
      const box = badgeBounds(anchor)
      if (!box) continue
      const { zoom, width, height } = viewport
      const x = point.x - ((box.minX + box.maxX) / 2) * zoom
      const y = point.y - ((box.minY + box.maxY) / 2) * zoom
      if (
        x + box.maxX * zoom < 0 ||
        y + box.maxY * zoom < 0 ||
        x + box.minX * zoom > width ||
        y + box.minY * zoom > height
      )
        continue
      decorateNode(
        targetFor(Math.min(1, edge.style.opacity)),
        anchor,
        { x, y },
        zoom,
        theme.backgroundColor,
        false
      )
    }
  }

  return {
    id,
    type: 'canvas',
    fitsMaps: true,
    order: 'decoration',
    coordinates: 'screen',
    draw(context, { snapshot }) {
      const target = new CanvasDecorations(
        context,
        snapshot.theme.label.fontFamily
      )
      context.save()
      paint(snapshot, (opacity) => {
        context.globalAlpha = opacity
        return target
      })
      context.restore()
    },
    svg({ snapshot }) {
      const target = new SvgMarks(snapshot.theme.label.fontFamily)
      paint(snapshot, (opacity) => {
        target.opacity = opacity
        return target
      })
      return target.marks
    }
  }
}
