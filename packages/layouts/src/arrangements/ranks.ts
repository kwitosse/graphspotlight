import type { Point } from '@graphspotlight/core'

import type { axes, Draft, Link } from './arrange.js'

/** Sweeps over all ranks. More rarely finds a better order. */
const SWEEPS = 12
/** Room for an edge that passes between the nodes of a rank. */
const EDGE_ROOM = 4
/** With more places to pass, edges take the straight way. */
const MAX_PASSAGES = 20_000

/**
 * Gives every node the length of the longest way that leads to it. Edges that
 * close a cycle do not count. Works without recursion.
 */
export function flowRanks({ nodes, links }: Draft<unknown, unknown>): {
  readonly rank: Uint32Array
  /** Every node after all nodes that lead to it. */
  readonly order: readonly number[]
} {
  const count = nodes.length
  const next = nodes.map((): number[] => [])
  const incoming = new Uint32Array(count)
  for (const { source, target } of links) {
    next[source]!.push(target)
    incoming[target]!++
  }
  // 0 is new, 1 is on the current way, 2 is done.
  const state = new Uint8Array(count)
  const done: number[] = []
  const starts = nodes
    .map((_, node) => node)
    .sort((a, b) => Math.min(incoming[a]!, 1) - Math.min(incoming[b]!, 1))
  const kept = nodes.map((): number[] => [])
  const cursor = new Uint32Array(count)
  for (const start of starts) {
    if (state[start] !== 0) continue
    const way = [start]
    state[start] = 1
    while (way.length > 0) {
      const node = way[way.length - 1]!
      const target = next[node]![cursor[node]!++]
      if (target === undefined) {
        state[node] = 2
        done.push(node)
        way.pop()
        continue
      }
      if (state[target] === 1) continue
      kept[node]!.push(target)
      if (state[target] !== 0) continue
      state[target] = 1
      way.push(target)
    }
  }
  const rank = new Uint32Array(count)
  for (const node of done.reverse())
    for (const target of kept[node]!)
      rank[target] = Math.max(rank[target]!, rank[node]! + 1)
  // Within a rank, nodes keep their input order.
  const order = done.sort((a, b) => rank[a]! - rank[b]! || a - b)
  return { rank, order }
}

const BRACKET_POINTS = 24
const bend = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value))

type Pair = Pick<Link<unknown>, 'source' | 'target'>

/**
 * Adds a passage in every rank that an edge skips, so that it runs between the
 * nodes there instead of behind them. Passages are numbered after the nodes.
 */
export function addPassages<E>(
  members: readonly (readonly number[])[],
  links: readonly Link<E>[],
  size: Float64Array,
  band?: ArrayLike<number>
): {
  readonly members: readonly (readonly number[])[]
  readonly links: readonly Pair[]
  readonly size: Float64Array
  readonly band: readonly number[] | undefined
  /** The passages of each edge that has some, from its source to its target. */
  readonly passages: ReadonlyMap<Link<E>, readonly number[]>
} {
  const rankOf = new Int32Array(size.length)
  members.forEach((nodes, rank) => {
    for (const node of nodes) rankOf[node] = rank
  })
  const skipped = ({ source, target }: Pair) =>
    Math.max(0, Math.abs(rankOf[target]! - rankOf[source]!) - 1)
  const passages = new Map<Link<E>, readonly number[]>()
  const total = links.reduce((sum, link) => sum + skipped(link), 0)
  const bands = band && Array.from(band)
  if (total === 0 || total > MAX_PASSAGES)
    return { members, links, size, band: bands, passages }
  const rows = members.map((nodes) => [...nodes])
  const pairs: Pair[] = []
  let next = size.length
  for (const link of links) {
    const { source, target } = link
    const step = Math.sign(rankOf[target]! - rankOf[source]!)
    const chain: number[] = []
    let last = source
    for (let left = skipped(link), rank = rankOf[source]!; left > 0; left--) {
      rank += step
      rows[rank]!.push(next)
      bands?.push(bands[step > 0 ? target : source]!)
      pairs.push({ source: last, target: next })
      chain.push(next)
      last = next++
    }
    pairs.push({ source: last, target })
    if (chain.length > 0) passages.set(link, chain)
  }
  const sizes = new Float64Array(next).fill(EDGE_ROOM)
  sizes.set(size)
  return { members: rows, links: pairs, size: sizes, band: bands, passages }
}

