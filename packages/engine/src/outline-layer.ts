import type { GraphId } from '@graphspotlight/core'
import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphSvgPathCommand,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import {
  smoothRings,
  textDirection,
  traceSmoothRings
} from '@graphspotlight/renderer/internal'

import {
  groupTint,
  namePaper,
  normalizeGroupStyle,
  type GraphGroupStyle
} from './group-style.js'
import { outlineRings, type OutlineBox } from './outline-shape.js'

/** A set of nodes with a line around it. Sets can overlap. */
export interface GraphOutline {
  readonly id: string
  /** Hidden and missing nodes are left out. */
  readonly nodeIds: readonly GraphId[]
  /** A name on top of the line. */
  readonly label?: string
  readonly style?: GraphGroupStyle
}

export interface OutlineLayerOptions {
  readonly id?: string
  /**
   * The sets to draw. A function is read for every frame, so return the same
   * array until something changes.
   */
  readonly outlines: readonly GraphOutline[] | (() => readonly GraphOutline[])
  /** Room between the nodes and the line in graph units. Defaults to 18. */
  readonly padding?: number
}

const COLOR = '#5078c8'
const LABEL_ROOM = 4
const LABEL_PADDING = 6

interface OutlineShape {
  readonly outline: GraphOutline
  readonly path: readonly GraphSvgPathCommand[]
  readonly opacity: number
  /** The highest point, where the name stands. */
  readonly peak: { readonly x: number; readonly y: number }
  readonly bounds: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
}

/**
 * Creates a layer that draws a smooth line around any set of nodes. The line
 * bends around nodes that are not in the set and follows nodes that move. Add
 * it with `renderer.addLayer()`.
 */
export function createOutlineLayer<N = unknown, E = unknown>(
  options: OutlineLayerOptions
): CanvasGraphLayer<N, E> {
  const { padding = 18 } = options
  if (!(padding > 0 && padding < Infinity))
    throw new RangeError('Outline padding must be finite and positive.')
  const given = options.outlines
  const read = typeof given === 'function' ? given : () => given
  let cache:
    | {
        readonly nodes: unknown
        readonly outlines: unknown
        readonly shapes: readonly OutlineShape[]
      }
    | undefined
  const shapesOf = ({
    snapshot
  }: Pick<GraphLayerContext<N, E>, 'snapshot'>) => {
    const outlines = read()
    const { nodes } = snapshot
    if (cache?.nodes !== nodes || cache.outlines !== outlines)
      cache = {
        nodes,
        outlines,
        shapes: createShapes(snapshot, outlines, padding)
      }
    return cache.shapes
  }
  return {
    id: options.id ?? 'node-outlines',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    bounds: (layer) =>
      shapesOf(layer).map(({ bounds, outline }) => ({
        ...bounds,
        ...(outline.label && {
          margin: { top: look(outline.style).fontSize / 2 + LABEL_ROOM }
        })
      })),
    svg(layer) {
      const { zoom } = layer.viewport
      const { theme } = layer.snapshot
      return shapesOf(layer).flatMap((shape): GraphSvgPrimitive[] => {
        const { path, opacity, peak, outline } = shape
        const { strokeWidth, strokeDash, ...style } = look(outline.style)
        const line: GraphSvgPrimitive = {
          type: 'path',
          commands: path,
          fill: style.fill,
          stroke: style.stroke,
          strokeWidth: strokeWidth / zoom,
          ...(strokeDash.length > 0 && {
            strokeDash: strokeDash.map((length) => length / zoom)
          }),
          fillRule: 'evenodd',
          opacity
        }
        const { label } = outline
        if (!label) return [line]
        const fontSize = style.fontSize / zoom
        const width =
          label.length * fontSize * 0.62 + (2 * LABEL_PADDING) / zoom
        const height = fontSize + LABEL_ROOM / zoom
        return [
          line,
          {
            type: 'rect',
            x: peak.x - width / 2,
            y: peak.y - height / 2,
            width,
            height,
            rx: height / 2,
            fill: namePaper(theme),
            opacity: (1 + opacity) / 2
          },
          {
            type: 'text',
            text: label,
            x: peak.x,
            y: peak.y + fontSize * 0.36,
            fontSize,
            fontFamily: theme.label.fontFamily,
            fontWeight: style.fontWeight,
            direction: textDirection(label),
            textAnchor: 'middle',
            fill: style.labelColor ?? theme.label.fill,
            opacity: (1 + opacity) / 2
          }
        ]
      })
    },
    draw(context, layer) {
      const { zoom } = layer.viewport
      const { theme } = layer.snapshot
      const alpha = context.globalAlpha
      for (const { path, opacity, peak, outline } of shapesOf(layer)) {
        const { strokeWidth, strokeDash, ...style } = look(outline.style)
        context.globalAlpha = alpha * opacity
        context.beginPath()
        traceSmoothRings(context, path)
        context.fillStyle = style.fill
        context.fill('evenodd')
        if (strokeWidth > 0) {
          context.strokeStyle = style.stroke
          context.lineWidth = strokeWidth / zoom
          context.setLineDash(strokeDash.map((length) => length / zoom))
          context.stroke()
          context.setLineDash([])
        }
        const { label } = outline
        if (!label) continue
        const fontSize = style.fontSize / zoom
        const height = fontSize + LABEL_ROOM / zoom
        context.globalAlpha = (alpha * (1 + opacity)) / 2
        context.font = `${style.fontWeight} ${fontSize}px ${theme.label.fontFamily}`
        context.direction = textDirection(label)
        context.textAlign = 'center'
        context.textBaseline = 'alphabetic'
        const width =
          context.measureText(label).width + (2 * LABEL_PADDING) / zoom
        context.fillStyle = namePaper(theme)
        context.beginPath()
        context.roundRect(
          peak.x - width / 2,
          peak.y - height / 2,
          width,
          height,
          height / 2
        )
        context.fill()
        context.fillStyle = style.labelColor ?? theme.label.fill
        context.fillText(label, peak.x, peak.y + fontSize * 0.36)
      }
      context.globalAlpha = alpha
    }
  }
}

