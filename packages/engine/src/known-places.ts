import {
  getSourceNodeSize,
  type GraphId,
  type GraphLabel,
  type Point,
  type RawEdge,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import { areFewChanges } from '@graphspotlight/renderer/internal'

import type {
  NodeRoom,
  NodeSize,
  OccupiedPlaces,
  Place
} from './occupied-places.js'
import type { PlacingState } from './position-memory.js'
import type { Arrow, Axis, ReadingDirection } from './reading-direction.js'

/** What this file shares with the search. Importing it would split a chunk. */
export interface KnownPlacesTools {
  /** Known places of the memory. */
  readonly positions: Map<string, Point>
  /** Nodes that got a place here since the last capture. */
  readonly rewritten: Set<string>
  readonly measured: ReadonlyMap<string, NodeSize>
  labelRoom(label: GraphLabel | undefined): NodeSize | undefined
  roundSide(average: number): number
  createOccupied(side: number): OccupiedPlaces
}

// As in reading-direction.ts. Importing them would split a chunk.
const MIN_ARROWS = 3
const MAJORITY = 0.8

/** Rising steps of all arrows along each axis. */
type SortedSteps = Readonly<Record<Axis, Float64Array>>

interface Slot {
  readonly key: string
  /** Its place in the graph. */
  order: number
  /** Undefined until the node has a place. */
  point: Point | undefined
  label: GraphLabel | undefined
  room: NodeRoom
  /** Where it stands in the grid. */
  place?: Place | undefined
  isGone?: boolean
  /** Its label and size are known. */
  isRead?: boolean
  /** The last update with a new node next to this one. */
  near?: number
}

/** A copy of an edge, because the app may change its own object. */
interface Link {
  readonly source: GraphId
  readonly target: GraphId
  readonly directed: boolean
  readonly from: Slot
  readonly to: Slot
  /** Its length is one of the steps. */
  isCounted?: boolean
}

export interface KnownPlaces {
  /** Reads a valid graph. Nodes without a place are pending. */
  read(graph: RawGraphInput<unknown, unknown>): PlacingState
}

/**
 * Remembers what the search for free places has to know about a graph, so that
 * a few new nodes do not need all others to be read, sorted and measured again.
 * The places it finds are the same.
 */
export function createKnownPlaces(tools: KnownPlacesTools): KnownPlaces {
  const slots = new Map<string, Slot>()
  const resolved = new Map<string, Point>()
  const rooms = new Map<string, NodeRoom>()
  let order: Slot[] = []
  let links: Link[] = []
  let side = NaN
  let occupied: OccupiedPlaces | undefined
  let steps: SortedSteps | null = null
  /** Nodes that the last search gave a place. */
  let placed: ReadonlySet<string> = new Set()
  let update = 0

  const forget = () => {
    slots.clear()
    resolved.clear()
    rooms.clear()
    order = []
    links = []
    occupied = undefined
    steps = null
  }

  /** The slots of these nodes, or null if they come in another order. */
  const findSlots = (
    nodes: readonly RawNode<unknown>[]
  ): { next: Slot[]; gone: readonly Slot[] } | null => {
    const gone: Slot[] = []
    let cursor = 0
    const next = nodes.map(({ id }, place): Slot => {
      const key = String(id)
      let slot: Slot | undefined = order[cursor]
      if (slot?.key !== key) {
        slot = slots.get(key)
        if (!slot)
          return {
            key,
            order: place,
            point: undefined,
            label: undefined,
            room: {}
          }
        while (cursor < order.length && order[cursor] !== slot)
          gone.push(order[cursor++]!)
      }
      cursor += 1
      slot.order = place
      return slot
    })
    if (cursor > order.length) return null
    return { next, gone: gone.concat(order.slice(cursor)) }
  }

  const findLinks = (edges: readonly RawEdge<unknown>[]): Link[] => {
    let cursor = 0
    const next: Link[] = []
    for (const edge of edges) {
      const { source, target } = edge
      const directed = edge.directed !== false
      let link = links[cursor]
      while (link && (link.from.isGone || link.to.isGone)) {
        if (link.isCounted) steps = null
        link = links[++cursor]
      }
      if (link) {
        cursor += 1
        if (
          link.source === source &&
          link.target === target &&
          link.directed === directed
        ) {
          next.push(link)
          continue
        }
        // An edge is gone. Reading all of them again takes about a millisecond.
        steps = null
        links = []
      }
      next.push({
        source,
        target,
        directed,
        from: slots.get(String(source))!,
        to: slots.get(String(target))!
      })
    }
    if (cursor < links.length) steps = null
    return next
  }

  /** Adds arrows between placed nodes that are not among the steps yet. */
  const countArrows = () => {
    const isNew = (link: Link) =>
      !(link.isCounted && steps) &&
      link.directed &&
      link.from !== link.to &&
      link.from.point !== undefined &&
      link.to.point !== undefined
    const added = links.filter(isNew)
    for (const link of added) link.isCounted = true
    const along = (axis: 'x' | 'y') => {
      const values = Float64Array.from(
        added,
        ({ from, to }) => to.point![axis] - from.point![axis]
      ).sort()
      return steps ? mergeSorted(steps[axis], values) : values
    }
    if (added.length > 0 || !steps) steps = { x: along('x'), y: along('y') }
    return steps
  }

  const updateGrid = (changed: readonly Slot[], gone: readonly Slot[]) => {
    // They stand at the end, in the order in which they got their places.
    const grid = occupied!
    for (;;) {
      const last = grid.all.at(-1)
      if (last?.key === undefined || !placed.has(last.key)) break
      removeFrom(grid, last)
    }
    for (const slot of [...changed, ...gone]) {
      if (slot.place) removeFrom(grid, slot.place)
      slot.place = undefined
    }
    for (const slot of changed) {
      const { key, room } = slot
      const { x, y } = slot.point!
      slot.place = { x, y, room, key }
      for (const list of grid.listsOf(slot.place)) insertInto(list, slot.place)
    }
  }

  const read = (graph: RawGraphInput<unknown, unknown>): PlacingState => {
    const found = findSlots(graph.nodes)
    const isLost = ({ key, point }: Slot, place: number) =>
      point && !graph.nodes[place]!.position && !tools.positions.get(key)
    if (!found || found.next.some(isLost)) {
      forget()
      return read(graph)
    }
    const { next, gone } = found
    for (const slot of gone) {
      slot.isGone = true
      slots.delete(slot.key)
      resolved.delete(slot.key)
      rooms.delete(slot.key)
    }
    order = next
    const changed: Slot[] = []
    const pending: Slot[] = []
    let width = 0
    let height = 0
    let measured = 0
    let sides = 0
    let sized = 0
    const count = (size: NodeSize | undefined) => {
      if (!size) return
      sized += 1
      sides += (size.width + size.height) / 2
    }
    for (let place = 0; place < next.length; place += 1) {
      const slot = next[place]!
      const { key } = slot
      const { position, label, attributes } = graph.nodes[place]!
      const old = slot.point
      const point = position ?? tools.positions.get(key)
      const own = tools.measured.size > 0 ? tools.measured.get(key) : undefined
      const size = (attributes && getSourceNodeSize(attributes)) ?? own
      const hasNewRoom =
        !slot.isRead ||
        slot.label !== label ||
        slot.room.size?.width !== size?.width ||
        slot.room.size?.height !== size?.height
      if (hasNewRoom) {
        slot.label = label
        slot.room = { size, label: tools.labelRoom(label) }
        rooms.set(key, slot.room)
        slots.set(key, slot)
        slot.isRead = true
      }
      if (!point) {
        pending.push(slot)
        continue
      }
      count(size)
      if (own) {
        measured += 1
        width += own.width
        height += own.height
      }
      const hasMoved = old?.x !== point.x || old.y !== point.y
      if (hasMoved) {
        if (old) steps = null
        slot.point = { x: point.x, y: point.y }
        resolved.set(key, slot.point)
      }
      // The picture can show another place after a drag, but the graph wins.
      if (hasMoved || (position && tools.positions.get(key) !== slot.point)) {
        tools.positions.set(key, slot.point!)
        tools.rewritten.add(key)
      }
      if (hasMoved || hasNewRoom) changed.push(slot)
    }
    // Most nodes are measured, so a new one will probably look like them.
    const typical =
      measured * 2 > next.length - pending.length
        ? { width: width / measured, height: height / measured }
        : undefined
    for (const slot of pending) {
      const { key, room } = slot
      if (!room.size && typical) {
        slot.room = { ...room, size: typical }
        rooms.set(key, slot.room)
      }
      count(slot.room.size)
    }
    links = findLinks(graph.edges ?? [])

    const newSide = tools.roundSide(sides / Math.max(1, sized))
    const isKnown =
      occupied !== undefined &&
      side === newSide &&
      areFewChanges(changed.length + gone.length, next.length)
    if (isKnown) updateGrid(changed, gone)
    else {
      side = newSide
      const grid = (occupied = tools.createOccupied(side))
      const all = next.filter(({ point }) => point)
      all.sort((a, b) => (a.key < b.key ? -1 : 1))
      for (const slot of all) {
        grid.add(slot.point!, slot.room, slot.key)
        slot.place = grid.all.at(-1)
      }
    }
    // Nothing is pending most of the time, for example while a value changes.
    placed = new Set(pending.map(({ key }) => key))
    const pendingNodes = pending.map((slot) => graph.nodes[slot.order]!)
    const state = {
      resolved,
      rooms,
      occupied: occupied!,
      pendingKeys: new Set(placed),
      pendingNodes
    }
    if (pending.length === 0)
      return { ...state, edges: [], starts: () => [], direction: null }

    const direction = directionOfSteps(countArrows())
    const edges: RawEdge<unknown>[] = []
    const neighbors = new Set<Slot>()
    update += 1
    for (const link of links) {
      const { from, to } = link
      if (from.point && to.point) continue
      edges.push(link)
      for (const slot of [from, to])
        if (slot.point) {
          slot.near = update
          neighbors.add(slot)
        }
    }
    const arrows: Arrow[] = []
    if (direction)
      for (const { from, to, isCounted } of links)
        if (isCounted && (from.near === update || to.near === update))
          arrows.push({
            from: from.point!,
            to: to.point!,
            source: from.key,
            target: to.key
          })
    return {
      ...state,
      edges,
      direction,
      arrows,
      starts: () =>
        [...neighbors].sort((a, b) => a.order - b.order).map(({ key }) => key)
    }
  }
  return { read }
}

function removeFrom(grid: OccupiedPlaces, place: Place): void {
  for (const list of grid.listsOf(place)) {
    const at = list.lastIndexOf(place)
    if (at >= 0) list.splice(at, 1)
  }
}

/** Keeps the order by key in which a new grid is filled. */
function insertInto(list: Place[], place: Place): void {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (list[middle]!.key! < place.key!) low = middle + 1
    else high = middle
  }
  list.splice(low, 0, place)
}

function mergeSorted(all: Float64Array, few: Float64Array): Float64Array {
  const result = new Float64Array(all.length + few.length)
  let from = 0
  few.forEach((value, index) => {
    let low = from
    let high = all.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (all[middle]! < value) low = middle + 1
      else high = middle
    }
    result.set(all.subarray(from, low), from + index)
    result[low + index] = value
    from = low
  })
  result.set(all.subarray(from), from + few.length)
  return result
}

/** The same as `findReadingDirection`, without sorting all steps again. */
function directionOfSteps(all: SortedSteps): ReadingDirection | null {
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
