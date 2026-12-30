import type { OverviewGroup } from '@graphspotlight/analytics'

/**
 * The groups that start closed. Opens the largest ones until about `wanted`
 * circles show, because a project often keeps nearly everything in one folder.
 */
export function closedAtFirst(
  groups: readonly OverviewGroup[],
  wanted = 12
): string[] {
  const inside = new Map<string | undefined, OverviewGroup[]>()
  const sizes = new Map<string, number>()
  for (const group of groups) {
    const siblings = inside.get(group.parentId)
    if (siblings) siblings.push(group)
    else inside.set(group.parentId, [group])
  }
  // Outer groups come first, so this adds up from the inside.
  for (const { id, parentId, nodeIds } of groups.toReversed()) {
    const size = (sizes.get(id) ?? 0) + nodeIds.length
    sizes.set(id, size)
    if (parentId !== undefined)
      sizes.set(parentId, (sizes.get(parentId) ?? 0) + size)
  }
  const shown = [...(inside.get(undefined) ?? [])]
  const open = new Set<string>()
  while (shown.length < wanted) {
    const next = shown
      .filter(({ id }) => inside.has(id))
      .sort((a, b) => sizes.get(b.id)! - sizes.get(a.id)!)[0]
    if (!next) break
    open.add(next.id)
    shown.splice(shown.indexOf(next), 1, ...inside.get(next.id)!)
  }
  return groups.filter(({ id }) => !open.has(id)).map(({ id }) => id)
}
