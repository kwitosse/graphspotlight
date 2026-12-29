import type { Point } from '@graphspotlight/core'

import { arrangeByDistance, buildNeighbors } from '../distance-positions.js'
import { packParts } from '../hierarchical-packing.js'
import type { LayoutPadding } from '../types.js'
import { uncross } from '../uncross.js'
import type { Draft } from './arrange.js'
import { placeInCells, type CellLink } from './cells.js'
import { findShapes, placeShape, type Shape } from './orthogonal-shapes.js'

/** Length of a link at the start, in cells. Every second attempt is tighter. */
const START_LENGTH = 2.5
const TIGHTER = 0.65
/** A part is arranged so many times, each time turned a little further. */
const MAX_ATTEMPTS = 8
/** Parts with many links get fewer attempts, because each takes longer. */
const ATTEMPTED_LINKS = 1000
/** A box may be larger than its cells by this share of a cell. */
const TOLERANCE = 0.25
/** Space between nodes that the lines of a shape need. */
const LEAST_GAP = 8
export const NO_PADDING: LayoutPadding = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0
}

/** One direction of a grid. */
interface Lines {
  /** First line and number of cells of each box. */
  first: number[]
  readonly span: readonly number[]
  readonly count: number
  /** Additional room at each line, for the edges between the boxes. */
  extra: Float64Array
  /** Where the boxes before each line end, and where those after it start. */
  readonly before: Float64Array
  readonly after: Float64Array
}

/** Boxes that are linked with each other, on a grid of their own. */
export interface Part {
  /** Its size, and how far it is moved from the corner of the picture. */
  box: { x: number; y: number; width: number; height: number }
  moved: { x: number; y: number }
  readonly items: readonly Item[]
  readonly links: readonly CellLink[]
  readonly x: Lines
  readonly y: Lines
  /** Set for a shape: the direction of its shared lines. Its boxes stay. */
  readonly trunk?: 'x' | 'y'
}

/** A node or an open group. */
export interface Item {
  /** The number of the node, or -1 for a group. */
  readonly node: number
  readonly level: Level | undefined
  width: number
  height: number
  /** The middle of the box. */
  x: number
  y: number
  /** From there to the middle of the node, where its edges end. */
  readonly offset: Point
}

/** The whole graph, one open group, or nodes that form a shape. */
export interface Level {
  readonly parent: Level | undefined
  readonly depth: number
  readonly padding: LayoutPadding
  readonly items: Item[]
  /** Pairs of items, one per edge. */
  readonly links: (readonly [Item, Item])[]
  /** The box of this group in the level around it. */
  item: Item | undefined
  parts: Part[]
  readonly shape: Shape | undefined
}

/** The levels that a node is in, from the inside to the outside. */
export function* levelsOf(level: Level): Generator<Level> {
  for (let at: Level | undefined = level; at; at = at.parent) yield at
}

