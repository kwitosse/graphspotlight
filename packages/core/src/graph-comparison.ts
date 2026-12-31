import type { GraphSnapshot } from './types.js'

export function equalAttributes(left: unknown, right: unknown): boolean {
  const stack: [unknown, unknown][] = [[left, right]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    if (Object.is(a, b)) continue
    if (
      a === null ||
      b === null ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(b, key)) return false
      stack.push([
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      ])
    }
  }
  return true
}

export interface GraphSnapshotChanges {
  readonly changed: boolean
  readonly nodeKeys: ReadonlySet<string>
  readonly edgeKeys: ReadonlySet<string>
}

/** Compare normalized source data. Application-owned data uses identity equality. */
export function compareGraphSourceContents<N, E>(
  previous: GraphSnapshot<N, E>,
  incoming: GraphSnapshot<N, E>
): GraphSnapshotChanges {
  const compare = <T extends { readonly key: string }>(
    before: readonly T[],
    after: readonly T[],
    identical: (a: T, b: T) => boolean
  ) => {
    // A refresh rarely changes membership or order. Lookups are only needed then.
    if (
      before.length === after.length &&
      before.every((item, index) => item.key === after[index]!.key)
    ) {
      const changed = new Set<string>()
      for (const [index, item] of after.entries())
        if (!identical(before[index]!, item)) changed.add(item.key)
      return { changed, reordered: false }
    }
    const next = new Map(after.map((item) => [item.key, item]))
    const changed = new Set(next.keys())
    let reordered = before.length !== after.length
    for (const [index, item] of before.entries()) {
      if (item.key !== after[index]?.key) reordered = true
      const candidate = next.get(item.key)
      if (candidate && identical(item, candidate)) changed.delete(item.key)
      else changed.add(item.key)
    }
    return { changed, reordered }
  }
  const nodes = compare(
    previous.nodes,
    incoming.nodes,
    (a, b) =>
      a.id === b.id &&
      a.label === b.label &&
      Object.is(a.data, b.data) &&
      a.position?.x === b.position?.x &&
      a.position?.y === b.position?.y &&
      equalAttributes(a.attributes, b.attributes)
  )
  const edges = compare(
    previous.edges,
    incoming.edges,
    (a, b) =>
      a.id === b.id &&
      a.generatedId === b.generatedId &&
      a.source === b.source &&
      a.target === b.target &&
      a.directed === b.directed &&
      a.label === b.label &&
      Object.is(a.data, b.data) &&
      equalAttributes(a.attributes, b.attributes)
  )
  return {
    changed:
      nodes.reordered ||
      edges.reordered ||
      nodes.changed.size > 0 ||
      edges.changed.size > 0,
    nodeKeys: nodes.changed,
    edgeKeys: edges.changed
  }
}
