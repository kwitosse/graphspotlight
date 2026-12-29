import type { Point } from '@graphspotlight/core'
import type {
  CanvasGraphLayer,
  GraphLayerBounds,
  GraphLayerContext,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import {
  colorOver,
  screenToWorld,
  textDirection,
  type FilledArea
} from '@graphspotlight/renderer/internal'
import { createRenderSnapshot } from './engine-render-snapshot.js'
import type { GraphEngine } from './graph-engine.js'
import {
  readGroupBoxPadding,
  type GraphGroupBoxPadding
} from './group-box-padding.js'
import { groupTint, namePaper } from './group-style.js'
import type { GraphViewGroupSnapshot } from './grouped-view.js'
import type { GraphViewSnapshot } from './view.js'

export interface GroupRectangle {
  readonly group: GraphViewGroupSnapshot
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** That of the most visible member, so a box fades with what it holds. */
  readonly opacity: number
}

/** Paddings of the boxes that the framework bindings draw. */
export const GROUP_PADDING = 28
export const NESTED_GROUP_PADDING = 24

/** How many levels of these groups lie inside each of them. */
export function groupLevels(
  groups: readonly Pick<GraphViewGroupSnapshot, 'id' | 'parentId'>[]
): ReadonlyMap<string, number> {
  const parents = new Map(groups.map(({ id, parentId }) => [id, parentId]))
  const levels = new Map<string, number>()
  for (const group of groups) {
    let level = 0
    let id: string | undefined = group.id
    while (id !== undefined && level >= (levels.get(id) ?? 0)) {
      levels.set(id, level)
      level += 1
      id = parents.get(id)
    }
  }
  return levels
}

/** World rectangles around the visible members of open groups. */
export function groupRectangles<N, E>(
  groups: readonly GraphViewGroupSnapshot[],
  layer: {
    readonly snapshot: Pick<GraphLayerContext<N, E>['snapshot'], 'nodes'>
  },
  padding: number,
  nestedPadding: number
): readonly GroupRectangle[] {
  if (groups.length === 0) return []
  const nodes = new Map(
    layer.snapshot.nodes
      .filter(({ style }) => style.visible && style.opacity > 0)
      .map((node) => [node.key, node])
  )
  const levels = groupLevels(
    nestedPadding > 0
      ? groups.filter(
          (group) =>
            !group.collapsed &&
            group.visibleNodeKeys.some((key) => nodes.has(key))
        )
      : []
  )
  const result: GroupRectangle[] = []
  for (const group of groups) {
    if (group.collapsed) continue
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity,
      opacity = 0
    for (const key of group.visibleNodeKeys) {
      const node = nodes.get(key)
      if (!node) continue
      left = Math.min(left, node.position.x - node.size.width / 2)
      right = Math.max(right, node.position.x + node.size.width / 2)
      top = Math.min(top, node.position.y - node.size.height / 2)
      bottom = Math.max(bottom, node.position.y + node.size.height / 2)
      opacity = Math.max(opacity, Math.min(1, node.style.opacity))
    }
    if (left === Infinity) continue
    const room = padding + nestedPadding * (levels.get(group.id) ?? 0)
    result.push({
      group,
      x: left - room,
      y: top - room,
      width: right - left + room * 2,
      height: bottom - top + room * 2,
      opacity
    })
  }
  return result
}

/** The innermost open group whose box contains a world point. */
export function groupBoxAt<N, E>(
  engine: GraphEngine<N, E>,
  point: { readonly x: number; readonly y: number },
  padding = GROUP_PADDING,
  nestedPadding = NESTED_GROUP_PADDING
): GraphViewGroupSnapshot | undefined {
  let found: GroupRectangle | undefined
  for (const box of groupRectangles(
    engine.viewSnapshot().groups ?? [],
    { snapshot: createRenderSnapshot(engine['state']) },
    padding,
    nestedPadding
  ))
    if (
      point.x >= box.x &&
      point.y >= box.y &&
      point.x <= box.x + box.width &&
      point.y <= box.y + box.height &&
      (!found || box.width * box.height < found.width * found.height)
    )
      found = box
  return found?.group
}

/** The drawn box of an open group. */
export function groupBoxOf<N, E>(
  engine: GraphEngine<N, E>,
  groupId: string
): GroupRectangle | undefined {
  const { padding, nestedPadding } = engine['state'].groupBoxPadding
  return groupRectangles(
    engine.viewSnapshot().groups ?? [],
    { snapshot: createRenderSnapshot(engine['state']) },
    padding,
    nestedPadding
  ).find(({ group }) => group.id === groupId)
}

/** The innermost open group at a point on the surface. */
export function pickGroupBox<N, E>(
  engine: GraphEngine<N, E>,
  point: Readonly<Point>,
  options: GraphGroupBoxPadding
): GraphViewGroupSnapshot | undefined {
  const { padding, nestedPadding } = {
    ...engine['state'].groupBoxPadding,
    ...options
  }
  const viewport = engine.getViewport()
  const { x, y } = screenToWorld(viewport, point)
  const at = (y: number) => groupBoxAt(engine, { x, y }, padding, nestedPadding)
  return at(y) ?? at(y + GROUP_NAME_REACH / viewport.zoom)
}

/**
 * Gives the option that lets people drag groups the paddings of the boxes that a
 * framework component draws. Without boxes there is nothing to drag.
 *
 * @internal
 */
export function withGroupBoxes<
  Policy extends { readonly dragGroups?: boolean | GraphGroupBoxPadding }
>(
  policy: Policy,
  background: boolean | GraphGroupBoxPadding | undefined
): Policy {
  if (!policy.dragGroups) return policy
  if (background === false) return { ...policy, dragGroups: false }
  const own = typeof policy.dragGroups === 'object' ? policy.dragGroups : {}
  const drawn = typeof background === 'object' ? background : {}
  return {
    ...policy,
    dragGroups: {
      padding: own.padding ?? drawn.padding ?? GROUP_PADDING,
      nestedPadding:
        own.nestedPadding ?? drawn.nestedPadding ?? NESTED_GROUP_PADDING
    }
  }
}

/** How far the name on the top border reaches over it, in CSS pixels. */
const GROUP_NAME_REACH = 8
/** Leaves room for the button of `createGroupControlLayer`, in CSS pixels. */
const GROUP_LABEL_INSET = 28
const GROUP_LABEL_SIZE = 12
/** The plate behind a name keeps the border and edges away from it. */
const GROUP_LABEL_ROOM = 4
const GROUP_LABEL_PADDING = 4
/** Half the height of the button on the top border, in CSS pixels. */
const GROUP_TOP_MARGIN = 12
const GROUP_RADIUS = 8
const GROUP_FILL = 'rgba(80,120,200,0.08)'
const GROUP_STROKE = 'rgba(80,120,200,0.45)'

/** Non-interactive group backgrounds; reads current positions on every draw. */
export function createGroupBackgroundLayer<N, E>(options: {
  readonly id?: string
  readonly snapshot: () => GraphViewSnapshot<N, E>
  readonly padding?: number
  /** Extra room for every level of open groups inside a group. Defaults to 0. */
  readonly nestedPadding?: number
  readonly fill?: string
  readonly stroke?: string
  /** Write each group's name on its top border. Defaults to false. */
  readonly labels?: boolean
}): CanvasGraphLayer<N, E> {
  const { padding, nestedPadding } = readGroupBoxPadding(options)
  const { fill = GROUP_FILL, stroke = GROUP_STROKE } = options
  const rectangles = (layer: GraphLayerContext<N, E>) =>
    groupRectangles(
      options.snapshot().groups ?? [],
      layer,
      padding,
      nestedPadding
    )
  /** How a box looks: its own style, or else that of the layer. */
  const look = ({ group: { style } }: GroupRectangle) => ({
    fill: style?.fill ?? groupTint(style?.color, 0.1) ?? fill,
    stroke: style?.stroke ?? groupTint(style?.color, 0.6) ?? stroke,
    strokeWidth: style?.strokeWidth ?? 1,
    strokeDash: style?.strokeDash ?? [],
    labelColor: style?.label?.color,
    fontSize: style?.label?.fontSize ?? GROUP_LABEL_SIZE,
    fontWeight: style?.label?.fontWeight ?? 400
  })
  const areas = (boxes: readonly GroupRectangle[]) =>
    boxes.map((box): FilledArea => {
      const { x, y, width, height, opacity } = box
      return { x, y, width, height, fill: look(box).fill, opacity }
    })
  const radius = ({ width, height }: GroupRectangle, zoom: number) =>
    Math.min(GROUP_RADIUS / zoom, width / 4, height / 4)
  /** Widths in CSS pixels from the last drawing, for the SVG. */
  let widths: ReadonlyMap<string, number> = new Map()
  const estimatedWidth = (box: GroupRectangle) =>
    box.group.label.length * look(box).fontSize * 0.62
  /** The name of a box and its plate, painted over the boxes before it. */
  const label = (
    { theme }: GraphLayerContext<N, E>['snapshot'],
    zoom: number,
    boxes: readonly FilledArea[],
    index: number,
    box: GroupRectangle
  ) => {
    const { x, y, group, opacity } = box
    const { labelColor, fontSize, fontWeight } = look(box)
    const height = fontSize + GROUP_LABEL_ROOM
    const left = x + GROUP_LABEL_INSET / zoom
    const padded = GROUP_LABEL_PADDING / zoom
    return {
      x: left,
      y: y + (fontSize * 0.36) / zoom,
      text: group.label,
      direction: textDirection(group.label),
      fontSize: fontSize / zoom,
      fontWeight,
      fill: labelColor ?? theme.label.fill,
      fontFamily: theme.label.fontFamily,
      // Stays readable, like the labels of dimmed nodes.
      opacity: (1 + opacity) / 2,
      plate: {
        x: left - padded,
        y: y - height / 2 / zoom,
        height: height / zoom,
        rx: padded,
        fill: colorOver(namePaper(theme), boxes.slice(0, index + 1), {
          x: left,
          y
        })
      }
    }
  }
  return {
    id: options.id ?? 'graphora-group-backgrounds',
    type: 'canvas',
    coordinates: 'world',
    order: 'underlay',
    bounds: (layer) =>
      rectangles(layer).flatMap((rect): GraphLayerBounds[] => {
        const { x, y, width, height } = rect
        const box = { x, y, width, height }
        if (!options.labels) return [box]
        return [
          { ...box, margin: { top: GROUP_TOP_MARGIN } },
          // The name keeps its size on screen and can be wider than the box.
          {
            x,
            y,
            width: 0,
            height: 0,
            margin: {
              top: GROUP_TOP_MARGIN,
              right: GROUP_LABEL_INSET + estimatedWidth(rect)
            }
          }
        ]
      }),
    labelBackgrounds: (layer) => areas(rectangles(layer)),
    svg(layer): readonly GraphSvgPrimitive[] {
      const { zoom } = layer.viewport
      const boxes = rectangles(layer)
      const filled = areas(boxes)
      return boxes.flatMap((rect, index): GraphSvgPrimitive[] => {
        const { fill, stroke, strokeWidth, strokeDash } = look(rect)
        const box: GraphSvgPrimitive = {
          type: 'rect',
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          rx: radius(rect, zoom),
          fill,
          stroke,
          strokeWidth: strokeWidth / zoom,
          ...(strokeDash.length > 0 && {
            strokeDash: strokeDash.map((length) => length / zoom)
          }),
          opacity: rect.opacity
        }
        if (!options.labels) return [box]
        const { plate, x, ...text } = label(
          layer.snapshot,
          zoom,
          filled,
          index,
          rect
        )
        const width = (widths.get(rect.group.id) ?? estimatedWidth(rect)) / zoom
        const rtl = text.direction === 'rtl'
        return [
          box,
          {
            type: 'rect',
            ...plate,
            width: width + (2 * GROUP_LABEL_PADDING) / zoom
          },
          {
            type: 'text',
            ...text,
            // The start of right-to-left text is its right end.
            x: rtl ? x + width : x,
            textAnchor: 'start'
          }
        ]
      })
    },
    draw(context, layer) {
      const { zoom } = layer.viewport
      const boxes = rectangles(layer)
      const filled = areas(boxes)
      const measured = new Map<string, number>()
      const alpha = context.globalAlpha
      for (const [index, rect] of boxes.entries()) {
        const { fill, stroke, strokeWidth, strokeDash } = look(rect)
        context.globalAlpha = alpha * rect.opacity
        context.fillStyle = fill
        context.strokeStyle = stroke
        context.lineWidth = strokeWidth / zoom
        context.beginPath()
        context.roundRect(
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          radius(rect, zoom)
        )
        context.fill()
        // A width of 0 would leave the width of the box before.
        if (strokeWidth > 0) {
          if (strokeDash.length > 0)
            context.setLineDash(strokeDash.map((length) => length / zoom))
          context.stroke()
          if (strokeDash.length > 0) context.setLineDash([])
        }
        if (!options.labels) continue
        const name = label(layer.snapshot, zoom, filled, index, rect)
        const { plate, x, y, text, direction, fontSize, opacity } = name
        context.font = `${name.fontWeight} ${fontSize}px ${name.fontFamily}`
        context.direction = direction
        context.textAlign = 'left'
        context.textBaseline = 'alphabetic'
        const { width } = context.measureText(text)
        measured.set(rect.group.id, width * zoom)
        context.globalAlpha = alpha
        context.fillStyle = plate.fill
        context.beginPath()
        context.roundRect(
          plate.x,
          plate.y,
          width + (2 * GROUP_LABEL_PADDING) / zoom,
          plate.height,
          plate.rx
        )
        context.fill()
        context.globalAlpha = alpha * opacity
        context.fillStyle = name.fill
        context.fillText(text, x, y)
      }
      context.globalAlpha = alpha
      widths = measured
    }
  }
}
