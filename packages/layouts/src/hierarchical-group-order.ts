import type { SiftingCore, SiftingUnits } from './hierarchical-crossings.js'

/** The groups of a layered graph as numbers. */
export interface OrderTree {
  /** The group of each node, with 0 for the space around all groups. */
  readonly ownerOf: Int32Array
  /** The group around each one. It has a smaller number. -1 around all. */
  readonly parentOf: Int32Array
  /** The first and the last rank of each group. */
  readonly first: Int32Array
  readonly last: Int32Array
}

/** How many crossings are as bad as an edge through a foreign group. */
const GROUP_COST = 12

/**
 * Lets whole groups take part in the search for an order.
 *
 * The order of all blocks stays one list, in which the blocks of a group follow
 * each other. So a block or a group only moves among those with the same group
 * around them, and it passes a whole group at once. What that gains is the sum
 * over the pairs of blocks that the search remembers anyway. Only an edge inside
 * each of the two groups needs care: when both pass, their edges cross as little
 * as before, but the sum counts them.
 */
export function createGroupUnits(
  { ownerOf, parentOf, first, last }: OrderTree,
  core: SiftingCore
): SiftingUnits {
  const { size, blocks, order, column, rank, rankStart, line } = core
  const { down, blockOf, index, row, change, isLong, place } = core
  const groupCount = parentOf.length
  const unitCount = size + groupCount
  /** The group around a block, or around a group behind all blocks. */
  const around = new Int32Array(unitCount)
  const firstRank = new Int32Array(unitCount)
  const lastRank = new Int32Array(unitCount)
  const leaves = new Int32Array(unitCount).fill(1)
  /** The column of the first block. */
  const low = new Int32Array(unitCount)
  const children = Array.from({ length: groupCount }, (): number[] => [])
  blocks.forEach((nodes, block) => {
    around[block] = ownerOf[nodes[0]]
    firstRank[block] = rank[nodes[0]]
    lastRank[block] = rank[nodes[nodes.length - 1]]
  })
  leaves.fill(0, size)
  for (let group = 0; group < groupCount; group++) {
    around[size + group] = parentOf[group]
    firstRank[size + group] = first[group]
    lastRank[size + group] = last[group]
  }
  for (let unit = 0; unit < unitCount; unit++)
    if (around[unit] >= 0) children[around[unit]].push(unit)
  for (let group = groupCount - 1; group > 0; group--) {
    for (const unit of children[group]) leaves[size + group] += leaves[unit]
  }
  for (const unit of children[0]) leaves[size] += leaves[unit]

  /** The unit with this group around it that has the block. */
  const unitIn = (group: number, block: number): number => {
    let unit = block
    while (around[unit] !== group) {
      if (around[unit] < 0) return -1
      unit = size + around[unit]
    }
    return unit
  }
  const has = (unit: number, block: number): boolean =>
    column[block] >= lowOf(unit) && column[block] < lowOf(unit) + leaves[unit]
  const lowOf = (unit: number) => (unit < size ? column[unit] : low[unit])

  // Edges by the gap below their upper node. An edge in a group is there with
  // `both`, one that also stays in a block only with `all`.
  const gapCount = rankStart.length - 1
  const both = new Float64Array(groupCount * gapCount)
  const all = new Float64Array(groupCount * gapCount)
  /** The edges that leave a unit: the block at the other end, gap and weight. */
  const leaving = Array.from({ length: unitCount }, (): number[] => [])
  const links: number[] = []
  for (const node of line) {
    const source = blockOf[node]
    for (let link = down.start[node]; link < down.start[node + 1]; link++) {
      const target = blockOf[down.others[link]]
      const weight = down.weights[link]
      const gap = rank[node]
      const inside = new Set<number>()
      for (let at = around[target]; at >= 0; at = parentOf[at]) inside.add(at)
      let common = around[source]
      while (!inside.has(common)) common = parentOf[common]
      for (let at = common; at >= 0; at = parentOf[at]) {
        all[at * gapCount + gap] += weight
        if (source !== target) both[at * gapCount + gap] += weight
      }
      if (source === target) continue
      links.push(source, target, gap)
      for (const [from, to] of [
        [source, target],
        [target, source]
      ])
        for (let unit = from; ; unit = size + around[unit]) {
          leaving[unit].push(to, gap, weight)
          if (around[unit] === common) break
        }
    }
  }

  /** More crossings that the sum of all pairs counts for two units. */
  const countedTwice = (unit: number, other: number): number => {
    if (unit < size) return 0
    let sum = 0
    const from = Math.max(firstRank[unit], firstRank[other])
    const to = Math.min(lastRank[unit], lastRank[other])
    for (let gap = from; gap < to; gap++)
      sum +=
        both[(unit - size) * gapCount + gap] *
        (other < size
          ? core.insideDown[blocks[other][gap - firstRank[other]]]
          : all[(other - size) * gapCount + gap])
    return 2 * sum
  }

  /** Edges of a unit that run through a group once it passed to the right. */
  const passing = (unit: number, group: number): number => {
    if (group < size) return 0
    const edges = leaving[unit]
    const from = low[group]
    const end = from + leaves[group]
    const start = firstRank[group]
    const stop = lastRank[group]
    let sum = 0
    for (let at = 0; at < edges.length; at += 3) {
      const gap = edges[at + 1]
      if (gap < start || gap >= stop) continue
      const other = column[edges[at]]
      if (other < from) sum += edges[at + 2]
      else if (other >= end) sum -= edges[at + 2]
    }
    core.count(edges.length / 3)
    return sum
  }
  const passCost = (unit: number, other: number): number =>
    unit < size && other < size
      ? 0
      : GROUP_COST * (passing(unit, other) - passing(other, unit))

  // The units around the moved one, from left to right.
  const siblings: number[] = []
  const siblingAt = new Int32Array(size)
  const sums = new Float64Array(unitCount)
  /** Adds up what each unit beside this one gains or costs when it passes. */
  const look = (unit: number): number => {
    const own = listSiblings(unit)
    const from = low[size + around[unit]]
    const end = from + leaves[size + around[unit]]
    sums.fill(0, 0, siblings.length)
    const first = lowOf(unit)
    for (let at = first; at < first + leaves[unit]; at++) {
      const block = order[at]
      core.prepare(block)
      const cells = row[block]
      if (isLong[block]) {
        core.count(end - from)
        for (let to = from; to < end; to++)
          sums[siblingAt[to]] += change[cells + order[to]]
        continue
      }
      const node = blocks[block][0]
      const start = rankStart[rank[node]]
      const stop = rankStart[rank[node] + 1]
      let slot = place[node]
      while (slot > start && column[blockOf[line[slot - 1]]] >= from) slot--
      for (; slot < stop; slot++) {
        const other = line[slot]
        const to = column[blockOf[other]]
        if (to >= end) break
        sums[siblingAt[to]] += change[cells + index[other]]
      }
      core.count(stop - start)
    }
    return own
  }
  /** Lists all units with the same group around them. */
  const listSiblings = (unit: number): number => {
    const group = around[unit]
    const from = low[size + group]
    const end = from + leaves[size + group]
    siblings.length = 0
    let own = -1
    for (let at = from; at < end;) {
      const other = unitIn(group, order[at])
      if (other === unit) own = siblings.length
      const next = at + leaves[other]
      siblingAt.fill(siblings.length, at, next)
      siblings.push(other)
      at = next
    }
    return own
  }
  const meets = (unit: number, other: number): boolean =>
    firstRank[unit] <= lastRank[other] && firstRank[other] <= lastRank[unit]
  /** The change in crossings when a unit passes the one at this place. */
  const costOf = (unit: number, at: number, step: number): number => {
    const other = siblings[at]
    if (!meets(unit, other)) return 0
    return step * (sums[at] + passCost(unit, other)) - countedTwice(unit, other)
  }

  /**
   * The same as `look` for a single block, which is much quicker: it only
   * visits what is in its ranks. Returns the unit to pass, or itself.
   */
  let gained = 0
  const findPlace = (block: number): number => {
    core.prepare(block)
    const group = around[block]
    const cells = row[block]
    let target = block
    let least = 0
    gained = 0
    const own = isLong[block] ? column[block] : place[blocks[block][0]]
    const node = blocks[block][0]
    const from = isLong[block] ? low[size + group] : rankStart[rank[node]]
    const end = isLong[block]
      ? from + leaves[size + group]
      : rankStart[rank[node] + 1]
    for (let step = -1; step <= 1; step += 2) {
      let crossings = 0
      for (let at = own + step; at >= from && at < end;) {
        const first = isLong[block] ? order[at] : blockOf[line[at]]
        const unit = unitIn(group, first)
        if (unit < 0) break
        let sum = 0
        if (isLong[block]) {
          for (let left = leaves[unit]; left > 0; left--, at += step)
            sum += change[cells + order[at]]
        } else {
          const start = lowOf(unit)
          const stop = start + leaves[unit]
          for (; at >= from && at < end; at += step) {
            const other = column[blockOf[line[at]]]
            if (other < start || other >= stop) break
            sum += change[cells + index[line[at]]]
          }
        }
        if (unit >= size) {
          if (!meets(block, unit)) continue
          sum += passCost(block, unit)
        }
        crossings += step * sum
        const distance = Math.abs(at - own)
        if (
          crossings > gained ||
          (crossings === gained && (target === block || distance >= least))
        )
          continue
        gained = crossings
        least = distance
        target = unit
      }
    }
    core.count(end - from)
    return target
  }

  /** Moves the unit at a place in `siblings` to another one. */
  const move = (own: number, to: number): void => {
    if (own === to) return
    const unit = siblings[own]
    const step = to < own ? -1 : 1
    const start = lowOf(unit)
    const width = leaves[unit]
    let passed = 0
    for (let at = own; at !== to;) {
      at += step
      shift(siblings[at], -step * width)
      passed += leaves[siblings[at]]
    }
    shift(unit, step * passed)
    for (const other of siblings) if (meets(unit, other)) core.reopen(other)
    // The same result either way, so the fewer blocks move.
    const [left, right] = step > 0 ? [width, passed] : [passed, width]
    const from = step > 0 ? start : start - passed
    if (left <= right)
      for (let count = left; count > 0; count--)
        core.moveTo(order[from + count - 1], from + count - 1 + right)
    else
      for (let count = 0; count < right; count++)
        core.moveTo(order[from + left + count], from + count)
  }
  const shift = (unit: number, by: number): void => {
    if (unit < size) return
    low[unit] += by
    for (const inner of children[unit - size]) shift(inner, by)
  }

  return {
    unitCount,
    around,

    arrange(middle) {
      const at = new Float64Array(unitCount)
      for (let block = 0; block < size; block++) at[block] = middle[block]
      for (let group = groupCount - 1; group >= 0; group--) {
        const units = children[group]
        let sum = 0
        let count = 0
        for (const unit of units) {
          if (unit < size && core.isPlace[blocks[unit][0]]) continue
          sum += at[unit]
          count++
        }
        at[size + group] = sum / count
        units.sort((a, b) => at[a] - at[b] || a - b)
      }
      let next = 0
      const visit = (unit: number): void => {
        low[unit] = next
        if (unit < size) order[next++] = unit
        else children[unit - size].forEach(visit)
      }
      visit(size)
    },

    restore() {
      low.fill(size, size)
      for (let at = size - 1; at >= 0; at--)
        for (let group = around[order[at]]; group >= 0; group = parentOf[group])
          low[size + group] = at
    },

    improve(unit) {
      if (around[unit] < 0) return 0
      if (unit < size) {
        const target = findPlace(unit)
        if (target === unit) return 0
        const crossings = gained
        const own = listSiblings(unit)
        move(own, siblings.indexOf(target))
        return crossings
      }
      const own = look(unit)
      let best = own
      let fewest = 0
      let least = 0
      for (const step of [-1, 1]) {
        let crossings = 0
        let distance = 0
        for (let at = own + step; at >= 0 && at < siblings.length; at += step) {
          crossings += costOf(unit, at, step)
          distance += leaves[siblings[at]]
          if (
            crossings > fewest ||
            (crossings === fewest && (best === own || distance >= least))
          )
            continue
          fewest = crossings
          least = distance
          best = at
        }
      }
      move(own, best)
      return fewest
    },

    movePast(block) {
      let unit = block
      const levels: number[] = []
      for (; around[unit] >= 0; unit = size + around[unit]) levels.push(unit)
      unit = core.anyOf(core.anyOf([levels, [block]]))
      const own = look(unit)
      const others = siblings.flatMap((other, at) =>
        at !== own && meets(unit, other) ? at : []
      )
      if (others.length === 0) return 0
      const to = core.anyOf(others)
      const step = to < own ? -1 : 1
      let crossings = 0
      for (let at = own; at !== to;)
        crossings += costOf(unit, (at += step), step)
      move(own, to)
      return crossings
    },

    findPasses() {
      const passes: number[][] = []
      for (let at = 0; at < links.length; at += 3) {
        const gap = links[at + 2]
        const [a, b] = [links[at], links[at + 1]]
        const left = Math.min(column[a], column[b])
        const right = Math.max(column[a], column[b])
        for (let unit = size + 1; unit < unitCount; unit++)
          if (
            gap >= firstRank[unit] &&
            gap < lastRank[unit] &&
            low[unit] > left &&
            low[unit] + leaves[unit] <= right &&
            !has(unit, a) &&
            !has(unit, b)
          )
            passes.push([a, b, order[low[unit]]])
      }
      return passes
    },
    passCost() {
      return GROUP_COST * this.findPasses().length
    },

    placeBetween(owner, above, below, gap) {
      const from = low[size + owner]
      const end = from + leaves[size + owner]
      const wanted = (column[above] + column[below]) / 2
      let crossings = 0
      let fewest = 0
      let best = from
      for (let at = from; at < end;) {
        const unit = unitIn(owner, order[at])
        const next = at + leaves[unit]
        if (
          (unit >= size || core.isPlace[blocks[unit][0]]) &&
          firstRank[unit] <= gap + 1 &&
          lastRank[unit] >= gap
        ) {
          let sum = 0
          if (firstRank[unit] <= gap)
            sum += column[above] < at ? 1 : column[above] < next ? 0 : -1
          if (lastRank[unit] > gap)
            sum += column[below] < at ? 1 : column[below] < next ? 0 : -1
          crossings += unit < size ? sum : GROUP_COST * sum
        }
        if (
          crossings < fewest ||
          (crossings === fewest &&
            Math.abs(next - wanted) <= Math.abs(best - wanted))
        ) {
          fewest = crossings
          best = next
        }
        at = next
      }
      return best - 0.5
    }
  }
}
