import type { Neighbors } from './distance-positions.js'

/** With fewer leaves, one row around their hub has room for all. */
const FEWEST_LEAVES = 8
const MOST_ROWS = 3
/** Room between a line and a node that it does not belong to. */
const LINE_GAP = 3
/** How much farther out than now leaves may move. More makes names too small. */
const MOST_GROWTH = 1.4
const GROWTH = 1.03
const FULL = 2 * Math.PI

interface Arc {
  readonly from: number
  readonly size: number
}

interface Fan {
  readonly arcs: readonly Arc[]
  /** The angle from one leaf to the next. */
  readonly step: number
  readonly rows: readonly number[]
}

const turned = (angle: number) => ((angle % FULL) + FULL) % FULL

/**
 * Where a node has many leaves, some lie behind others, and nobody can tell
 * which leaf a line belongs to. Places the leaves of such nodes in staggered
 * rows, so that every line runs through a gap. All other nodes stay in place.
 */
export function* fanLeaves(
  { offsets, targets }: Neighbors,
  links: readonly (readonly [number, number])[],
  /** With the room around each node. */
  radii: readonly number[],
  /** How much of each radius is room. */
  nodeGap: number,
  linkGap: number,
  x: Float64Array,
  y: Float64Array
): Generator<void, void> {
  const near = (node: number) => [
    ...new Set(targets.subarray(offsets[node]!, offsets[node + 1]!))
  ]
  const hubOf = new Int32Array(x.length).fill(-1)
  const leavesOf = new Map<number, number[]>()
  for (const node of x.keys()) {
    const others = near(node)
    if (others.length !== 1) continue
    hubOf[node] = others[0]!
    const leaves = leavesOf.get(others[0]!)
    if (leaves) leaves.push(node)
    else leavesOf.set(others[0]!, [node])
  }
  for (const [hub, leaves] of leavesOf) {
    if (leaves.length < FEWEST_LEAVES) continue
    const bare = (node: number) => radii[node]! - nodeGap
    if (!hidesLeaves(hub, leaves, bare, x, y)) continue
    yield
    const fan = findFan(
      hub,
      leaves,
      hubOf,
      links,
      radii,
      nodeGap,
      linkGap,
      x,
      y
    )
    yield
    if (fan) place(hub, leaves, fan, x, y)
  }
}

/** Whether a line from the hub to a leaf runs over another leaf. */
function hidesLeaves(
  hub: number,
  leaves: readonly number[],
  bare: (node: number) => number,
  x: Float64Array,
  y: Float64Array
): boolean {
  return leaves.some((end) => {
    const dx = x[end]! - x[hub]!
    const dy = y[end]! - y[hub]!
    const length = Math.hypot(dx, dy) || 1
    return leaves.some((leaf) => {
      if (leaf === end) return false
      const toX = x[leaf]! - x[hub]!
      const toY = y[leaf]! - y[hub]!
      const along = (toX * dx + toY * dy) / length
      return (
        along > 0 &&
        along < length &&
        Math.abs(toX * dy - toY * dx) / length < bare(leaf)
      )
    })
  })
}

/** The smallest fan with room for all leaves, if there is a good one. */
function findFan(
  hub: number,
  leaves: readonly number[],
  hubOf: Int32Array,
  links: readonly (readonly [number, number])[],
  radii: readonly number[],
  nodeGap: number,
  linkGap: number,
  x: Float64Array,
  y: Float64Array
): Fan | undefined {
  const size = Math.max(...leaves.map((leaf) => radii[leaf]!))
  const least = radii[hub]! + size + linkGap
  const most =
    MOST_GROWTH *
    Math.max(
      least,
      ...leaves.map((leaf) =>
        Math.hypot(x[leaf]! - x[hub]!, y[leaf]! - y[hub]!)
      )
    )
  const isOwn = (node: number) => hubOf[node] === hub
  const nodes = [...x.keys()].filter(
    (node) =>
      node !== hub &&
      !isOwn(node) &&
      Math.hypot(x[node]! - x[hub]!, y[node]! - y[hub]!) <
        most + size + radii[node]!
  )
  const others = links.filter(
    ([from, to]) =>
      from !== hub &&
      to !== hub &&
      distanceTo(hub, from, to, x, y) < most + size
  )
  const out = links
    .filter(([from, to]) =>
      from === hub ? !isOwn(to) : to === hub && !isOwn(from)
    )
    .map(([from, to]) => {
      const end = from === hub ? to : from
      return Math.atan2(y[end]! - y[hub]!, x[end]! - x[hub]!)
    })
  let best: Fan | undefined
  let bestReach = most
  for (let count = 1; count <= MOST_ROWS; count++)
    for (let radius = least; radius < bestReach; radius *= GROWTH) {
      const step = Math.max(
        (2 * Math.asin(Math.min(1, size / radius))) / count,
        count > 1 ? Math.asin((size - nodeGap + LINE_GAP) / radius) : 0
      )
      const rows = rowsOf(radius, step, size, count)
      const reach = rows.at(-1)!
      if (reach >= bestReach) break
      const blocked: Arc[] = []
      const block = (middle: number, half: number) =>
        blocked.push({ from: turned(middle - half), size: 2 * half })
      for (const angle of out)
        block(angle, Math.asin((size - nodeGap + LINE_GAP) / radius))
      for (const node of nodes) {
        const dx = x[node]! - x[hub]!
        const dy = y[node]! - y[hub]!
        const away = Math.hypot(dx, dy)
        const room = size + radii[node]!
        if (away >= reach + room) continue
        block(Math.atan2(dy, dx), Math.asin(Math.min(1, room / away)))
      }
      for (const [from, to] of others) {
        const span = spanOf(hub, from, to, reach + size, x, y)
        if (span) blocked.push(span)
      }
      const arcs = freeArcs(blocked)
      const capacity = arcs.reduce((sum, arc) => sum + capacityOf(arc, step), 0)
      if (capacity < leaves.length) continue
      best = { arcs, step, rows }
      bestReach = reach
      break
    }
  return best
}

