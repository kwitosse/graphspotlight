import { compareLabelWeights, type LabelWeight } from './label-order.js'

/** The same result as `sortByWeight`, many times faster for many labels. */
export function sortManyByWeight(
  places: ArrayLike<number>,
  weightOf: (place: number) => LabelWeight
): Uint32Array {
  const count = places.length
  const weights = Array.from(places, weightOf)
  // Most graphs have few priorities and sizes. One number per label then says
  // it all, and sorting numbers is many times faster than calling a function.
  const groups = new Map<string, { weight: LabelWeight; rank: number }>()
  const groupOf = new Array<{ rank: number }>(count)
  let most = 0
  for (let i = 0; i < count; i++) {
    const weight = weights[i]
    most = Math.max(most, weight.edges)
    const before = weights[i - 1]
    if (
      before?.priority === weight.priority &&
      before.isEdge === weight.isEdge &&
      before.size === weight.size
    ) {
      groupOf[i] = groupOf[i - 1]
      continue
    }
    const key = `${weight.priority} ${weight.isEdge} ${weight.size}`
    let group = groups.get(key)
    if (!group) groups.set(key, (group = { weight, rank: 0 }))
    groupOf[i] = group
  }
  ;[...groups.values()]
    .sort((a, b) => compareLabelWeights(a.weight, b.weight))
    .forEach((group, rank) => (group.rank = rank))
  const step = most + 1
  if (groups.size * step * count > Number.MAX_SAFE_INTEGER)
    return Uint32Array.from(
      Array.from(weights.keys())
        .sort((a, b) => compareLabelWeights(weights[a], weights[b]) || a - b)
        .map((i) => places[i])
    )
  const keys = new Float64Array(count)
  for (let i = 0; i < count; i++)
    keys[i] = (groupOf[i].rank * step + most - weights[i].edges) * count + i
  keys.sort()
  const sorted = new Uint32Array(count)
  for (let i = 0; i < count; i++) sorted[i] = places[keys[i] % count]
  return sorted
}
