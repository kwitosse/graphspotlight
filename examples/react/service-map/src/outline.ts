import type { GraphEdgeAnchorResolver } from '@graphspotlight/engine'
import type { CustomGraphLayout } from '@graphspotlight/layouts'

/** Cards of the phone map, in pixels. The map is drawn at about full size. */
export const outlineCard = { width: 132, height: 40 }
const rowHeight = outlineCard.height + 8
const indent = 20
// Deeper levels would leave no room for the second column.
const maxDepth = 4
const gap = 24

export interface Place {
  readonly row: number
  readonly depth: number
  /** Something that calls nothing else stands next to its caller. */
  readonly beside: boolean
}

/**
 * Places a map as an indented list, one service per row, so it fits a phone
 * without shrinking the names. Databases and other ends form a second column.
 */
export function placeOutline<Id>(
  ids: readonly Id[],
  edges: readonly { source: Id; target: Id }[]
): { places: Map<Id, Place>; rows: number } {
  const targets = new Map<Id, Id[]>(ids.map((id) => [id, []]))
  const called = new Set<Id>()
  for (const { source, target } of edges) {
    if (source === target) continue
    targets.get(source)?.push(target)
    called.add(target)
  }
  const places = new Map<Id, Place>()
  let row = 0
  // An own stack, because an opened trace file can be a very long chain.
  const waiting: { id: Id; depth: number }[] = []
  const visit = (start: Id) => {
    waiting.push({ id: start, depth: 0 })
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const { id, depth } = next
      if (places.has(id)) continue
      places.set(id, { row, depth, beside: false })
      const open = [...new Set(targets.get(id))].filter(
        (target) => !places.has(target)
      )
      const ends = open.filter((target) => targets.get(target)?.length === 0)
      ends.forEach((end, index) =>
        places.set(end, { row: row + index, depth: 0, beside: true })
      )
      row += Math.max(1, ends.length)
      for (const target of open.filter((id) => !ends.includes(id)).reverse())
        waiting.push({ id: target, depth: Math.min(depth + 1, maxDepth) })
    }
  }
  for (const id of ids) if (!called.has(id)) visit(id)
  // Services that only call each other in a circle have no start.
  for (const id of ids) if (!places.has(id)) visit(id)
  return { places, rows: row }
}

export const outlineHeight = (rows: number) => rows * rowHeight + 16

export const outlineLayout: CustomGraphLayout = {
  name: 'service-outline',
  run({ nodes, edges }) {
    const { places } = placeOutline(
      nodes.map(({ id }) => id),
      edges
    )
    return {
      positions: nodes.map(({ id }) => {
        const { row, depth, beside } = places.get(id)!
        return {
          id,
          position: {
            x: beside
              ? maxDepth * indent + outlineCard.width + gap
              : depth * indent,
            y: row * rowHeight
          }
        }
      })
    }
  }
}

/**
 * Lines to the second column leave on the right. Lines to an indented card
 * drop from the bottom of its caller. All others go through the gap.
 */
export function createOutlineLanes<N, E>(
  edges: () => readonly { id: unknown; source: unknown; target: unknown }[],
  positionOf: (id: unknown) => { x: number; y: number } | undefined
): GraphEdgeAnchorResolver<N, E> {
  const { width, height } = outlineCard
  const spacing = 5
  type Point = { x: number; y: number }
  const route = (source: Point, target: Point) =>
    target.x - source.x >= width
      ? 'beside'
      : target.x - source.x >= indent && target.y > source.y
        ? 'below'
        : 'around'
  return ({ edge, source, target }) => {
    const from = source.position
    const to = target.position
    const kind = route(from, to)
    // The farthest target gets the outer lane, so lanes do not cross.
    const lane = edges().filter((other) => {
      if (other.source !== edge.source || other.id === edge.id) return false
      const end = positionOf(other.target)
      return end && route(from, end) === kind && end.y < to.y
    }).length
    const right = from.x + width / 2
    if (kind === 'below') {
      const x = from.x - width / 2 + Math.max(3, indent - 5 - lane * spacing)
      return {
        waypoints: [
          { x, y: from.y + height / 2 },
          { x, y: to.y }
        ]
      }
    }
    if (kind === 'beside') {
      const y = from.y + Math.min(lane * spacing, height / 2 - 4)
      const x = Math.max(right + 4, to.x - width / 2 - 10 - lane * spacing)
      return {
        waypoints: [
          { x: right, y },
          { x, y },
          { x, y: to.y }
        ]
      }
    }
    const x = Math.max(right, to.x + width / 2) + 8
    return {
      waypoints: [
        { x: right, y: from.y + 6 },
        { x, y: from.y + 6 },
        { x, y: to.y }
      ]
    }
  }
}
