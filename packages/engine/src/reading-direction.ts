import type { Point, RawEdge } from '@graphspotlight/core'
import type { NodeRoom, OccupiedPlaces } from './occupied-places.js'

type Axis = 'x' | 'y'

/** Where the arrows of a picture point, and how far they usually go. */
export interface ReadingDirection {
  readonly axis: Axis
  readonly sign: 1 | -1
  readonly step: number
}

/** Fewer arrows than this can point the same way by chance. */
const MIN_ARROWS = 3
const MAJORITY = 0.8
/** Columns beyond the first that a search for a free place looks at. */
const MAX_COLUMNS = 64
/** Free lanes on each side to look at when the edges cross another node. */
const MAX_CLEAR_LANES = 6
/**
 * Edges through other nodes are as bad as this many steps. More of them count
 * the same, or a busy node would send its neighbors far away.
 */
const CROSSING_STEPS = 4

/** Rising steps of all arrows along each axis. */
export type SortedSteps = Readonly<Record<Axis, Float64Array>>

/**
 * Finds the direction that most arrows share. In a layered picture they all go
 * at least one layer further, however wide they fan out. In a force layout the
 * steps vary and point everywhere.
 */
export function findReadingDirection(
  arrows: readonly { readonly from: Point; readonly to: Point }[]
): ReadingDirection | null {
  const steps = (axis: Axis) =>
    Float64Array.from(arrows, ({ from, to }) => to[axis] - from[axis]).sort()
  return directionOfSteps({ x: steps('x'), y: steps('y') })
}

export function directionOfSteps(all: SortedSteps): ReadingDirection | null {
  const { length } = all.x
  if (length < MIN_ARROWS) return null
  let best: ReadingDirection | null = null
  let bestTotal = 0
  for (const axis of ['x', 'y'] as const) {
    const steps = all[axis]
    // The steps back end where those forward start.
    const middle = countBelow(steps, 0)
    // Walks from there to both sides, up to the median of the lengths.
    let left = middle - 1
    let right = middle
    let typical = 0
    for (let rank = 0; rank <= length / 2; rank += 1)
      typical =
        right >= length || (left >= 0 && -steps[left]! < steps[right]!)
          ? -steps[left--]!
          : steps[right++]!
    for (const sign of [1, -1] as const) {
      const isForward = (step: number) => step > 0 && step >= typical / 2
      const at = (rank: number) =>
        sign === 1 ? steps[length - 1 - rank]! : -steps[rank]!
      // From the longest step to the shortest one that counts.
      let count = 0
      let total = 0
      while (count < length && isForward(at(count))) total += at(count++)
      if (count < length * MAJORITY) continue
      if (total <= bestTotal || !Number.isFinite(total)) continue
      bestTotal = total
      best = { axis, sign, step: at(count - 1 - Math.floor(count / 2)) }
    }
  }
  return best
}

function countBelow(sorted: Float64Array, limit: number): number {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (sorted[middle]! < limit) low = middle + 1
    else high = middle
  }
  return low
}

export interface Arrow {
  readonly from: Point
  readonly to: Point
  readonly source: string
  readonly target: string
}

export interface DirectedGrowthInput {
  /** All edges, or with `arrows` at least those of new nodes. */
  readonly edges: readonly RawEdge<unknown>[]
  /** The direction, if someone knows it. */
  readonly direction?: ReadingDirection | null | undefined
  /** At least the arrows between placed nodes at the neighbors of new ones. */
  readonly arrows?: readonly Arrow[] | undefined
  readonly neighbors: ReadonlyMap<string, ReadonlySet<string>>
  /** Known places. `place` adds to them. */
  readonly placed: ReadonlyMap<string, Point>
  readonly pending: ReadonlySet<string>
  readonly occupied: OccupiedPlaces
  roomOf(key: string): NodeRoom
  /** How many nodes the edges of a new node run through at this point. */
  countCrossed(key: string, point: Point): number
  /** Whether a node belongs to one place, like a member of a collapsed group. */
  isAnchored(key: string): boolean
  /**
   * Gives a node a place, without a direction if there is no point. `ideal` is
   * where it would be without other nodes.
   */
  place(key: string, point: Point | null, ideal?: Point): void
}

/**
 * Places new nodes in the reading direction of the picture: the source of an
 * arrow before its target, and a node between two others in the middle. Returns
 * null for a picture without a direction. The result does not depend on the
 * order of nodes and edges.
 */