/** Bends the edges that skip ranks, and those that stay in one rank. */
export function routeThroughRanks<E>(
  draft: Draft<unknown, E>,
  rankOf: ArrayLike<number>,
  centers: ReturnType<typeof rankCenters>,
  across: Float64Array,
  passages: ReadonlyMap<Link<E>, readonly number[]>,
  { point }: Pick<ReturnType<typeof axes>, 'point'>,
  space: number
): void {
  if (!draft.wantsRoutes) return
  const rows = new Map<number, number[]>()
  draft.nodes.forEach((_, node) => {
    const row = rows.get(rankOf[node]!)
    if (row) row.push(node)
    else rows.set(rankOf[node]!, [node])
  })
  const position = new Map<number, number>()
  for (const row of rows.values())
    row
      .sort((a, b) => across[a]! - across[b]!)
      .forEach((node, index) => position.set(node, index))
  for (const link of draft.links) {
    const { source, target } = link
    const from = centers[rankOf[source]!]!
    const to = centers[rankOf[target]!]!
    const middle: Point[] = []
    for (const [step, passage] of (passages.get(link) ?? []).entries()) {
      const forward = rankOf[target]! > rankOf[source]!
      const rank = rankOf[source]! + (step + 1) * (forward ? 1 : -1)
      const { start, length } = centers[rank]!
      const ends = [start, start + length]
      for (const along of forward ? ends : ends.reverse())
        middle.push(point(along, across[passage]!))
    }
    if (
      from === to &&
      Math.abs(position.get(source)! - position.get(target)!) > 1
    ) {
      // A rounded bracket next to the rank. Longer ones reach farther out, so
      // that they do not run on top of each other.
      const steps = Math.abs(position.get(source)! - position.get(target)!)
      const reach = from.length / 2 + space * (0.15 + 0.6 * (1 - 1 / steps))
      const way = across[target]! - across[source]!
      for (let step = 1; step < BRACKET_POINTS; step++) {
        const angle = (Math.PI * step) / BRACKET_POINTS
        middle.push(
          point(
            from.center + reach * Math.sqrt(Math.sin(angle)),
            across[source]! + (way * (1 - bend(Math.cos(angle)))) / 2
          )
        )
      }
    }
    if (middle.length > 0)
      draft.route(link, [
        point(from.center, across[source]!),
        ...middle,
        point(to.center, across[target]!)
      ])
  }
}

/**
 * Orders the nodes of each rank so that few edges cross, and moves them next to
 * their neighbors. Returns the position of every node across the ranks.
 */
export function placeInRanks(
  members: readonly (readonly number[])[],
  links: readonly Pair[],
  size: Float64Array,
  space: number,
  /** Keeps nodes of a lower band before those of a higher one. */
  band?: ArrayLike<number>,
  /** How much each link counts. Default: all the same. */
  weights?: ArrayLike<number>
): Float64Array {
  const count = size.length
  const rankOf = new Int32Array(count).fill(-1)
  members.forEach((nodes, rank) => {
    for (const node of nodes) rankOf[node] = rank
  })
  const before: Neighbor[][] = Array.from({ length: count }, () => [])
  const after: Neighbor[][] = Array.from({ length: count }, () => [])
  for (const [index, { source, target }] of links.entries()) {
    const step = rankOf[target]! - rankOf[source]!
    if (step === 0 || rankOf[source]! < 0 || rankOf[target]! < 0) continue
    const [low, high] = step > 0 ? [source, target] : [target, source]
    const weight = weights?.[index] ?? 1
    after[low]!.push({ node: high, weight })
    before[high]!.push({ node: low, weight })
  }
  const place = new Float64Array(count)
  let rows = members.map((nodes) => [...nodes])
  /** Puts the nodes of a rank next to each other around 0. */
  const spread = (row: readonly number[]) => {
    let at =
      -(row.reduce((sum, node) => sum + size[node]! + space, 0) - space) / 2
    for (const node of row) {
      place[node] = at + size[node]! / 2
      at += size[node]! + space
    }
  }
  const mean = (neighbors: readonly Neighbor[], fallback: number) => {
    let sum = 0
    let total = 0
    for (const { node, weight } of neighbors) {
      sum += place[node]! * weight
      total += weight
    }
    return total > 0 ? sum / total : fallback
  }
  if (band)
    for (const row of rows) row.sort((a, b) => band[a]! - band[b]! || a - b)
  rows.forEach(spread)

  let best = rows
  let fewest = countCrossings(rows, after, rankOf)
  const goal = new Float64Array(count)
  for (let sweep = 0; sweep < SWEEPS && fewest > 0; sweep++) {
    const down = sweep % 2 === 0
    const neighbors = down ? before : after
    rows = rows.map((row) => [...row])
    for (let at = 0; at < rows.length; at++) {
      const row = rows[down ? at : rows.length - 1 - at]!
      for (const node of row) goal[node] = mean(neighbors[node]!, place[node]!)
      const old = new Map(row.map((node, index) => [node, index]))
      row.sort(
        (a, b) =>
          (band ? band[a]! - band[b]! : 0) ||
          goal[a]! - goal[b]! ||
          old.get(a)! - old.get(b)!
      )
      spread(row)
    }
    const crossings = countCrossings(rows, after, rankOf)
    if (crossings < fewest) {
      fewest = crossings
      best = rows
    }
  }
  best.forEach(spread)
  if (band) return place

  // Now slide the nodes, in their final order, to the middle of their neighbors.
  for (let sweep = 0; sweep < 8; sweep++) {
    const down = sweep % 2 === 0
    for (let at = 0; at < best.length; at++) {
      const row = best[down ? at : best.length - 1 - at]!
      const near = (node: number) =>
        mean(down ? before[node]! : after[node]!, place[node]!)
      slide(row, row.map(near), size, space, place)
    }
  }
  return place
}

