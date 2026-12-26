import type {
  CanvasGraphLayer,
  GraphLayerBounds,
  GraphLayerContext,
  GraphSvgPrimitive
} from '@graphspotlight/renderer'
import { createRenderSnapshot } from './engine-render-snapshot.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphViewGroupSnapshot } from './grouped-view.js'
import type { GraphViewSnapshot } from './view.js'

export interface GroupRectangle {
  readonly group: GraphViewGroupSnapshot
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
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
  layer: Pick<GraphLayerContext<N, E>, 'snapshot'>,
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
      bottom = -Infinity
    for (const key of group.visibleNodeKeys) {
      const node = nodes.get(key)
      if (!node) continue
      left = Math.min(left, node.position.x - node.size.width / 2)
      right = Math.max(right, node.position.x + node.size.width / 2)
      top = Math.min(top, node.position.y - node.size.height / 2)
      bottom = Math.max(bottom, node.position.y + node.size.height / 2)
    }
    if (left === Infinity) continue
    const room = padding + nestedPadding * (levels.get(group.id) ?? 0)
    result.push({
      group,
      x: left - room,
      y: top - room,
      width: right - left + room * 2,
      height: bottom - top + room * 2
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

/** Leaves room for the button of `createGroupControlLayer`, in CSS pixels. */
const GROUP_LABEL_INSET = 28
const GROUP_LABEL_SIZE = 12
/** Half the height of the button on the top border, in CSS pixels. */
const GROUP_TOP_MARGIN = 12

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
  const padding = options.padding ?? 16
  const nestedPadding = options.nestedPadding ?? 0
  if (
    ![padding, nestedPadding].every((value) => value >= 0 && value < Infinity)
  )
    throw new Error('Group padding must be finite and nonnegative.')
  const rectangles = (layer: GraphLayerContext<N, E>) =>
    groupRectangles(
      options.snapshot().groups ?? [],
      layer,
      padding,
      nestedPadding
    )
  const label = (
    layer: GraphLayerContext<N, E>,
    { x, y, group }: GroupRectangle
  ) => ({
    x: x + GROUP_LABEL_INSET / layer.viewport.zoom,
    y: y + (GROUP_LABEL_SIZE * 0.36) / layer.viewport.zoom,
    text: group.label,
    fontSize: GROUP_LABEL_SIZE / layer.viewport.zoom,
    fontFamily: layer.snapshot.theme.label.fontFamily
  })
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
        const { text } = label(layer, rect)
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
              right: GROUP_LABEL_INSET + text.length * GROUP_LABEL_SIZE * 0.62
            }
          }
        ]
      }),
    svg(layer): readonly GraphSvgPrimitive[] {
      return rectangles(layer).flatMap((rect): GraphSvgPrimitive[] => {
        const { x, y, width, height } = rect
        const box: GraphSvgPrimitive = {
          type: 'rect',
          x,
          y,
          width,
          height,
          fill: options.fill ?? 'rgba(80,120,200,0.08)',
          stroke: options.stroke ?? 'rgba(80,120,200,0.45)',
          strokeWidth: 1 / layer.viewport.zoom
        }
        if (!options.labels) return [box]
        const { theme } = layer.snapshot
        const text = {
          type: 'text',
          ...label(layer, rect),
          textAnchor: 'start'
        } as const
        return [
          box,
          {
            ...text,
            fill: theme.backgroundColor,
            stroke: theme.backgroundColor,
            strokeWidth: 4 / layer.viewport.zoom
          },
          { ...text, fill: theme.label.fill }
        ]
      })
    },
    draw(context, layer) {
      for (const rect of rectangles(layer)) {
        context.fillStyle = options.fill ?? 'rgba(80,120,200,0.08)'
        context.strokeStyle = options.stroke ?? 'rgba(80,120,200,0.45)'
        context.lineWidth = 1 / layer.viewport.zoom
        context.fillRect(rect.x, rect.y, rect.width, rect.height)
        context.strokeRect(rect.x, rect.y, rect.width, rect.height)
        if (!options.labels) continue
        const { theme } = layer.snapshot
        const { x, y, text, fontSize, fontFamily } = label(layer, rect)
        context.font = `${fontSize}px ${fontFamily}`
        context.textAlign = 'left'
        context.textBaseline = 'alphabetic'
        // Covers the border behind the name.
        context.strokeStyle = theme.backgroundColor
        context.lineWidth = 4 / layer.viewport.zoom
        context.lineJoin = 'round'
        context.strokeText(text, x, y)
        context.fillStyle = theme.label.fill
        context.fillText(text, x, y)
      }
    }
  }
}