/** One level per open group and one for the rest, inner ones first. */
export function createLevels(
  {
    nodes,
    links,
    groups,
    width,
    height,
    boxes,
    wantsRoutes
  }: Draft<unknown, unknown>,
  nodeGap: number
): Level[] {
  const create = (
    parent: Level | undefined,
    padding: LayoutPadding,
    shape?: Shape
  ): Level => {
    const level: Level = {
      parent,
      depth: parent ? parent.depth + 1 : 0,
      padding,
      items: [],
      links: [],
      item: undefined,
      parts: [],
      shape
    }
    if (parent) {
      level.item = {
        node: -1,
        level,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        offset: { x: 0, y: 0 }
      }
      parent.items.push(level.item)
    }
    return level
  }
  const root = create(undefined, NO_PADDING)
  const levels = [root]
  const byId = new Map<string, Level>()
  const given = new Map(groups.map((group) => [group.id, group]))
  const levelOfGroup = (id: string): Level => {
    const known = byId.get(id)
    if (known) return known
    const { parentId, padding } = given.get(id)!
    const level = create(
      parentId !== undefined && given.has(parentId)
        ? levelOfGroup(parentId)
        : root,
      padding
    )
    byId.set(id, level)
    levels.push(level)
    return level
  }
  const levelOfKey = new Map<string, Level>()
  for (const { id, nodeKeys } of groups) {
    const level = levelOfGroup(id)
    for (const key of nodeKeys)
      if (level.depth > (levelOfKey.get(key)?.depth ?? 0))
        levelOfKey.set(key, level)
  }
  const homes: Level[] = []
  const items = nodes.map(({ key }, node): Item => {
    homes.push(levelOfKey.get(key) ?? root)
    const { padding } = boxes[node]!
    return {
      node,
      level: undefined,
      width: width[node]!,
      height: height[node]!,
      x: 0,
      y: 0,
      offset: {
        x: (padding.left - padding.right) / 2,
        y: (padding.top - padding.bottom) / 2
      }
    }
  })
  // Without bends or space, edges in a shape would run through its nodes.
  if (wantsRoutes && nodeGap >= LEAST_GAP)
    for (const shape of findShapes(
      nodes.length,
      links,
      (node) => homes[node]
    )) {
      const level = create(homes[shape.ends[0]!], NO_PADDING, shape)
      levels.push(level)
      for (const node of [...shape.ends, ...shape.ways.flat()])
        homes[node] = level
    }
  items.forEach((item, node) => homes[node]!.items.push(item))
  for (const { source, target } of links) {
    let [a, b] = [homes[source]!, homes[target]!]
    let [from, to] = [items[source]!, items[target]!]
    while (a !== b)
      if (a.depth >= b.depth) {
        from = a.item!
        a = a.parent!
      } else {
        to = b.item!
        b = b.parent!
      }
    a.links.push([from, to])
  }
  return levels.sort((a, b) => b.depth - a.depth)
}

/** Finds cells for the boxes of a level. The levels inside must be ready. */
export async function* placeLevel(
  level: Level,
  nodeGap: number,
  rate: (part: Part) => Promise<number>
): AsyncGenerator<void, void> {
  const { items, shape } = level
  if (shape) {
    level.parts.push(createShapePart(level, shape, nodeGap))
    measureInside(level, nodeGap)
    return
  }
  const unitX = medianOf(items.map(({ width }) => width)) + nodeGap
  const unitY = medianOf(items.map(({ height }) => height)) + nodeGap
  const spanOf = (size: number, unit: number) =>
    Math.max(1, Math.ceil((size + nodeGap) / (unit || 1) - TOLERANCE))
  for (const { members, links } of findParts(level)) {
    const boxes = members.map(({ width, height }) => ({
      wide: spanOf(width, unitX),
      high: spanOf(height, unitY)
    }))
    const reach = boxes.map(({ wide, high }) => (wide + high) / 4)
    const pairs = links.map(({ source, target }) => [source, target] as const)
    const points = yield* arrangeByDistance(
      members.length,
      pairs,
      START_LENGTH,
      undefined,
      undefined,
      Float64Array.from(
        links,
        ({ source, target }) => reach[source]! + reach[target]!
      )
    )
    const startX = Float64Array.from(points, ({ x }) => x)
    const startY = Float64Array.from(points, ({ y }) => y)
    const neighbors = buildNeighbors(members.length, pairs)
    yield* uncross([...members.keys()], neighbors, startX, startY)
    const attempts = Math.max(
      1,
      Math.min(
        MAX_ATTEMPTS,
        links.length,
        Math.floor(ATTEMPTED_LINKS / links.length)
      )
    )
    let best: Part | undefined
    let lowest = Infinity
    for (let attempt = 0; attempt < attempts; attempt++) {
      const angle = ((attempt / attempts) * Math.PI) / 2
      const scale = attempt % 2 ? TIGHTER : 1
      const cos = Math.cos(angle) * scale
      const sin = Math.sin(angle) * scale
      const { column, row } = yield* placeInCells(boxes, links, {
        x: startX.map((x, box) => x * cos - startY[box]! * sin),
        y: startX.map((x, box) => x * sin + startY[box]! * cos)
      })
      const part: Part = {
        items: members,
        links,
        x: createLines(
          [...column],
          boxes.map(({ wide }) => wide)
        ),
        y: createLines(
          [...row],
          boxes.map(({ high }) => high)
        ),
        box: { x: 0, y: 0, width: 0, height: 0 },
        moved: { x: 0, y: 0 }
      }
      if (attempts > 1) {
        measurePart(part, nodeGap)
        const rating = await rate(part)
        if (rating >= lowest) continue
        lowest = rating
      }
      best = part
    }
    level.parts.push(best!)
  }
  measureInside(level, nodeGap)
}