export function createDirectedGrowth(
  input: DirectedGrowthInput
): ((from?: string) => void) | null {
  const { neighbors, placed, pending, occupied } = input
  const arrows: Arrow[] = [...(input.arrows ?? [])]
  const sources = new Map<string, Set<string>>()
  const targets = new Map<string, Set<string>>()
  for (const edge of input.edges) {
    const source = String(edge.source)
    const target = String(edge.target)
    if (edge.directed === false || source === target) continue
    const from = placed.get(source)
    const to = placed.get(target)
    if (from && to) arrows.push({ from, to, source, target })
    if (!to) append(sources, target, source)
    if (!from) append(targets, source, target)
  }
  const direction =
    input.direction === undefined
      ? findReadingDirection(arrows)
      : input.direction
  if (!direction) return null

  const { axis, sign, step } = direction
  const laneAxis = axis === 'x' ? 'y' : 'x'
  const columnOf = (point: Point) => point[axis] * sign
  const pointAt = (column: number, lane: number): Point =>
    axis === 'x' ? { x: column * sign, y: lane } : { x: lane, y: column * sign }

  // New nodes line up with the placed targets or sources of the same node.
  const ahead = new Map<string, number>()
  const behind = new Map<string, number>()
  for (const { from, to, source, target } of arrows) {
    const gap = columnOf(to) - columnOf(from)
    if (gap < step / 2 || gap > step * 1.5) continue
    for (const [gaps, key] of [
      [ahead, source],
      [behind, target]
    ] as const)
      if (Math.abs(gap - step) < Math.abs((gaps.get(key) ?? 0) - step))
        gaps.set(key, gap)
  }

  const findLane = createLaneSearch(occupied, laneAxis, pointAt)

  const findPoint = (
    key: string
  ): { point: Point | null; ideal: Point } | null => {
    if (input.isAnchored(key)) return null
    const room = input.roomOf(key)
    const before = [...(sources.get(key) ?? [])].filter((id) => placed.has(id))
    const after = [...(targets.get(key) ?? [])].filter(
      (id) => placed.has(id) && !sources.get(key)?.has(id)
    )
    if (before.length + after.length === 0) return null
    const columnBeside = (id: string, gaps: Map<string, number>, way: 1 | -1) =>
      columnOf(placed.get(id)!) +
      way *
        Math.max(
          gaps.get(id) ?? step,
          bodyGap(input.roomOf(id), room, axis, occupied)
        )
    let column: number
    if (after.length === 0)
      column = maximum(before.map((id) => columnBeside(id, ahead, 1)))
    else if (before.length === 0)
      column = -maximum(after.map((id) => -columnBeside(id, behind, -1)))
    else {
      const start = maximum(before.map((id) => columnOf(placed.get(id)!)))
      const end = -maximum(after.map((id) => -columnOf(placed.get(id)!)))
      const gaps = Math.max(1, Math.round((end - start) / step))
      const share = gaps === 1 ? 0.5 : Math.floor(gaps / 2) / gaps
      column = start + (end - start) * share
    }
    // Adds up in a fixed order, so that rounding is always the same.
    const lanes = [...before, ...after]
      .map((id) => placed.get(id)![laneAxis])
      .sort((a, b) => a - b)
    const lane = lanes.reduce((sum, value) => sum + value, 0) / lanes.length

    // The next column is worth a look when the free place in this one is twice as
    // far away. A node between two others would leave its side there.
    const between = before.length > 0 && after.length > 0
    const columnCost = step * (between ? 8 : 2)
    let point: Point | null = null
    let cost = Infinity
    for (let index = 0; index <= MAX_COLUMNS; index += 1) {
      const extra = columnCost * index
      if (extra >= cost) break
      const ways =
        index === 0
          ? [0]
          : after.length === 0
            ? [1]
            : before.length === 0
              ? [-1]
              : [1, -1]
      for (const way of ways) {
        const at = column + way * index * step
        for (const side of [1, -1] as const) {
          let from = lane
          for (let tries = 0; tries < MAX_CLEAR_LANES; tries += 1) {
            const found = findLane(at, from, side, room, cost - extra)
            const way = extra + Math.abs(found - lane)
            if (way >= cost) break
            const free = pointAt(at, found)
            const crossed = input.countCrossed(key, free)
            const total = way + (crossed > 0 ? CROSSING_STEPS * step : 0)
            if (total < cost) {
              cost = total
              point = free
            }
            if (crossed === 0) break
            from = found + (side * occupied.apart(room, room, laneAxis)) / 2
          }
        }
      }
    }
    return { point, ideal: pointAt(column, lane) }
  }

  /** Lets a chain grow from its placed end, instead of meeting in the middle. */
  const waits = (key: string, wave: ReadonlySet<string>): boolean => {
    const isPlaced = (id: string) => placed.has(id)
    const isWaiting = (id: string) => wave.has(id)
    const before = [...(sources.get(key) ?? [])]
    const after = [...(targets.get(key) ?? [])]
    if (before.some(isPlaced))
      return !after.some(isPlaced) && before.some(isWaiting)
    return after.some(isPlaced) && after.some(isWaiting)
  }

  return (from) => {
    const wave = new Set<string>()
    if (from !== undefined) {
      for (const key of neighbors.get(from) ?? [])
        if (pending.has(key)) wave.add(key)
    } else
      for (const key of pending)
        for (const other of neighbors.get(key) ?? [])
          if (placed.has(other)) {
            wave.add(key)
            break
          }
    while (wave.size > 0) {
      const sorted = [...wave].sort()
      const ready = sorted.filter((key) => !waits(key, wave))
      for (const key of ready.length > 0 ? ready : [sorted[0]!]) {
        const found = findPoint(key)
        input.place(key, found?.point ?? null, found?.ideal)
        wave.delete(key)
        for (const next of neighbors.get(key) ?? [])
          if (pending.has(next)) wave.add(next)
      }
    }
  }
}