function look(style: GraphGroupStyle = {}) {
  const { color = COLOR, label } = style
  return {
    fill: style.fill ?? groupTint(color, 0.12)!,
    stroke: style.stroke ?? groupTint(color, 0.7)!,
    strokeWidth: style.strokeWidth ?? 1.5,
    strokeDash: style.strokeDash ?? [],
    labelColor: label?.color,
    fontSize: label?.fontSize ?? 12,
    fontWeight: label?.fontWeight ?? 600
  }
}

function createShapes<N, E>(
  { nodes }: GraphLayerContext<N, E>['snapshot'],
  outlines: readonly GraphOutline[],
  padding: number
): readonly OutlineShape[] {
  const boxes = new Map<string, { box: OutlineBox; opacity: number }>()
  for (const { key, position, size, style, needsLayout } of nodes)
    if (style.visible && style.opacity > 0 && !needsLayout)
      boxes.set(key, {
        box: {
          ...position,
          halfWidth: size.width / 2,
          halfHeight: size.height / 2
        },
        opacity: Math.min(1, style.opacity)
      })
  return outlines.flatMap((outline): OutlineShape[] => {
    const { style } = outline
    if (style) normalizeGroupStyle(style)
    const keys = new Set(outline.nodeIds.map(String))
    const members: OutlineBox[] = []
    const others: OutlineBox[] = []
    let opacity = 0
    for (const [key, node] of boxes)
      if (keys.has(key)) {
        members.push(node.box)
        opacity = Math.max(opacity, node.opacity)
      } else others.push(node.box)
    const rings = outlineRings(members, others, padding)
    if (rings.length === 0) return []
    let [left, right, bottom] = [Infinity, -Infinity, -Infinity]
    let peak = { x: 0, y: Infinity }
    for (const ring of rings)
      for (const [x, y] of ring) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
        if (y < peak.y) peak = { x, y }
      }
    // The top of a line is often flat. The name goes to the middle of that part.
    const flat = rings
      .flat()
      .filter(([, y]) => y - peak.y < 0.5)
      .map(([x]) => x)
    peak = { x: (Math.min(...flat) + Math.max(...flat)) / 2, y: peak.y }
    return [
      {
        outline,
        path: smoothRings(rings),
        opacity,
        peak,
        bounds: {
          x: left,
          y: peak.y,
          width: right - left,
          height: bottom - peak.y
        }
      }
    ]
  })
}