function createShapePart(
  { items, links }: Level,
  shape: Shape,
  nodeGap: number
): Part {
  const byNode = new Map(items.map((item) => [item.node, item]))
  const [first, last] = shape.ends
  // As large on both sides of the edges as on the larger one.
  const sizeOf = ({ width, height, offset }: Item) => ({
    width: width + 2 * Math.abs(offset.x),
    height: height + 2 * Math.abs(offset.y)
  })
  const { places, trunk } = placeShape(
    shape,
    (node) => sizeOf(byNode.get(node)!),
    nodeGap,
    links.some((pair) =>
      pair.every(({ node }) => node === first || node === last)
    )
  )
  const linesOf = (axis: 'x' | 'y', side: 'width' | 'height'): Lines => {
    const sizes = items.map((item) => sizeOf(item)[side])
    const low = items.map(
      ({ node }, index) => places.get(node)![axis] - sizes[index]! / 2
    )
    const start = Math.min(...low)
    const lines = createLines(
      items.map((_, index) => index),
      items.map(() => 1)
    )
    items.forEach((_, index) => {
      lines.after[index] = low[index]! - start
      lines.before[index + 1] = low[index]! - start + sizes[index]!
    })
    return lines
  }
  const x = linesOf('x', 'width')
  const y = linesOf('y', 'height')
  return {
    items,
    links: [],
    x,
    y,
    trunk,
    box: {
      x: 0,
      y: 0,
      width: Math.max(...x.before),
      height: Math.max(...y.before)
    },
    moved: { x: 0, y: 0 }
  }
}

function createLines(first: number[], span: readonly number[]): Lines {
  const count = Math.max(...first.map((line, index) => line + span[index]!))
  return {
    first,
    span,
    count,
    extra: new Float64Array(count + 1),
    before: new Float64Array(count + 1),
    after: new Float64Array(count + 1)
  }
}

/** The connected parts of a level, with one link for all edges of a pair. */
function findParts({ items, links }: Level): {
  readonly members: Item[]
  readonly links: CellLink[]
}[] {
  const neighbors = new Map<Item, Map<Item, number>>(
    items.map((item) => [item, new Map()])
  )
  for (const [a, b] of links)
    for (const [from, to] of [
      [a, b],
      [b, a]
    ] as const)
      neighbors.get(from)!.set(to, (neighbors.get(from)!.get(to) ?? 0) + 1)
  const place = new Map<Item, number>()
  const parts = []
  for (const item of items) {
    if (place.has(item)) continue
    const members = [item]
    place.set(item, 0)
    // The list grows while the loop reads it.
    for (const member of members)
      for (const other of neighbors.get(member)!.keys())
        if (!place.has(other)) place.set(other, members.push(other) - 1)
    parts.push({
      members,
      links: members.flatMap((member, source) =>
        [...neighbors.get(member)!].flatMap(([other, count]) => {
          const target = place.get(other)!
          return source < target ? [{ source, target, count }] : []
        })
      )
    })
  }
  return parts
}

