import type { InternalGraphId } from '@graphspotlight/core'
import type { LayoutGroup } from '@graphspotlight/layouts'

/** The open groups as a tree, with the innermost group of each node. */
export interface ElkGroups {
  /** Outer groups before the ones inside them. */
  readonly ordered: readonly LayoutGroup[]
  parentOf(group: LayoutGroup): LayoutGroup | undefined
  groupOf(nodeKey: InternalGraphId): LayoutGroup | undefined
}

export function readElkGroups(groups: readonly LayoutGroup[]): ElkGroups {
  const byId = new Map(groups.map((group) => [group.id, group]))
  if (byId.size < groups.length)
    throw new Error('ELK layout group ids must be unique.')
  const parentOf = ({ parentId }: LayoutGroup) =>
    parentId === undefined ? undefined : byId.get(parentId)
  const depths = new Map(
    groups.map((group) => {
      let depth = 0
      for (let outer = parentOf(group); outer; outer = parentOf(outer))
        if (++depth > groups.length)
          throw new Error('ELK layout group parents form a cycle.')
      return [group, depth]
    })
  )
  const ordered = [...groups].sort((a, b) => depths.get(a)! - depths.get(b)!)
  const owners = new Map<InternalGraphId, LayoutGroup>()
  for (const group of ordered)
    for (const key of group.nodeKeys) owners.set(key, group)
  return { ordered, parentOf, groupOf: (key) => owners.get(key) }
}
