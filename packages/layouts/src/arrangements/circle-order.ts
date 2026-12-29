/** Above this size, only the first order counts. */
const MAX_ORDERED_NODES = 3000
/** Looked at edges, after which the order is good enough. */
const MAX_WORK = 8_000_000

/**
 * An order of nodes on a circle in which few lines between them cross. Nodes are
 * numbers from 0, and `neighbors` lists each pair at both ends.
 */
export function orderCircle(
  neighbors: readonly (readonly number[])[]
): number[] {
  const order = growOrder(neighbors)
  const count = order.length
  if (count < 4) return order
  const links = neighbors.reduce((sum, own) => sum + own.length, 0)
  const place = new Int32Array(count)
  /** How many neighbors of the moved node come before each place. */
  const before = new Int32Array(count + 1)
  const bySize = [...order].sort(
    (a, b) => neighbors[b]!.length - neighbors[a]!.length || a - b
  )
  let work = 0
  for (let moved = true; moved;) {
    moved = false
    for (const node of bySize) {
      work += links + count
      if (work > MAX_WORK) return order
      const from = order.indexOf(node)
      order.splice(from, 1)
      order.forEach((other, index) => (place[other] = index))
      before.fill(0)
      for (const other of neighbors[node]!) before[place[other]! + 1]!++
      for (let index = 1; index < count; index++)
        before[index]! += before[index - 1]!
      const own = neighbors[node]!.length
      let crossings = 0
      let fewest = 0
      let best = from
      // Once around the circle, past one other node at a time.
      for (let step = 0; step < count - 2; step++) {
        const at = (from + step) % (count - 1)
        const passed = order[at]!
        const isLinked = before[at + 1]! - before[at]!
        for (const other of neighbors[passed]!) {
          if (other === node) continue
          const end = place[other]!
          // Neighbors of the node between the passed one and this end.
          const first =
            end > at
              ? before[end]! - before[at + 1]!
              : own - before[at + 1]! + before[end]!
          const same = before[end + 1]! - before[end]!
          crossings += own - isLinked - same - 2 * first
        }
        if (crossings < fewest) {
          fewest = crossings
          best = (at + 1) % (count - 1)
        }
      }
      order.splice(best, 0, node)
      if (fewest < 0) moved = true
    }
  }
  return order
}

/**
 * Adds one node after the other at the end of a line where its edges cross fewer
 * of the edges that still wait for their other node.
 */
function growOrder(neighbors: readonly (readonly number[])[]): number[] {
  const count = neighbors.length
  const isPlaced = new Uint8Array(count)
  const placed = new Int32Array(count)
  const left: number[] = []
  const right: number[] = []
  const nodes = neighbors.map((_, node) => node)
  if (count > MAX_ORDERED_NODES) return nodes
  const waiting = (node: number) => neighbors[node]!.length - placed[node]!
  for (let step = 0; step < count; step++) {
    let next = -1
    for (const node of nodes)
      if (
        !isPlaced[node] &&
        (next < 0 ||
          placed[node]! > placed[next]! ||
          (placed[node] === placed[next] && waiting(node) < waiting(next)))
      )
        next = node
    // Waiting edges between each neighbor and both ends of the line.
    const own = new Set(neighbors[next])
    let open = 0
    let toLeft = 0
    let toRight = 0
    let met = 0
    const line = [...left].reverse().concat(right)
    for (const node of line) {
      const others = waiting(node) - (own.has(node) ? 1 : 0)
      if (own.has(node)) {
        toLeft += open
        met++
      } else toRight += met * others
      open += others
    }
    isPlaced[next] = 1
    for (const other of own) placed[other]!++
    if (toLeft < toRight) left.push(next)
    else right.push(next)
  }
  return left.reverse().concat(right)
}