/** Places all boxes, from the outside to the inside. */
export function measureLevels(
  levels: readonly Level[],
  { x, y }: Pick<Draft<unknown, unknown>, 'x' | 'y'>,
  nodeGap: number
): void {
  for (const level of levels) measureInside(level, nodeGap)
  for (const { item, padding, parts } of [...levels].reverse()) {
    const left = item ? item.x - item.width / 2 + padding.left : 0
    const top = item ? item.y - item.height / 2 + padding.top : 0
    for (const part of parts) {
      part.moved = { x: part.moved.x + left, y: part.moved.y + top }
      part.items.forEach((inner, index) => {
        const { offset } = inner
        // In a shape, the lines count the middle of the node itself.
        const [offX, offY] = part.trunk ? [offset.x, offset.y] : [0, 0]
        inner.x = middleOf(part.x, index) + part.moved.x - offX
        inner.y = middleOf(part.y, index) + part.moved.y - offY
        if (inner.node < 0) return
        x[inner.node] = inner.x
        y[inner.node] = inner.y
      })
    }
  }
}

export function middleOf(
  { first, span, before, after }: Lines,
  box: number
): number {
  const line = first[box]!
  return (after[line]! + before[line + span[box]!]!) / 2
}

/** Sizes of the parts of one level and of the level itself. */
function measureInside(level: Level, nodeGap: number): void {
  const { parts, padding, item } = level
  for (const part of parts) measurePart(part, nodeGap)
  packParts(parts, nodeGap)
  if (!item) return
  const right = Math.max(...parts.map(({ box, moved }) => moved.x + box.width))
  const bottom = Math.max(
    ...parts.map(({ box, moved }) => moved.y + box.height)
  )
  item.width = padding.left + right + padding.right
  item.height = padding.top + bottom + padding.bottom
}

function measurePart(part: Part, nodeGap: number): void {
  if (part.trunk) return
  setLines(
    part.x,
    part.items.map(({ width }) => width),
    nodeGap
  )
  setLines(
    part.y,
    part.items.map(({ height }) => height),
    nodeGap
  )
  part.box = {
    x: 0,
    y: 0,
    width: part.x.after[part.x.count]!,
    height: part.y.after[part.y.count]!
  }
}

/** Moves the lines as close together as the boxes between them allow. */
function setLines(
  { first, span, count, extra, before, after }: Lines,
  sizes: readonly number[],
  nodeGap: number
): void {
  const endingAt: number[][] = Array.from({ length: count + 1 }, () => [])
  first.forEach((line, box) => endingAt[line + span[box]!]!.push(box))
  for (let line = 0; line <= count; line++) {
    before[line] = line > 0 ? before[line - 1]! : 0
    for (const box of endingAt[line]!)
      before[line] = Math.max(before[line]!, after[first[box]!]! + sizes[box]!)
    const isInside = line > 0 && line < count
    after[line] = before[line]! + extra[line]! + (isInside ? nodeGap : 0)
  }
}

