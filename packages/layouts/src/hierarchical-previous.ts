import type { Point } from '@graphspotlight/core'

import { packParts, type PackablePart } from './hierarchical-packing.js'
import type { HierarchicalLayoutDirection } from './hierarchical.js'
import type { LayoutNodePosition } from './types.js'

/** Where the nodes were in the picture that a new one follows. */
export interface PreviousPicture {
  readonly positions: ReadonlyMap<string, Point>
  /** The place across the ranks, which decides the order inside a rank. */
  across(key: string): number | undefined
  /** The place in the direction of the edges. */
  along(key: string): number | undefined
}

/** Returns undefined when no node of the graph was in the picture. */
export function readPreviousPicture(
  previous: readonly LayoutNodePosition[] | undefined,
  nodes: readonly { readonly key: string }[],
  direction: HierarchicalLayoutDirection
): PreviousPicture | undefined {
  if (!previous?.length) return undefined
  const places = new Map(previous.map(({ key, position }) => [key, position]))
  const positions = new Map<string, Point>()
  for (const { key } of nodes) {
    const place = places.get(key)
    if (place && Number.isFinite(place.x) && Number.isFinite(place.y))
      positions.set(key, place)
  }
  if (positions.size === 0) return undefined
  const horizontal = direction === 'LR' || direction === 'RL'
  const forward = direction === 'LR' || direction === 'TB' ? 1 : -1
  return {
    positions,
    across: (key) => positions.get(key)?.[horizontal ? 'y' : 'x'],
    along(key) {
      const place = positions.get(key)?.[horizontal ? 'x' : 'y']
      return place === undefined ? undefined : place * forward
    }
  }
}

interface Edge {
  readonly sourceKey: string
  readonly targetKey: string
}

/**
 * A graph with cycles needs some edges that lead back. This finds those that
 * led back in the previous picture, so that a new edge does not turn a cycle
 * around. The other edges contain no cycle.
 */
export function edgesLeadingBack<E extends Edge>(
  nodes: readonly { readonly key: string }[],
  edges: readonly E[],
  previous: PreviousPicture
): Set<E> {
  const cycleOf = findCycles(nodes, edges)
  const inCycle = edges.filter(
    ({ sourceKey, targetKey }) =>
      sourceKey !== targetKey &&
      cycleOf.get(sourceKey) === cycleOf.get(targetKey)
  )
  if (inCycle.length === 0) return new Set()
  // A new node comes right after the nodes that lead to it.
  const places = new Map<string, readonly [along: number, step: number]>()
  for (const { key } of nodes) {
    const along = previous.along(key)
    if (along !== undefined) places.set(key, [along, 0])
  }
  const next = new Map<string, string[]>()
  for (const { sourceKey, targetKey } of inCycle) {
    if (places.has(targetKey)) continue
    const targets = next.get(sourceKey)
    if (targets) targets.push(targetKey)
    else next.set(sourceKey, [targetKey])
  }
  const open = [...places.keys()]
    .filter((key) => next.has(key))
    .sort((a, b) => places.get(b)![0] - places.get(a)![0])
  for (const key of open) {
    const [along, step] = places.get(key)!
    for (const target of next.get(key) ?? [])
      if (!places.has(target)) {
        places.set(target, [along, step + 1])
        open.push(target)
      }
  }
  const order = new Map(
    nodes
      .map(({ key }, index) => {
        const [along, step] = places.get(key) ?? [Infinity, 0]
        return { key, along, step, index }
      })
      .sort(
        (a, b) =>
          (a.along === b.along ? 0 : a.along - b.along) ||
          a.step - b.step ||
          a.index - b.index
      )
      .map(({ key }, at) => [key, at])
  )
  return new Set(
    inCycle.filter(
      ({ sourceKey, targetKey }) =>
        order.get(sourceKey)! > order.get(targetKey)!
    )
  )
}

