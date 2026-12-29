import { isDue, type Work } from './slices.js'

/** The nodes as numbers, with the values that decide how close they can get. */
export interface TightenInput {
  readonly count: number
  /** Nodes that `weight` pulls into one line. */
  readonly links: readonly TightenLink[]
  /** Pairs of neighbors in a rank with the least distance of their centers. */
  readonly gaps: readonly TightenGap[]
}

export interface TightenLink {
  readonly a: number
  readonly b: number
  readonly weight: number
  /** How far right of `b` the link pulls `a`. Default 0. */
  readonly offset?: number
}

export interface TightenGap {
  readonly left: number
  readonly right: number
  readonly distance: number
}

/** Nodes from which a tree lets the smaller ones go first. */
const LARGE_TREE = 4_000

/** Differences below this are rounding, in world units. */
const TINY = 1e-7
/** Looked at edges per node and edge, after which the result is good enough. */
const WORK_PER_ITEM = 1_500
const MAX_WORK = 30_000_000
/** Nodes among which the next step takes the best one, if there is any. */
const NODES_AT_ONCE = 300

/**
 * Moves nodes across the ranks until the edges are as short as they can get
 * without a change of the order: the weighted sum of the distances is minimal.
 * It starts from places that respect all gaps, and every step keeps them, so it
 * can stop at any time.
 *
 * This is the network simplex method that Graphviz uses for the same task. A
 * tree of links and gaps without any room left holds the nodes together. The
 * step finds a branch of the tree that the links pull away, and moves it until
 * they no longer do or until a neighbor is in the way. Passing the other end of
 * a link only changes the pull, so one step can go past many of them.
 */
