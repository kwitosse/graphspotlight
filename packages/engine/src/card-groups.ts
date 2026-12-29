/** More cards make a change slower to paint, fewer make a zoom slower. */
const GROUP_SIZE = 32

/** Cards that share one element. */
export interface CardGroup {
  readonly key: string
  readonly keys: readonly string[]
}

/**
 * When a card changes, the browser lays out and paints only its group. A group
 * for each card would do that too, but the browser would put together all of
 * these parts again in every frame of a zoom.
 *
 * A card never changes its group, because the framework would build it again.
 */
export function createCardGroups() {
  let groupOf = new Map<string, string>()
  let groups: readonly CardGroup[] = []
  let count = 0

  return {
    /** Gives each node a group, new ones that of their neighbor if it has room. */
    assign(keys: readonly string[]): void {
      if (keys.every((key) => groupOf.has(key))) return
      const sizes = new Map<string, number>()
      for (const key of keys) {
        const group = groupOf.get(key)
        if (group) sizes.set(group, (sizes.get(group) ?? 0) + 1)
      }
      const next = new Map<string, string>()
      let last: string | undefined
      for (const key of keys) {
        let group = groupOf.get(key)
        if (!group) {
          group =
            last !== undefined && sizes.get(last)! < GROUP_SIZE
              ? last
              : String(count++)
          sizes.set(group, (sizes.get(group) ?? 0) + 1)
        }
        next.set(key, (last = group))
      }
      groupOf = next
    },
    /** The groups of the cards in the document. Unchanged ones stay the same. */
    of(keys: readonly string[]): readonly CardGroup[] {
      const members = new Map<string, string[]>()
      for (const key of keys) {
        const group = groupOf.get(key)!
        const list = members.get(group)
        if (list) list.push(key)
        else members.set(group, [key])
      }
      const before = new Map(groups.map((group) => [group.key, group]))
      groups = [...members].map(([key, keys]) => {
        const old = before.get(key)
        return old?.keys.length === keys.length &&
          keys.every((key, i) => key === old.keys[i])
          ? old
          : { key, keys }
      })
      return groups
    }
  }
}