/** Gives nodes the same number when each can be reached from the other. */
export function findCycles(
  nodes: readonly { readonly key: string }[],
  edges: readonly Edge[]
): ReadonlyMap<string, number> {
  const targets = new Map(nodes.map(({ key }) => [key, [] as string[]]))
  for (const { sourceKey, targetKey } of edges)
    targets.get(sourceKey)!.push(targetKey)
  // Tarjan's algorithm without recursion, for very long paths.
  const cycleOf = new Map<string, number>()
  const found = new Map<string, number>()
  const lowest = new Map<string, number>()
  const waiting: string[] = []
  for (const { key: first } of nodes) {
    if (found.has(first)) continue
    const path = [{ key: first, at: 0 }]
    while (path.length > 0) {
      const step = path[path.length - 1]
      const { key } = step
      if (step.at === 0) {
        found.set(key, found.size)
        lowest.set(key, found.get(key)!)
        waiting.push(key)
      }
      const target = targets.get(key)![step.at++]
      if (target !== undefined) {
        if (!found.has(target)) path.push({ key: target, at: 0 })
        else if (!cycleOf.has(target))
          lowest.set(key, Math.min(lowest.get(key)!, found.get(target)!))
        continue
      }
      path.pop()
      if (path.length > 0) {
        const parent = path[path.length - 1].key
        lowest.set(parent, Math.min(lowest.get(parent)!, lowest.get(key)!))
      }
      if (lowest.get(key) !== found.get(key)) continue
      let member: string
      do {
        member = waiting.pop()!
        cycleOf.set(member, found.get(key)!)
      } while (member !== key)
    }
  }
  return cycleOf
}

interface PreviousPart extends PackablePart {
  readonly centers: ReadonlyMap<string, Point>
}

/**
 * Moves each part back to where most of its nodes were. A part that would
 * overlap a larger one goes just as far as it has to. New parts are packed
 * below the others or beside them. The `fixed` parts stay where they are.
 */
export function placeLikeBefore(
  parts: readonly PreviousPart[],
  previous: Pick<PreviousPicture, 'positions'>,
  gap: number,
  fixed: readonly PreviousPart[] = []
): void {
  const known: { part: PreviousPart; size: number }[] = []
  const added: PreviousPart[] = []
  for (const part of parts) {
    if (fixed.includes(part)) continue
    const x: number[] = []
    const y: number[] = []
    for (const [key, center] of part.centers) {
      const before = previous.positions.get(key)
      if (before === undefined) continue
      x.push(before.x - center.x)
      y.push(before.y - center.y)
    }
    if (x.length === 0) {
      added.push(part)
      continue
    }
    part.moved = { x: median(x), y: median(y) }
    known.push({ part, size: x.length })
  }
  known.sort((a, b) => b.size - a.size)
  const taken: Box[] = fixed.map(movedBox)
  for (const { part } of known) {
    const box = movedBox(part)
    const by = shortestWayOut(box, taken, gap)
    part.moved = { x: part.moved.x + by.x, y: part.moved.y + by.y }
    taken.push(movedBox(part))
  }
  if (added.length === 0) return
  packParts(added, gap)
  const all = surround(taken)
  const block = surround(added.map(movedBox))
  const below =
    Math.max(all.width, block.width) * (all.height + gap + block.height)
  const beside =
    (all.width + gap + block.width) * Math.max(all.height, block.height)
  const x = (below <= beside ? all.x : all.x + all.width + gap) - block.x
  const y = (below <= beside ? all.y + all.height + gap : all.y) - block.y
  for (const part of added)
    part.moved = { x: part.moved.x + x, y: part.moved.y + y }
}

type Box = PackablePart['box']

function movedBox({ box, moved }: PackablePart): Box {
  return { ...box, x: box.x + moved.x, y: box.y + moved.y }
}

function shortestWayOut(box: Box, taken: readonly Box[], gap: number): Point {
  let best: Point = { x: 0, y: 0 }
  let shortest = Infinity
  for (const [right, down] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1]
  ]) {
    let x = 0
    let y = 0
    for (;;) {
      const other = taken.find(
        (other) =>
          box.x + x < other.x + other.width + gap - 1e-6 &&
          other.x < box.x + x + box.width + gap - 1e-6 &&
          box.y + y < other.y + other.height + gap - 1e-6 &&
          other.y < box.y + y + box.height + gap - 1e-6
      )
      if (other === undefined) break
      if (right === 1) x = other.x + other.width + gap - box.x
      else if (right === -1) x = other.x - gap - box.width - box.x
      else if (down === 1) y = other.y + other.height + gap - box.y
      else y = other.y - gap - box.height - box.y
    }
    const way = Math.abs(x) + Math.abs(y)
    if (way < shortest) {
      shortest = way
      best = { x, y }
    }
    if (way === 0) break
  }
  return best
}

function surround(boxes: readonly Box[]): Box {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + width)
    bottom = Math.max(bottom, y + height)
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  return (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2
}
