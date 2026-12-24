/** Rejects tree sizes that later coordinates could not represent. */
export function span(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 2_000_000_000)
    throw new RangeError('Tree interval exceeds finite representable geometry.')
  return value
}

interface RankExtent {
  left: number
  right: number
}

interface Contour {
  // Store the root last so a parent can extend a deep chain in place.
  readonly ranks: RankExtent[]
  offset: number
}

/** Pack siblings against the occupied extents at each shared depth. */
export function compactTreeCenters(
  queue: readonly string[],
  roots: readonly string[],
  children: ReadonlyMap<string, readonly string[]>,
  crossSpan: (key: string) => number,
  gap: number
): ReadonlyMap<string, number> {
  const contours = new Map<string, Contour>()
  const offsets = new Map<string, number>()
  for (let index = queue.length - 1; index >= 0; index--) {
    const key = queue[index]
    const siblings = children.get(key)!
    let contour: Contour = { ranks: [], offset: 0 }
    let lastCenter = 0
    for (const child of siblings) {
      const next = contours.get(child)!
      contours.delete(child)
      if (contour.ranks.length === 0) {
        contour = next
      } else {
        lastCenter = separate(contour, next, gap)
        next.offset += lastCenter
        contour = merge(contour, next)
      }
      offsets.set(child, lastCenter)
    }
    const center = lastCenter / 2
    for (const child of siblings)
      offsets.set(child, offsets.get(child)! - center)
    contour.offset -= center
    const half = crossSpan(key) / 2
    contour.ranks.push({
      left: -half - contour.offset,
      right: half - contour.offset
    })
    contours.set(key, contour)
  }
  const centers = new Map(roots.map((root) => [root, 0]))
  for (const key of queue) {
    const center = centers.get(key)!
    for (const child of children.get(key)!)
      centers.set(child, center + offsets.get(child)!)
  }
  return centers
}

function separate(left: Contour, right: Contour, gap: number): number {
  const shared = Math.min(left.ranks.length, right.ranks.length)
  let distance = 0
  for (let rank = 1; rank <= shared; rank++)
    distance = Math.max(
      distance,
      left.ranks[left.ranks.length - rank].right +
        left.offset +
        gap -
        (right.ranks[right.ranks.length - rank].left + right.offset)
    )
  return distance
}

function merge(a: Contour, b: Contour): Contour {
  // Retain the deeper array and touch only the overlap. Across the tree,
  // each merge consumes the shorter contour, even for unbalanced trees.
  const [longer, shorter] = a.ranks.length >= b.ranks.length ? [a, b] : [b, a]
  const shift = shorter.offset - longer.offset
  for (let rank = 1; rank <= shorter.ranks.length; rank++) {
    const retained = longer.ranks[longer.ranks.length - rank]
    const added = shorter.ranks[shorter.ranks.length - rank]
    retained.left = Math.min(retained.left, added.left + shift)
    retained.right = Math.max(retained.right, added.right + shift)
  }
  return longer
}