/** Mirrors the inside of groups where that brings them closer to their links. */
export function turnLevels(
  levels: readonly Level[],
  { links, x, y }: Draft<unknown, unknown>
): boolean {
  if (levels.length === 1) return false
  const linksOf = new Map<number, number[]>()
  for (const { source, target } of links)
    for (const [node, other] of [
      [source, target],
      [target, source]
    ] as const)
      linksOf.set(node, [...(linksOf.get(node) ?? []), other])
  const nodesOf = ({ node, level }: Item): number[] =>
    level ? level.items.flatMap(nodesOf) : [node]
  let turned = false
  // Outer groups first, because they move the inner ones.
  for (const { parts, parent } of [...levels].reverse())
    for (const part of parent ? parts : [])
      for (const [lines, places, side, axis] of [
        [part.x, x, 'width', 'x'],
        [part.y, y, 'height', 'y']
      ] as const) {
        const middle = part.moved[axis] + part.box[side] / 2
        const moves = part.items.map(
          (item) => [item, 2 * (middle - item[axis])] as const
        )
        const inside = new Map(
          moves.flatMap(([item, move]) =>
            nodesOf(item).map((node) => [node, move] as const)
          )
        )
        let gain = 0
        for (const [node, move] of inside)
          for (const other of linksOf.get(node) ?? [])
            if (!inside.has(other))
              gain +=
                Math.abs(places[node]! - places[other]!) -
                Math.abs(places[node]! + move - places[other]!)
        if (gain <= 1e-6) continue
        turned = true
        if (part.trunk) {
          const size = part.box[side]
          for (let box = 0; box < lines.count; box++) {
            const end = size - lines.after[box]!
            lines.after[box] = size - lines.before[box + 1]!
            lines.before[box + 1] = end
          }
        } else
          lines.first = lines.first.map(
            (line, box) => lines.count - line - lines.span[box]!
          )
        const shift = (item: Item, move: number) => {
          item[axis] += move
          if (item.node >= 0) places[item.node]! += move
          for (const inner of item.level?.items ?? []) shift(inner, move)
          for (const { moved } of item.level?.parts ?? []) moved[axis] += move
        }
        for (const [item, move] of moves) shift(item, move)
      }
  return turned
}

/** Widens the space between boxes where more edges run than fit. */
export function addRoom(
  levels: readonly Level[],
  routes: readonly (readonly Point[])[],
  { laneSpacing, clearance }: { laneSpacing: number; clearance: number },
  nodeGap: number
): boolean {
  let grows = false
  for (const across of ['x', 'y'] as const) {
    const along = across === 'x' ? 'y' : 'x'
    const segments = routes.flatMap((points) =>
      points.slice(1).flatMap((b, index) => {
        const a = points[index]!
        return a[across] === b[across] && a[along] !== b[along]
          ? [
              {
                at: a[across],
                from: Math.min(a[along], b[along]),
                to: Math.max(a[along], b[along])
              }
            ]
          : []
      })
    )
    segments.sort((a, b) => a.at - b.at)
    for (const { parts, parent } of levels)
      for (const part of parts) {
        if (part.trunk) continue
        const { before, after, count, extra } = part[across]
        const start = part.moved[along]
        const end = start + part.box[across === 'x' ? 'height' : 'width']
        let next = 0
        for (let line = 0; line <= count; line++) {
          const isBorder = line === 0 || line === count
          // Around the whole picture, there is room enough.
          if (isBorder && !parent) continue
          const low =
            part.moved[across] + before[line]! - (line === 0 ? nodeGap : 0)
          const high =
            part.moved[across] + after[line]! + (line === count ? nodeGap : 0)
          while (next < segments.length && segments[next]!.at < low) next++
          const inside = []
          for (
            let index = next;
            index < segments.length && segments[index]!.at <= high;
            index++
          ) {
            const { from, to } = segments[index]!
            if (to > start && from < end) inside.push(segments[index]!)
          }
          const lanes = countTogether(inside)
          const needed =
            lanes === 0
              ? 0
              : (lanes - 1) * laneSpacing +
                clearance * 2 -
                (isBorder ? clearance : nodeGap)
          if (needed <= 0) continue
          extra[line] = needed
          grows = true
        }
      }
  }
  return grows
}

/** The largest number of stretches that lie side by side. */
function countTogether(
  stretches: readonly { readonly from: number; readonly to: number }[]
): number {
  const ends = stretches
    .flatMap(({ from, to }) => [
      [from, 1],
      [to, -1]
    ])
    .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)
  let now = 0
  let most = 0
  for (const [, change] of ends) most = Math.max(most, (now += change!))
  return most
}

function medianOf(values: number[]): number {
  return values.sort((a, b) => a - b)[values.length >> 1] ?? 0
}