/**
 * Places nodes in ranks that run through bands, such as the lanes of a process.
 * A band is as deep as its fullest rank.
 */
export function placeInBands<E>(
  members: readonly (readonly number[])[],
  links: readonly Link<E>[],
  size: Float64Array,
  space: number,
  bandOf: ArrayLike<number>,
  bandCount: number
): {
  readonly depth: Float64Array
  readonly passages: ReadonlyMap<Link<E>, readonly number[]>
  /** Where every node and passage is, given the middle of each band. */
  spread(middles: readonly number[]): Float64Array
} {
  const wide = addPassages(members, links, size, bandOf)
  const band = wide.band!
  const order = placeInRanks(wide.members, wide.links, wide.size, space, band)
  const depth = new Float64Array(bandCount)
  const cells = wide.members.flatMap((row) => {
    const inside = Array.from({ length: bandCount }, (): number[] => [])
    for (const node of [...row].sort((a, b) => order[a]! - order[b]!))
      inside[band[node]!]!.push(node)
    return inside.map((nodes, index) => {
      let length = -space
      for (const node of nodes) length += wide.size[node]! + space
      depth[index] = Math.max(depth[index]!, length)
      return { nodes, index, length }
    })
  })
  return {
    depth,
    passages: wide.passages,
    spread(middles) {
      const across = new Float64Array(wide.size.length)
      for (const { nodes, index, length } of cells) {
        let at = middles[index]! - length / 2
        for (const node of nodes) {
          across[node] = at + wide.size[node]! / 2
          at += wide.size[node]! + space
        }
      }
      return across
    }
  }
}

/**
 * Moves nodes as close to their goals as their order and sizes allow. Nodes
 * that would overlap form a block that moves to its common middle.
 */
export function slide(
  row: readonly number[],
  goals: readonly number[],
  size: Float64Array,
  space: number,
  place: Float64Array,
  /** How much each node of the row wants to reach its goal. */
  weights?: readonly number[]
): void {
  const offsets: number[] = []
  let offset = 0
  row.forEach((node, index) => {
    if (index > 0) offset += (size[row[index - 1]!]! + size[node]!) / 2 + space
    offsets.push(offset)
  })
  const blocks: { sum: number; weight: number; count: number }[] = []
  goals.forEach((goal, index) => {
    const weight = weights?.[index] ?? 1
    let block = { sum: (goal - offsets[index]!) * weight, weight, count: 1 }
    for (;;) {
      const last = blocks[blocks.length - 1]
      if (!last || last.sum / last.weight < block.sum / block.weight) break
      blocks.pop()
      block = {
        sum: last.sum + block.sum,
        weight: last.weight + block.weight,
        count: last.count + block.count
      }
    }
    blocks.push(block)
  })
  let index = 0
  for (const { sum, weight, count } of blocks)
    for (let member = 0; member < count; member++, index++)
      place[row[index]!] = sum / weight + offsets[index]!
}

interface Neighbor {
  readonly node: number
  readonly weight: number
}

/**
 * Counts crossings between edges that connect the same two ranks. With weights,
 * a crossing counts as much as both edges multiplied.
 */
function countCrossings(
  rows: readonly (readonly number[])[],
  after: readonly (readonly Neighbor[])[],
  rankOf: Int32Array
): number {
  const position = new Uint32Array(rankOf.length)
  for (const row of rows) row.forEach((node, index) => (position[node] = index))
  let crossings = 0
  for (const row of rows) {
    /** For each later rank, how many edges end at or before a position. */
    const trees = new Map<number, { tree: Float64Array; total: number }>()
    for (const node of row) {
      const targets = after[node]!
      for (const { node: target, weight } of targets) {
        const rank = rankOf[target]!
        const found = trees.get(rank)
        if (!found) continue
        let covered = 0
        for (let at = position[target]! + 1; at > 0; at -= at & -at)
          covered += found.tree[at]!
        crossings += (found.total - covered) * weight
      }
      for (const { node: target, weight } of targets) {
        const rank = rankOf[target]!
        let found = trees.get(rank)
        if (!found) {
          found = { tree: new Float64Array(rows[rank]!.length + 1), total: 0 }
          trees.set(rank, found)
        }
        found.total += weight
        for (
          let at = position[target]! + 1;
          at < found.tree.length;
          at += at & -at
        )
          found.tree[at]! += weight
      }
    }
  }
  return crossings
}

/** Middles of ranks that stand one after the other, each as long as needed. */
export function rankCenters(
  members: readonly (readonly number[])[],
  size: Float64Array,
  space: number
): {
  readonly start: number
  readonly center: number
  readonly length: number
}[] {
  let start = 0
  return members.map((nodes) => {
    let length = 0
    for (const node of nodes) length = Math.max(length, size[node]!)
    const rank = { start, center: start + length / 2, length }
    start += length + space
    return rank
  })
}