/** The radius of each row, as close as neighbors in two rows can be. */
function rowsOf(
  radius: number,
  step: number,
  size: number,
  count: number
): number[] {
  const rows = [radius]
  while (rows.length < count) {
    const inner = rows.at(-1)!
    const side = inner * Math.sin(step)
    rows.push(
      inner * Math.cos(step) +
        Math.sqrt(Math.max(0, 4 * size * size - side * side))
    )
  }
  return rows
}

function capacityOf({ size }: Arc, step: number): number {
  return size >= FULL ? Math.floor(FULL / step) : Math.floor(size / step) + 1
}

function distanceTo(
  node: number,
  from: number,
  to: number,
  x: Float64Array,
  y: Float64Array
): number {
  const dx = x[to]! - x[from]!
  const dy = y[to]! - y[from]!
  const along =
    ((x[node]! - x[from]!) * dx + (y[node]! - y[from]!) * dy) /
    (dx * dx + dy * dy || 1)
  const share = Math.max(0, Math.min(1, along))
  return Math.hypot(
    x[from]! + share * dx - x[node]!,
    y[from]! + share * dy - y[node]!
  )
}

/** The directions in which a line comes closer to the hub than `reach`. */
function spanOf(
  hub: number,
  from: number,
  to: number,
  reach: number,
  x: Float64Array,
  y: Float64Array
): Arc | undefined {
  const fromX = x[from]! - x[hub]!
  const fromY = y[from]! - y[hub]!
  const dx = x[to]! - x[from]!
  const dy = y[to]! - y[from]!
  const a = dx * dx + dy * dy
  const b = fromX * dx + fromY * dy
  const root = b * b - a * (fromX * fromX + fromY * fromY - reach * reach)
  if (root <= 0 || a === 0) return undefined
  const first = Math.max(0, (-b - Math.sqrt(root)) / a)
  const last = Math.min(1, (-b + Math.sqrt(root)) / a)
  if (first >= last) return undefined
  const start = Math.atan2(fromY + first * dy, fromX + first * dx)
  const end = Math.atan2(fromY + last * dy, fromX + last * dx)
  const size = turned(end - start)
  return size <= Math.PI
    ? { from: turned(start), size }
    : { from: turned(end), size: FULL - size }
}

/** What is left of the full circle. */
function freeArcs(blocked: readonly Arc[]): Arc[] {
  if (blocked.length === 0) return [{ from: 0, size: FULL }]
  const sorted = [...blocked].sort((a, b) => a.from - b.from)
  const start = sorted[0]!.from
  let end = start
  // An arc that runs past the start covers the beginning as well.
  for (const { from, size } of sorted) end = Math.max(end, from + size - FULL)
  const free: Arc[] = []
  for (const { from, size } of sorted) {
    if (from > end) free.push({ from: end, size: from - end })
    end = Math.max(end, from + size)
  }
  if (start + FULL > end) free.push({ from: end, size: start + FULL - end })
  return free
}

/** Spreads the leaves over the free directions, in the order they have now. */
function place(
  hub: number,
  leaves: readonly number[],
  { arcs, step, rows }: Fan,
  x: Float64Array,
  y: Float64Array
): void {
  const counts = arcs.map(() => 0)
  for (let leaf = 0; leaf < leaves.length; leaf++) {
    let best = -1
    let most = 0
    for (const [index, arc] of arcs.entries()) {
      if (counts[index]! >= capacityOf(arc, step)) continue
      const room = arc.size / (counts[index]! + 1) + 1e-9
      if (room > most) {
        most = room
        best = index
      }
    }
    counts[best]!++
  }
  const start = arcs[0]!.from
  const angleOf = (leaf: number) =>
    turned(Math.atan2(y[leaf]! - y[hub]!, x[leaf]! - x[hub]!) - start)
  const order = [...leaves].sort((a, b) => angleOf(a) - angleOf(b) || a - b)
  let next = 0
  for (const [index, { from, size }] of arcs.entries()) {
    const count = counts[index]!
    // One row is enough where the leaves have plenty of room.
    const between = size >= FULL ? FULL / count : size / Math.max(1, count - 1)
    for (let at = 0; at < count; at++) {
      const angle =
        from + (count === 1 && size < FULL ? size / 2 : at * between)
      const reach = rows[at % rows.length]!
      const leaf = order[next++]!
      x[leaf] = x[hub]! + Math.cos(angle) * reach
      y[leaf] = y[hub]! + Math.sin(angle) * reach
    }
  }
}
