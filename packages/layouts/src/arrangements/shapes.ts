/** Fewer leaves or nodes than this do not make a shape worth showing. */
const LEAST_LEAVES = 4
const LEAST_RING = 4
const LEAST_CHAIN = 3

export const SHAPE_NAMES = ['stars', 'chains', 'rings'] as const
export type ShapeName = (typeof SHAPE_NAMES)[number]

/** Nodes that keep their places to each other while the rest moves around them. */
export interface Body {
  /** In the order of the circle. Empty for a star that is not part of a ring. */
  readonly ring: readonly number[]
  readonly stars: readonly Star[]
  readonly members: readonly number[]
}

export interface Star {
  readonly hub: number
  readonly leaves: readonly number[]
}

export interface Chain {
  /** The node that the chain starts from. */
  readonly start: number
  readonly nodes: readonly number[]
  /** The node at the other end, or -1 for a loose end. */
  readonly end: number
}

export interface Shapes {
  readonly bodies: readonly Body[]
  readonly chains: readonly Chain[]
  /** The neighbors of each node without the leaves of a star. */
  readonly inner: readonly (readonly number[])[]
}

export const NO_SHAPES: Shapes = { bodies: [], chains: [], inner: [] }

/** Finds the shapes. No node is part of two of them. */
export function findShapes(
  count: number,
  links: readonly { readonly source: number; readonly target: number }[],
  names: readonly ShapeName[],
  /** Nodes that have to stay free. */
  isTaken: (node: number) => boolean
): Shapes {
  const sets = Array.from({ length: count }, () => new Set<number>())
  for (const { source, target } of links) {
    sets[source]!.add(target)
    sets[target]!.add(source)
  }
  const leavesOf = new Map<number, number[]>()
  if (names.includes('stars'))
    for (let hub = 0; hub < count; hub++) {
      if (sets[hub]!.size < LEAST_LEAVES || isTaken(hub)) continue
      const leaves = [...sets[hub]!].filter(
        (node) => sets[node]!.size === 1 && !isTaken(node)
      )
      // Among many other links, nobody would see a star.
      if (leaves.length >= Math.max(LEAST_LEAVES, sets[hub]!.size / 2))
        leavesOf.set(
          hub,
          leaves.sort((a, b) => a - b)
        )
    }
  for (const [hub, leaves] of leavesOf)
    for (const leaf of leaves) {
      sets[hub]!.delete(leaf)
      sets[leaf]!.clear()
    }
  const inner = sets.map((set) => [...set])

  const used = new Uint8Array(count)
  const bodies: Body[] = []
  const starAt = (hub: number): Star[] => {
    const leaves = leavesOf.get(hub)
    return leaves ? [{ hub, leaves }] : []
  }
  if (names.includes('rings'))
    for (const ring of findRings(inner)) {
      // All that hangs on a ring has to fit on its outside.
      const isCrowded = (node: number) =>
        inner[node]!.length - 2 + (leavesOf.get(node)?.length ?? 0) >
        ring.length
      if (ring.some((node) => used[node] || isTaken(node) || isCrowded(node)))
        continue
      for (const node of ring) used[node] = 1
      const stars = ring.flatMap(starAt)
      bodies.push({
        ring,
        stars,
        members: [...ring, ...stars.flatMap(({ leaves }) => leaves)]
      })
    }
  for (const hub of leavesOf.keys()) {
    if (used[hub]) continue
    used[hub] = 1
    const stars = starAt(hub)
    bodies.push({ ring: [], stars, members: [hub, ...stars[0]!.leaves] })
  }
  const isLink = (node: number) =>
    inner[node]!.length === 2 && !used[node] && !isTaken(node)
  const isEnd = (node: number) =>
    inner[node]!.length === 1 && !used[node] && !isTaken(node)
  const chains: Chain[] = []
  const starts = names.includes('chains')
    ? inner.flatMap(({ length }, node) =>
        length === 0 || isLink(node) ? [] : [node]
      )
    : []
  // A chain with one loose end starts at the other end.
  starts.sort((a, b) => Number(isEnd(a)) - Number(isEnd(b)) || a - b)
  for (const start of starts)
    for (const first of inner[start]!) {
      const nodes: number[] = []
      let before = start
      let node = first
      while (isLink(node)) {
        used[node] = 1
        nodes.push(node)
        const [a, b] = inner[node]!
        const next = a === before ? b! : a!
        before = node
        node = next
      }
      const isLoose = nodes.length > 0 && isEnd(node) && !isEnd(start)
      if (isLoose) nodes.push(node)
      if (nodes.length >= LEAST_CHAIN && node !== start)
        chains.push({ start, nodes, end: isLoose ? -1 : node })
    }
  return { bodies, chains, inner }
}

/** Circles that share at most one node with the rest around them, long ones first. */
function findRings(neighbors: readonly (readonly number[])[]): number[][] {
  const count = neighbors.length
  // Tarjan's search for the parts that stay connected without any one node.
  const found = new Int32Array(count).fill(-1)
  const lowest = new Int32Array(count)
  const rings: number[][] = []
  let time = 0
  for (let root = 0; root < count; root++) {
    if (found[root] !== -1) continue
    const path = [{ node: root, parent: -1, next: 0 }]
    const open = [root]
    found[root] = lowest[root] = time++
    while (path.length > 0) {
      const step = path.at(-1)!
      const { node, parent } = step
      if (step.next < neighbors[node]!.length) {
        const other = neighbors[node]![step.next++]!
        if (other === parent) continue
        if (found[other] === -1) {
          found[other] = lowest[other] = time++
          open.push(other)
          path.push({ node: other, parent: node, next: 0 })
        } else lowest[node] = Math.min(lowest[node]!, found[other]!)
        continue
      }
      path.pop()
      if (parent === -1) continue
      lowest[parent] = Math.min(lowest[parent]!, lowest[node]!)
      if (lowest[node]! < found[parent]!) continue
      const part = [parent, ...open.splice(open.lastIndexOf(node))]
      if (part.length < LEAST_RING) continue
      const inside = new Set(part)
      const isRing = part.every((member) => {
        let ties = 0
        for (const other of neighbors[member]!) if (inside.has(other)) ties++
        return ties === 2
      })
      if (!isRing) continue
      const ring = [part[0]!]
      for (let at = part[0]!, last = -1; ring.length < part.length;) {
        const next = neighbors[at]!.find(
          (other) => other !== last && inside.has(other)
        )!
        ring.push(next)
        last = at
        at = next
      }
      rings.push(ring)
    }
  }
  return rings.sort((a, b) => b.length - a.length)
}
