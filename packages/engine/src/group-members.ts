import type { GraphId } from '@graphspotlight/core'
import type { LayoutPadding } from '@graphspotlight/layouts'

import { groupLevels } from './group-layer.js'
import type { GraphViewGrouping } from './grouped-view.js'
import { groupPadding } from './layout-groups.js'

/** An open group, whose nodes have a box around them. */
export interface OpenGroup {
  readonly id: string
  /** The groups around this one, from the inside out. */
  readonly parents: readonly OpenGroup[]
  readonly padding: LayoutPadding
}

/** Where a node stands among the groups. */
export interface GroupMembership {
  /** The open groups around the node, from the inside out. */
  readonly groups: readonly OpenGroup[]
  /** The outermost closed group around the node, which hides it. */
  readonly closedGroupId?: string
}

/** Looks up the groups of a node by its key. Equal answers are one object. */
export function createGroupMembership(
  { groups, collapsedGroupIds = [] }: GraphViewGrouping,
  isShown: (nodeKey: string) => boolean
): (nodeKey: string) => GroupMembership | undefined {
  const definitions = new Map(groups.map((group) => [group.id, group]))
  const closed = new Set(collapsedGroupIds)
  /** The group and those around it, from the inside out. */
  const chainOf = (id: string): string[] => {
    const chain: string[] = []
    let next: string | undefined = id
    while (next !== undefined && !chain.includes(next)) {
      chain.push(next)
      next = definitions.get(next)?.parentId
    }
    return chain
  }
  const owners = new Map<string, string>()
  /** Groups with something to see. Only they add a level to the ones around. */
  const drawn = new Set<string>()
  for (const { id, nodeIds = [] } of groups) {
    const shown = nodeIds.map((nodeId: GraphId) => {
      owners.set(String(nodeId), id)
      return isShown(String(nodeId))
    })
    if (shown.includes(true)) for (const part of chainOf(id)) drawn.add(part)
  }
  const levels = groupLevels(
    groups.filter(
      ({ id }) => drawn.has(id) && !chainOf(id).some((part) => closed.has(part))
    )
  )
  const open = new Map<string, OpenGroup>()
  const openGroup = (id: string): OpenGroup => {
    let group = open.get(id)
    if (!group) {
      const [, ...parents] = chainOf(id)
      group = {
        id,
        parents: parents.map(openGroup),
        padding: groupPadding(levels.get(id) ?? 0)
      }
      open.set(id, group)
    }
    return group
  }
  const memberships = new Map<string, GroupMembership>()
  return (nodeKey) => {
    const owner = owners.get(nodeKey)
    if (owner === undefined) return undefined
    let membership = memberships.get(owner)
    if (!membership) {
      const chain = chainOf(owner)
      const outermost = chain.reduce(
        (last, id, index) => (closed.has(id) ? index : last),
        -1
      )
      membership = {
        groups: chain.slice(outermost + 1).map(openGroup),
        ...(outermost >= 0 && { closedGroupId: chain[outermost]! })
      }
      memberships.set(owner, membership)
    }
    return membership
  }
}