export function* tighten(
  { count, links, gaps }: TightenInput,
  x: Float64Array
): Work {
  const linkCount = links.length
  const edgeCount = linkCount + gaps.length
  // Links first, then gaps with their left node as `from`.
  const from = new Int32Array(edgeCount)
  const to = new Int32Array(edgeCount)
  /** Weight of a link, distance of a gap. */
  const value = new Float64Array(edgeCount)
  const offset = new Float64Array(linkCount)
  links.forEach(({ a, b, weight, offset: by = 0 }, edge) => {
    offset[edge] = by
    from[edge] = a
    to[edge] = b
    value[edge] = weight
  })
  gaps.forEach(({ left, right, distance }, index) => {
    const edge = linkCount + index
    from[edge] = left
    to[edge] = right
    value[edge] = distance
  })
  if (isDue()) yield
  const { offsets, items: edgesAt } = incidence(count, from, to)
  const isLink = (edge: number) => edge < linkCount
  const otherEnd = (edge: number, node: number) =>
    from[edge] === node ? to[edge] : from[edge]

  /** Where `from` of a link lies as seen from `to`: 1 right, -1 left. */
  const side = new Int8Array(edgeCount)
  const inTree = new Uint8Array(edgeCount)
  /** The first edge on the way to the root of the tree, or -1. */
  const edgeUp = new Int32Array(count).fill(-1)
  /** The pull on a node and everything below it. */
  const sum = new Float64Array(count)
  const addUp = (node: number, change: number): void => {
    for (let at = node; ; at = otherEnd(edgeUp[at], at)) {
      sum[at] += change
      if (edgeUp[at] === -1) return
    }
  }
  const setSide = (link: number, next: number): void => {
    const change = (next - side[link]) * value[link]
    side[link] = next
    addUp(from[link], change)
    addUp(to[link], -change)
  }
  /** Room before a gap or a link has no length, never negative. */
  const room = (edge: number): number =>
    Math.max(
      0,
      isLink(edge)
        ? Math.abs(x[from[edge]] - x[to[edge]] - offset[edge])
        : x[to[edge]] - x[from[edge]] - value[edge]
    )

  const treeAt = Array.from({ length: count }, (): number[] => [])
  const hold = (edge: number): void => {
    if (isLink(edge)) setSide(edge, 0)
    inTree[edge] = 1
  }
  const join = (edge: number): void => {
    hold(edge)
    treeAt[from[edge]].push(edge)
    treeAt[to[edge]].push(edge)
  }
  for (let link = 0; link < linkCount; link += 1)
    setSide(link, x[from[link]] - offset[link] < x[to[link]] ? -1 : 1)

  const inside = new Uint8Array(count)
  const branch: number[] = []
  let work = 0
  /** Collects the nodes of a whole tree. */
  const collect = (first: number): void => {
    for (const node of branch) inside[node] = 0
    branch.length = 0
    branch.push(first)
    inside[first] = 1
    for (const node of branch)
      for (const edge of treeAt[node]) {
        const other = otherEnd(edge, node)
        if (inside[other]) continue
        inside[other] = 1
        branch.push(other)
      }
  }

  // Edges ahead of the branch, as a heap with the closest one first. Most
  // branches stop at one of the first, so sorting all would be too much.
  const stops = new Int32Array(edgeCount)
  const stopAt = new Float64Array(edgeCount)
  let stopCount = 0
  const isCloser = (a: number, b: number): boolean =>
    stopAt[a] < stopAt[b] || (stopAt[a] === stopAt[b] && a > b)
  const sink = (edge: number, start: number): void => {
    let at = start
    for (;;) {
      let next = 2 * at + 1
      if (next >= stopCount) break
      if (next + 1 < stopCount && isCloser(stops[next + 1], stops[next]))
        next += 1
      if (!isCloser(stops[next], edge)) break
      stops[at] = stops[next]
      at = next
    }
    stops[at] = edge
  }
  /** How far the last move went. */
  let slid = 0
  /**
   * Moves the branch in one direction as long as that makes the edges shorter,
   * or as long as it costs nothing with `isFree`. Returns the edge that has no
   * room left then, or -1 when nothing ends the way.
   */
  const slide = (direction: number, slope: number, isFree: boolean): number => {
    stopCount = 0
    for (const node of branch)
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const edge = edgesAt[i]
        work += 1
        if (inTree[edge] || inside[otherEnd(edge, node)]) continue
        const isFrom = from[edge] === node
        // Only what lies ahead can stop the branch.
        const ahead = isLink(edge)
          ? (isFrom ? -side[edge] : side[edge]) === direction
          : (isFrom ? 1 : -1) === direction
        if (!ahead) continue
        stopAt[edge] = room(edge)
        stops[stopCount++] = edge
      }
    for (let at = (stopCount >> 1) - 1; at >= 0; at -= 1) sink(stops[at], at)
    let rest = slope
    while (stopCount > 0) {
      const edge = stops[0]
      stopCount -= 1
      if (stopCount > 0) sink(stops[stopCount], 0)
      if (isLink(edge)) {
        rest += 2 * value[edge]
        if (rest < -TINY || (isFree && rest <= TINY)) {
          setSide(edge, -side[edge])
          continue
        }
      }
      slid = direction * stopAt[edge]
      for (const node of branch) x[node] += slid
      return edge
    }
    return -1
  }

  // What has no room at the start already holds together.
  const group = Int32Array.from({ length: count }, (_, node) => node)
  const find = (node: number): number => {
    while (group[node] !== node) node = group[node] = group[group[node]]
    return node
  }
  for (let edge = 0; edge < edgeCount; edge += 1) {
    const a = find(from[edge])
    const b = find(to[edge])
    if (a === b || room(edge) > TINY) continue
    group[a] = b
    join(edge)
  }
  if (isDue()) yield
  const waiting: number[] = []
  for (let node = 0; node < count; node += 1)
    if (find(node) === node) waiting.push(node)
  const size = new Int32Array(count)
  for (let node = 0; node < count; node += 1) size[find(node)] += 1
  let trees = waiting.length
  // A large tree waits until the small ones are done. Most of them join it, so
  // it does not have to move again and again.
  const firstRound = trees
  for (let next = 0; trees > 1; next += 1) {
    const root = waiting[next]
    if (find(root) !== root) continue
    if (next < firstRound && size[root] > LARGE_TREE) {
      waiting.push(root)
      continue
    }
    if (isDue()) yield
    collect(root)
    let slope = 0
    for (const node of branch) slope += sum[node]
    const direction = slope > 0 ? -1 : 1
    let edge = slide(direction, -Math.abs(slope), true)
    if (edge === -1) edge = slide(-direction, Math.abs(slope), true)
    // Nothing connects this part with the rest.
    if (edge === -1) return
    const other = find(from[edge]) === root ? to[edge] : from[edge]
    join(edge)
    const joined = find(other)
    group[root] = joined
    size[joined] += size[root]
    trees -= 1
  }

  // From here on, all nodes hang on the first one.
  collect(0)
  // From then on, every node knows the nodes that hang on it.
  const firstBelow = new Int32Array(count).fill(-1)
  const next = new Int32Array(count).fill(-1)
  const previous = new Int32Array(count).fill(-1)
  const attach = (node: number, above: number): void => {
    const other = firstBelow[above]
    previous[node] = -1
    next[node] = other
    if (other !== -1) previous[other] = node
    firstBelow[above] = node
  }
  const detach = (node: number, above: number): void => {
    const before = previous[node]
    const after = next[node]
    if (before === -1) firstBelow[above] = after
    else next[before] = after
    if (after !== -1) previous[after] = before
  }
  for (const node of branch)
    for (const edge of treeAt[node]) {
      if (edge === edgeUp[node]) continue
      const below = otherEnd(edge, node)
      edgeUp[below] = edge
      attach(below, node)
    }
  /** Whether the branch is what hangs on the moved node, or all the rest. */
  let isBelow = true
  const rest: number[] = []
  /**
   * Collects the smaller one of two parts: everything that hangs on a node, and
   * all other nodes. Moving one to the right is the same as moving the other
   * one to the left. Both grow in turns, so this ends with the smaller one.
   */
  const collectSmaller = (top: number, above: number): void => {
    for (const node of branch) inside[node] = 0
    branch.length = 0
    rest.length = 0
    branch.push(top)
    rest.push(above)
    inside[top] = 1
    inside[above] = 2
    for (let at = 0; ; at += 1) {
      isBelow = at === branch.length
      if (isBelow || at === rest.length) break
      for (let node = firstBelow[branch[at]]; node !== -1; node = next[node]) {
        inside[node] = 1
        branch.push(node)
      }
      const node = rest[at]
      for (let below = firstBelow[node]; below !== -1; below = next[below]) {
        if (inside[below]) continue
        inside[below] = 2
        rest.push(below)
      }
      const edge = edgeUp[node]
      if (edge === -1 || inside[otherEnd(edge, node)]) continue
      inside[otherEnd(edge, node)] = 2
      rest.push(otherEnd(edge, node))
    }
    if (!isBelow) {
      for (const node of branch) inside[node] = 0
      branch.length = 0
      for (const node of rest) {
        inside[node] = 1
        branch.push(node)
      }
    } else for (const node of rest) inside[node] = 0
  }
  for (let at = count - 1; at > 0; at -= 1)
    sum[otherEnd(edgeUp[branch[at]], branch[at])] += sum[branch[at]]

  /** What a move to the right or left costs, for a branch and its tree edge. */
  const slopeOf = (node: number, direction: number): number => {
    const edge = edgeUp[node]
    if (isLink(edge)) return direction * sum[node] + value[edge]
    // A gap only lets the right node go right and the left one go left.
    const free = to[edge] === node ? 1 : -1
    return direction === free ? direction * sum[node] : Infinity
  }

  const start = x[0]
  /** The first node keeps its place, whichever part moved. */
  const moveBack = (): void => {
    const by = start - x[0]
    if (by !== 0) for (let node = 0; node < count; node += 1) x[node] += by
  }
  const limit = Math.min(MAX_WORK, (count + edgeCount) * WORK_PER_ITEM)
  /** Moves a branch and hangs it up where it gets stuck. */
  const move = (top: number, direction: number, slope: number): number => {
    const leaving = edgeUp[top]
    const above = otherEnd(leaving, top)
    inTree[leaving] = 0
    detach(top, above)
    collectSmaller(top, above)
    addUp(above, -sum[top])
    edgeUp[top] = -1
    if (isLink(leaving))
      setSide(leaving, from[leaving] === top ? direction : -direction)
    const entering = slide(isBelow ? direction : -direction, slope, false)
    if (entering === -1) return -1
    hold(entering)
    hang(entering)
    return entering
  }
  /** Turns the way from the old top of the branch to its new one around. */
  const hang = (entering: number): void => {
    const isFrom = (inside[from[entering]] === 1) === isBelow
    let node = isFrom ? from[entering] : to[entering]
    let edge = entering
    let below = 0
    for (;;) {
      const old = edgeUp[node]
      const own = sum[node]
      sum[node] = own - below
      below = own
      if (old !== -1) detach(node, otherEnd(old, node))
      attach(node, otherEnd(edge, node))
      edgeUp[node] = edge
      if (old === -1) break
      edge = old
      node = otherEnd(old, node)
    }
    // Every node on the way carries all nodes behind it, and the new top all.
    for (; edge !== entering;) {
      const child = node
      node = otherEnd(edgeUp[child], child)
      edge = edgeUp[node]
      sum[node] += sum[child]
    }
    const top = isFrom ? from[entering] : to[entering]
    addUp(otherEnd(entering, top), sum[top])
  }
  // The best step of all would need fewer steps, but a look at every node.
  let looking = 0
  while (work < limit) {
    if (isDue()) yield
    let steepest = -TINY
    let top = -1
    for (let looked = 0; looked < count; looked += 1) {
      if (top !== -1 && looked % NODES_AT_ONCE === 0) break
      const node = looking
      looking = node + 1 === count ? 0 : node + 1
      work += 1
      const edge = edgeUp[node]
      if (edge === -1) continue
      const pull = sum[node]
      const slope =
        edge < linkCount
          ? value[edge] - Math.abs(pull)
          : to[edge] === node
            ? pull
            : -pull
      if (slope >= steepest) continue
      steepest = slope
      top = node
    }
    if (top === -1) break
    if (move(top, sum[top] < 0 ? 1 : -1, steepest) === -1) {
      moveBack()
      return
    }
  }

  // Many places can be equally good. The middle of them looks balanced.
  const isLoose = new Uint8Array(edgeCount)
  for (let node = 0; node < count; node += 1)
    for (const direction of [1, -1]) {
      const edge = edgeUp[node]
      if (
        edge === -1 ||
        isLoose[edge] ||
        Math.abs(slopeOf(node, direction)) > TINY
      )
        continue
      if (isDue()) yield
      const entering = move(node, direction, 0)
      if (entering === -1) {
        moveBack()
        return
      }
      // It hangs on an edge with room now, which must not move once more.
      isLoose[entering] = 1
      for (const member of branch) x[member] -= slid / 2
      break
    }
  moveBack()
}

function incidence(count: number, from: Int32Array, to: Int32Array) {
  const offsets = new Int32Array(count + 1)
  for (const ends of [from, to]) for (const node of ends) offsets[node + 1] += 1
  for (let i = 0; i < count; i += 1) offsets[i + 1] += offsets[i]
  const cursor = offsets.slice(0, count)
  const items = new Int32Array(2 * from.length)
  for (let edge = 0; edge < from.length; edge += 1) {
    items[cursor[from[edge]]++] = edge
    items[cursor[to[edge]]++] = edge
  }
  return { offsets, items }
}