/** Room between two nodes in the direction. Labels only count sideways. */
function bodyGap(
  a: NodeRoom,
  b: NodeRoom,
  axis: Axis,
  occupied: OccupiedPlaces
): number {
  return a.size || b.size
    ? occupied.apart({ size: a.size }, { size: b.size }, axis)
    : 0
}

/**
 * Finds the nearest free lane of a column on one side. Places only become free
 * again when all are read anew, so stretches without room are skipped in later searches.
 */
function createLaneSearch(
  occupied: OccupiedPlaces,
  laneAxis: Axis,
  pointAt: (column: number, lane: number) => Point
) {
  const fullByColumn = new Map<string, (readonly [number, number])[]>()
  let { revision } = occupied

  return (
    column: number,
    lane: number,
    side: 1 | -1,
    room: NodeRoom,
    limit: number
  ): number => {
    if (revision !== occupied.revision) {
      revision = occupied.revision
      fullByColumn.clear()
    }
    const { size, label, groups, unseen } = room
    const id = [
      column,
      size?.width,
      size?.height,
      label?.width,
      label?.height,
      unseen,
      groups?.[0]?.id
    ].join()
    const full = fullByColumn.get(id) ?? []
    let at = lane
    let found = Infinity
    while (Math.abs(at - lane) < limit) {
      const stretch = full.find(([start, end]) => start < at && at < end)
      if (stretch) {
        at = stretch[side === 1 ? 1 : 0]
        continue
      }
      const other = occupied.blocker(pointAt(column, at), room)
      if (!other) {
        found = at
        break
      }
      const next =
        other[laneAxis] +
        side *
          (side === 1
            ? occupied.apart(other.room, room, laneAxis)
            : occupied.apart(room, other.room, laneAxis)) *
          (1 + 1e-9)
      // A huge number can swallow the step.
      if ((next - at) * side <= 0) return Infinity
      at = next
    }
    if (at !== lane) {
      let start = Math.min(at, lane)
      let end = Math.max(at, lane)
      const rest = full.filter((stretch) => {
        if (stretch[0] >= end || stretch[1] <= start) return true
        start = Math.min(start, stretch[0])
        end = Math.max(end, stretch[1])
        return false
      })
      rest.push([start, end])
      fullByColumn.set(id, rest)
    }
    return found
  }
}

function append(
  map: Map<string, Set<string>>,
  key: string,
  value: string
): void {
  const values = map.get(key)
  if (values) values.add(value)
  else map.set(key, new Set([value]))
}

function maximum(values: readonly number[]): number {
  return values.reduce((a, b) => Math.max(a, b), -Infinity)
}
