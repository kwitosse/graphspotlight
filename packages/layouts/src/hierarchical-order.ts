import type { graphlib } from '@dagrejs/dagre'

/** Edge visits that the search may take. This bounds its time on any device. */
const MAX_WORK = 300_000
/** Different starts, apart from the order of the input. */
const MAX_STARTS = 8
/** Passes over all ranks without a better order before a start gives up. */
const PATIENCE = 4
const MAX_SWEEPS = 24

type Link = readonly [other: number, weight: number]

interface Candidate {
  readonly ranks: readonly (readonly number[])[]
  readonly crossings: number
}

/**
 * Orders the nodes of every rank so that few edges cross. It starts from the
 * order of the input, so siblings keep it unless another order has fewer
 * crossings. More starts follow while the work allows it. The same graph always
 * gets the same order.
 *
 * `inputIndex` tells the place of a node in the input. Dagre adds nodes of its
 * own where an edge passes a rank. They take the place of the edge's target.
 */
export function orderRanks(
  graph: graphlib.Graph,
  inputIndex: (key: string) => number | undefined
): void {
  const keys: readonly string[] = graph.nodes()
  const indexes = new Map(keys.map((key, index) => [key, index]))
  const count = keys.length
  const rankOf = new Int32Array(count)
  const wanted = new Float64Array(count)
  let rankCount = 0
  keys.forEach((key, index) => {
    const node = graph.node(key)
    rankOf[index] = node.rank
    rankCount = Math.max(rankCount, node.rank + 1)
    // An edge that Dagre turned around belongs to its real target all the same.
    const edge = node.edgeObj as
      { readonly v: string; readonly w: string } | undefined
    const own = inputIndex(key)
    const target = edge && inputIndex(edge.w)
    wanted[index] = own ?? target ?? count + index
  })
  const above: Link[][] = keys.map(() => [])
  const below: Link[][] = keys.map(() => [])
  let edgeCount = 0
  for (const edge of graph.edges()) {
    const from = indexes.get(edge.v)!
    const to = indexes.get(edge.w)!
    const { weight }: { weight: number } = graph.edge(edge)
    below[from].push([to, weight])
    above[to].push([from, weight])
    edgeCount++
  }

  const place = new Int32Array(count)
  const inputOrder = Array.from({ length: count }, (_, index) => index).sort(
    (a, b) => wanted[a] - wanted[b] || a - b
  )
  for (const links of below) links.sort(([a], [b]) => wanted[a] - wanted[b])
  let work = 0
  let best: Candidate | undefined
  let random = 1
  for (let start = 0; start <= MAX_STARTS; start++) {
    const found = improve(
      start === 0 ? firstOrder(inputOrder) : firstOrder(shuffle(inputOrder)),
      start % 2 === 1
    )
    if (best === undefined || found.crossings < best.crossings) best = found
    // One more start costs about as much as the ones so far.
    if (best.crossings === 0 || work + work / (start + 1) > MAX_WORK) break
  }
  const mirrored = {
    ...best!,
    ranks: best!.ranks.map((rank) => [...rank].reverse())
  }
  const chosen = [best!, mirrored]
    .map(settle)
    .map((ranks) => ({ ranks, turned: countTurned(ranks) }))
    .reduce((a, b) => (b.turned < a.turned ? b : a))
  for (const rank of chosen.ranks)
    rank.forEach((node, at) => {
      graph.node(keys[node]).order = at
    })

  /** Follows the edges down from each node, so that families stay together. */
  function firstOrder(order: readonly number[]): number[][] {
    const ranks = Array.from({ length: rankCount }, (): number[] => [])
    const seen = new Uint8Array(count)
    const open = [...order].sort((a, b) => rankOf[b] - rankOf[a]).reverse()
    const position = new Int32Array(count)
    order.forEach((node, at) => (position[node] = at))
    open.sort((a, b) => rankOf[a] - rankOf[b] || position[a] - position[b])
    for (const first of open) {
      const stack = [first]
      while (stack.length > 0) {
        const node = stack.pop()!
        if (seen[node]) continue
        seen[node] = 1
        ranks[rankOf[node]].push(node)
        const next = below[node].map(([other]) => other)
        next.sort((a, b) => position[b] - position[a])
        stack.push(...next)
      }
    }
    return ranks
  }

  /** Sorts ranks by their neighbors, down and up, until nothing gets better. */
  function improve(ranks: number[][], reverseTies: boolean): Candidate {
    remember(ranks)
    let crossings = countCrossings(ranks)
    let found: Candidate = { ranks: ranks.map((rank) => [...rank]), crossings }
    let idle = 0
    for (
      let sweep = 0;
      sweep < MAX_SWEEPS && idle < PATIENCE && found.crossings > 0;
      sweep++
    ) {
      const down = sweep % 2 === 0
      const links = down ? above : below
      for (let step = 1; step < rankCount; step++) {
        const rank = ranks[down ? step : rankCount - 1 - step]
        sortByNeighbors(rank, links, reverseTies && sweep % 4 >= 2)
      }
      for (const rank of ranks) exchange(rank)
      crossings = countCrossings(ranks)
      if (crossings < found.crossings) {
        found = { ranks: ranks.map((rank) => [...rank]), crossings }
        idle = 0
      } else idle++
    }
    return found
  }

  function remember(ranks: readonly (readonly number[])[]): void {
    for (const rank of ranks) rank.forEach((node, at) => (place[node] = at))
  }

  /** Nodes without a neighbor on this side stay where they are. */
  function sortByNeighbors(
    rank: number[],
    links: readonly (readonly Link[])[],
    reverseTies: boolean
  ): void {
    const middle = new Map<number, number>()
    for (const node of rank) {
      if (links[node].length === 0) continue
      let sum = 0
      let total = 0
      for (const [other, weight] of links[node]) {
        sum += place[other] * weight
        total += weight
      }
      work += links[node].length
      middle.set(node, sum / total)
    }
    const sorted = rank
      .filter((node) => middle.has(node))
      .sort(
        (a, b) =>
          middle.get(a)! - middle.get(b)! ||
          (reverseTies ? place[b] - place[a] : place[a] - place[b])
      )
    let next = 0
    rank.forEach((node, at) => {
      if (middle.has(node)) rank[at] = sorted[next++]
    })
    rank.forEach((node, at) => (place[node] = at))
  }

  /** Swaps neighbors in a rank as long as that removes crossings. */
  function exchange(rank: number[], tieByInput = false): void {
    const sides = new Map(
      rank.map((node) => [node, [inOrder(above[node]), inOrder(below[node])]])
    )
    let improved = true
    for (let round = 0; improved && round < rank.length; round++) {
      improved = false
      for (let at = 1; at < rank.length; at++) {
        const left = rank[at - 1]
        const right = rank[at]
        let gain = 0
        for (const side of [0, 1]) {
          const a = sides.get(left)![side]
          const b = sides.get(right)![side]
          if (a.length > 0 && b.length > 0) gain += swapGain(a, b)
          work += a.length + b.length
        }
        if (
          gain > 0 ||
          (tieByInput && gain === 0 && wanted[left] > wanted[right])
        ) {
          rank[at - 1] = right
          rank[at] = left
          improved = true
        }
      }
    }
    rank.forEach((node, at) => (place[node] = at))
  }

  function inOrder(links: readonly Link[]): Link[] {
    return links
      .map(([other, weight]): Link => [place[other], weight])
      .sort(([a], [b]) => a - b)
  }

  /** Puts siblings back into the order of the input where nothing crosses. */
  function settle({ ranks }: Candidate): number[][] {
    const settled = ranks.map((rank) => [...rank])
    remember(settled)
    for (const rank of settled) exchange(rank, true)
    return settled
  }

  /** Neighboring children of one node against the order of the input. */
  function countTurned(ranks: readonly (readonly number[])[]): number {
    remember(ranks)
    let turned = 0
    for (const links of below) {
      const children = links
        .map(([other]) => other)
        .sort((a, b) => place[a] - place[b])
      for (let at = 1; at < children.length; at++)
        if (wanted[children[at - 1]] > wanted[children[at]]) turned++
    }
    return turned
  }

  function countCrossings(ranks: readonly (readonly number[])[]): number {
    let total = 0
    work += edgeCount
    for (let index = 1; index < rankCount; index++) {
      const size = ranks[index].length
      const sums = new Float64Array(size + 1)
      let passed = 0
      for (const node of ranks[index - 1]) {
        const links = inOrder(below[node])
        // The edges of one node do not cross each other.
        for (const [at, weight] of links) {
          let before = 0
          for (let slot = at + 1; slot > 0; slot -= slot & -slot)
            before += sums[slot]
          total += weight * (passed - before)
        }
        for (const [at, weight] of links) {
          passed += weight
          for (let slot = at + 1; slot <= size; slot += slot & -slot)
            sums[slot] += weight
        }
      }
    }
    return total
  }

  function shuffle(nodes: readonly number[]): number[] {
    const result = [...nodes]
    for (let at = result.length - 1; at > 0; at--) {
      random = (random * 48271) % 2147483647
      const other = random % (at + 1)
      ;[result[at], result[other]] = [result[other], result[at]]
    }
    return result
  }
}

/** Crossings between the edges of two neighbors, minus those after a swap. */
function swapGain(left: readonly Link[], right: readonly Link[]): number {
  let gain = 0
  let from = 0
  let smaller = 0
  let total = 0
  for (const [, weight] of right) total += weight
  // For each edge of the left node, compare the edges of the right one before
  // and after it.
  for (const [place, weight] of left) {
    while (from < right.length && right[from][0] < place)
      smaller += right[from++][1]
    let same = 0
    for (let at = from; at < right.length && right[at][0] === place; at++)
      same += right[at][1]
    gain += weight * (smaller - (total - smaller - same))
  }
  return gain
}
