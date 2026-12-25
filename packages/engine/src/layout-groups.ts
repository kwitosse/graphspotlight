import type { LayoutGroup } from '@graphspotlight/layouts'

import {
  groupLevels,
  GROUP_PADDING,
  NESTED_GROUP_PADDING
} from './group-layer.js'
import type { GraphViewGroupSnapshot } from './grouped-view.js'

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
    open.map(({ id, parentId, visibleNodeKeys }) => {
      const room = GROUP_PADDING + NESTED_GROUP_PADDING * levels.get(id)!
      return Object.freeze({
        id,
        ...(parentId === undefined ? {} : { parentId }),
        nodeKeys: visibleNodeKeys,
        padding: Object.freeze({
          top: room + TITLE_ROOM,
          right: room,
          bottom: room,
          left: room
        })
      })
    })
  )
}
