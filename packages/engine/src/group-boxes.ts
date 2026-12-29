import type { GraphLayerContext } from '@graphspotlight/renderer'
import type { GraphViewGroupSnapshot } from './grouped-view.js'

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
