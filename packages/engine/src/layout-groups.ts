import type {
  LayoutClosedGroup,
  LayoutGroup,
  LayoutPadding
} from '@graphspotlight/layouts'

import {
  groupLevels,
  GROUP_PADDING,
  NESTED_GROUP_PADDING
} from './group-layer.js'
import type { GraphViewGroupSnapshot } from './grouped-view.js'
import type { GraphViewSnapshot } from './view.js'

/** The name and the button sit on the top border of a box and reach over it. */
const TITLE_ROOM = 12

/** The open groups for a layout, or undefined when there are none. */
export function describeOpenGroups(
  groups: readonly GraphViewGroupSnapshot[] = []
): readonly LayoutGroup[] | undefined {
  const open = groups.filter(
    (group) => !group.collapsed && group.visibleNodeKeys.length > 0
  )
  if (open.length === 0) return undefined
  const levels = groupLevels(open)
  return Object.freeze(
    open.map(({ id, parentId, visibleNodeKeys }) =>
      Object.freeze({
        id,
        ...(parentId === undefined ? {} : { parentId }),
        nodeKeys: visibleNodeKeys,
        padding: groupPadding(levels.get(id)!)
      })
    )
  )
}

/** Room around the nodes of a group with this many levels of groups inside. */
export function groupPadding(level: number): LayoutPadding {
  const room = GROUP_PADDING + NESTED_GROUP_PADDING * level
  return Object.freeze({
    top: room + TITLE_ROOM,
    right: room,
    bottom: room,
    left: room
  })
}

/** The closed groups on screen for a layout, or undefined without any. */
export function describeClosedGroups(
  snapshot: Pick<GraphViewSnapshot, 'groups' | 'provenance'>
): readonly LayoutClosedGroup[] | undefined {
  const closed = new Map(
    snapshot.groups?.flatMap((group) =>
      group.collapsed ? [[group.id, group] as const] : []
    )
  )
  if (closed.size === 0) return undefined
  const described: LayoutClosedGroup[] = []
  for (const node of snapshot.provenance.nodes) {
    if (node.kind !== 'group') continue
    const { parentId, label } = closed.get(node.groupId)!
    described.push(
      Object.freeze({
        id: node.groupId,
        ...(parentId === undefined ? {} : { parentId }),
        label,
        nodeKey: node.visibleKey,
        memberKeys: node.sourceNodeKeys
      })
    )
  }
  return described.length > 0 ? Object.freeze(described) : undefined
}
