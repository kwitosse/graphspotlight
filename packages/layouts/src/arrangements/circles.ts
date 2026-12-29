import { packParts } from '../hierarchical-packing.js'
import { arrangement, type DirectLayout, type Draft } from './arrange.js'
import { orderCircle } from './circle-order.js'

/** Free space between two nodes. */
const GAP = 16
/** From a node to the name below it. */
const NAME_DISTANCE = 9
const MAX_NAME_WIDTH = 160
/** Between two parts without a link. */
const PART_GAP = 40
/** Room for a line on its way in, to each side. */
const LINE_ROOM = Math.PI / 12
const HALF = Math.PI / 2
/** Sides of the shape that stands for a large balloon. */
const CORNERS = 32
/** Width divided by height, close to that of most graph views. */
const ASPECT_RATIO = 1.6
const TURNS = 24

export interface CircleTreeOptions {
  readonly center: { readonly x: number; readonly y: number }
  /** Turns the picture. By default, it turns until it fits a view best. */
  readonly startAngle: number | undefined
  readonly clockwise: boolean
}

/**
 * A circle of its own for each part that stays connected when any one node is
 * removed. The circles hang together like a tree, with branches on the outside.
 */
export function createCircleTreeLayout<N, E>({
  center,
  startAngle,
  clockwise
}: CircleTreeOptions): DirectLayout<N, E> {
  return arrangement({ name: 'circular', options: { center } }, (draft) => {
    const neighbors = readNeighbors(draft)
    const reach = Float64Array.from(draft.width, (width, node) => {
      const name = draft.names.get(node)
      const below = name ? NAME_DISTANCE + name.height : 0
      const across = Math.hypot(width, draft.height[node]! + below)
      return (
        (Math.max(across, Math.min(MAX_NAME_WIDTH, name?.width ?? 0)) + GAP) / 2
      )
    })
    const parts = findCircles(neighbors).map((circles) => {
      const balloons = new Map<Circle, Balloon>()
      for (const circle of [...circles].reverse())
        balloons.set(circle, inflate(circle, reach, neighbors, balloons))
      const places = unfold(balloons.get(circles[0]!)!)
      return turnPart(places, draft, startAngle, clockwise)
    })
    packParts(parts, PART_GAP)
    for (const { places, moved } of parts)
      for (const { node, x, y, outward } of places) {
        draft.x[node] = x + moved.x
        draft.y[node] = y + moved.y
        if (outward !== undefined) draft.outward.set(node, outward)
      }
  })
}

/** All other nodes that each node is linked with, once each. */
function readNeighbors({ nodes, links }: Draft<unknown, unknown>): number[][] {
  const neighbors = nodes.map(() => new Set<number>())
  for (const { source, target } of links) {
    neighbors[source]!.add(target)
    neighbors[target]!.add(source)
  }
  return neighbors.map((others) => [...others])
}

/** Nodes on one circle, or a single node. */
interface Circle {
  readonly nodes: readonly number[]
  /** The node that the line from the inner circle leads to. */
  readonly entry: number | undefined
  /**
   * The node of the inner circle that belongs to this one as well. The circle
   * leaves a gap on its side.
   */
  readonly shared: number | undefined
  /** The circles that hang on each node. */
  readonly kids: Map<number, Circle[]>
}

/** The circles of each connected part, each one before those that hang on it. */
function findCircles(neighbors: readonly (readonly number[])[]): Circle[][] {
  const blocks = findBlocks(neighbors)
  const blocksOf: number[][] = neighbors.map(() => [])
  blocks.forEach((block, index) => {
    for (const node of block) blocksOf[node]!.push(index)
  })
  const isUsed = new Uint8Array(blocks.length)
  /** The largest circle that a node is on. */
  const circleOf = (node: number): number | undefined => {
    let best: number | undefined
    for (const index of blocksOf[node]!)
      if (
        !isUsed[index] &&
        blocks[index]!.length > 2 &&
        (best === undefined || blocks[index]!.length > blocks[best]!.length)
      )
        best = index
    return best
  }
  const enter = (node: number): Circle => {
    const index = circleOf(node)
    if (index !== undefined) isUsed[index] = 1
    return {
      nodes: index === undefined ? [node] : blocks[index]!,
      entry: node,
      shared: undefined,
      kids: new Map()
    }
  }
  const isSeen = new Uint8Array(neighbors.length)
  return neighbors.flatMap((_, first) => {
    if (isSeen[first]) return []
    const members = [first]
    isSeen[first] = 1
    // The list grows while the loop reads it.
    for (const node of members)
      for (const other of neighbors[node]!)
        if (!isSeen[other]) {
          isSeen[other] = 1
          members.push(other)
        }
    const start = findMiddle(members, neighbors, (node) => {
      const index = circleOf(node)
      return index === undefined ? 1 : blocks[index]!.length
    })
    const circles: Circle[] = [{ ...enter(start), entry: undefined }]
    for (const { nodes, kids } of circles)
      for (const node of nodes) {
        const own: Circle[] = []
        for (const index of blocksOf[node]!) {
          if (isUsed[index]) continue
          isUsed[index] = 1
          const others = blocks[index]!.filter((other) => other !== node)
          own.push(
            others.length === 1
              ? enter(others[0]!)
              : {
                  nodes: others,
                  entry: undefined,
                  shared: node,
                  kids: new Map()
                }
          )
        }
        if (own.length > 0) kids.set(node, own)
        circles.push(...own)
      }
    return [circles]
  })
}

/** The node on the largest circle. Without a circle, the middle of the tree. */
function findMiddle(
  members: readonly number[],
  neighbors: readonly (readonly number[])[],
  sizeOf: (node: number) => number
): number {
  let largest = members[0]!
  let size = 1
  for (const node of members) {
    const own = sizeOf(node)
    if (own > size) {
      largest = node
      size = own
    }
  }
  if (size > 1) return largest
  // Leaves go first, until one or two nodes are left.
  const open = new Map(
    members.map((node) => [node, neighbors[node]!.length] as const)
  )
  const line = members.filter((node) => open.get(node)! <= 1)
  for (const node of line)
    for (const other of neighbors[node]!) {
      const left = open.get(other)! - 1
      open.set(other, left)
      if (left === 1) line.push(other)
    }
  return line.at(-1)!
}

/** The largest parts that stay connected when any one node is removed. */
function findBlocks(neighbors: readonly (readonly number[])[]): number[][] {
  const count = neighbors.length
  const found = new Int32Array(count).fill(-1)
  /** The earliest node that a node and those after it lead back to. */
  const low = new Int32Array(count)
  const next = new Int32Array(count)
  const blocks: number[][] = []
  let time = 0
  for (let root = 0; root < count; root++) {
    if (found[root]! >= 0) continue
    const way = [root]
    const open = [root]
    found[root] = low[root] = time++
    while (way.length > 0) {
      const node = way.at(-1)!
      if (next[node]! < neighbors[node]!.length) {
        const other = neighbors[node]![next[node]!++]!
        if (found[other]! >= 0) {
          low[node] = Math.min(low[node]!, found[other]!)
          continue
        }
        found[other] = low[other] = time++
        way.push(other)
        open.push(other)
        continue
      }
      way.pop()
      const above = way.at(-1)
      if (above === undefined) continue
      low[above] = Math.min(low[above]!, low[node]!)
      if (low[node]! < found[above]!) continue
      const block = open.splice(open.lastIndexOf(node))
      block.push(above)
      blocks.push(block)
    }
  }
  return blocks
}

interface Disc {
  readonly x: number
  readonly y: number
  readonly radius: number
}

/**
 * A circle with everything that hangs on it. The line in comes from the left and
 * leads along the x axis.
 */
interface Balloon {
  readonly nodes: readonly Place[]
  readonly kids: readonly Hanging[]
  /** Discs that cover everything, or the corners of a shape around it. */
  readonly outline: readonly Disc[]
  /** Its left end, and how far it reaches from there. */
  readonly start: number
  readonly size: number
}

interface Place {
  readonly node: number
  readonly x: number
  readonly y: number
  /** The way out of the picture, for nodes without anything outside. */
  readonly outward?: number | undefined
}

interface Hanging {
  readonly balloon: Balloon
  /** Where its own zero lies. */
  readonly x: number
  readonly y: number
  /** The direction away from the node that it hangs on. */
  readonly angle: number
}

/** A balloon as seen from the node that it hangs on. */
interface Spoke {
  readonly balloon: Balloon
  readonly distance: number
  /** 0 leads straight away from the circle. */
  readonly angle: number
}

function inflate(
  circle: Circle,
  reach: Float64Array,
  neighbors: readonly (readonly number[])[],
  balloons: ReadonlyMap<Circle, Balloon>
): Balloon {
  const { nodes, entry, shared, kids } = circle
  const balloonsAt = (node: number) =>
    (kids.get(node) ?? []).map((kid) => balloons.get(kid)!)
  if (nodes.length === 1) {
    const node = nodes[0]!
    const own = balloonsAt(node)
    const spokes = spread(
      own,
      reach[node]!,
      Math.PI - (entry === undefined ? 0 : LINE_ROOM),
      true
    )
    return enclose(
      [
        {
          node,
          x: 0,
          y: 0,
          outward: own.length === 0 && entry !== undefined ? 0 : undefined
        }
      ],
      spokes.map(({ balloon, distance, angle }) => ({
        balloon,
        x: distance * Math.cos(angle),
        y: distance * Math.sin(angle),
        angle
      })),
      reach
    )
  }

  const line = orderNodes(nodes, shared, neighbors)
  // The side of the way in comes first.
  const first = line.indexOf(entry ?? shared ?? line[0]!)
  const slots = [...line.slice(first), ...line.slice(0, first)].map((node) => ({
    node,
    reach: reach[node]!,
    spokes:
      node === shared
        ? []
        : spread(balloonsAt(node), reach[node]!, HALF, false, node === entry)
  }))
  /** The angle that a slot needs to both sides, on a circle of this size. */
  const needs = (radius: number) =>
    slots.map(({ reach, spokes }) => {
      const sides = { low: 0, high: 0 }
      widen(sides, radius, 0, reach)
      for (const { balloon, distance, angle } of spokes) {
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        for (const { x, y, radius: own } of balloon.outline)
          widen(
            sides,
            radius + (distance + x) * cos - y * sin,
            (distance + x) * sin + y * cos,
            own
          )
      }
      return sides
    })
  const sumOf = (radius: number) =>
    needs(radius).reduce((sum, { low, high }) => sum + low + high, 0)
  const radius = smallest(
    Math.max(...slots.map(({ reach }) => reach)),
    (radius) => sumOf(radius) <= 2 * Math.PI
  )
  const sides = needs(radius)
  const slack = (2 * Math.PI - sumOf(radius)) / slots.length
  const places: Place[] = []
  const hanging: Hanging[] = []
  let angle = Math.PI
  slots.forEach(({ node, spokes }, index) => {
    if (index > 0) angle += sides[index - 1]!.high + sides[index]!.low + slack
    if (node === shared) return
    const x = radius * Math.cos(angle)
    const y = radius * Math.sin(angle)
    places.push({
      node,
      x,
      y,
      outward: spokes.length === 0 && node !== entry ? angle : undefined
    })
    for (const { balloon, distance, angle: turn } of spokes)
      hanging.push({
        balloon,
        x: x + distance * Math.cos(angle + turn),
        y: y + distance * Math.sin(angle + turn),
        angle: angle + turn
      })
  })
  return enclose(places, hanging, reach)
}

function orderNodes(
  nodes: readonly number[],
  shared: number | undefined,
  neighbors: readonly (readonly number[])[]
): number[] {
  const all = shared === undefined ? nodes : [shared, ...nodes]
  const numbers = new Map(all.map((node, index) => [node, index]))
  return orderCircle(
    all.map((node) =>
      neighbors[node]!.flatMap((other) => numbers.get(other) ?? [])
    )
  ).map((index) => all[index]!)
}

/**
 * Arranges balloons around a node, the largest in the middle. They stay within
 * `limit` to both sides of the way out.
 */
function spread(
  balloons: readonly Balloon[],
  reach: number,
  limit: number,
  fills: boolean,
  hasLine = false
): Spoke[] {
  if (balloons.length === 0) return []
  const line: (Balloon | undefined)[] = hasLine ? [undefined] : []
  ;[...balloons]
    .sort((a, b) => b.size - a.size)
    .forEach((balloon) => {
      if (line.length % 2) line.push(balloon)
      else line.unshift(balloon)
    })
  /** The angle to each side that a balloon takes at this distance. */
  const halfOf = ({ outline }: Balloon, distance: number) => {
    const sides = { low: 0, high: 0 }
    for (const { x, y, radius } of outline)
      widen(sides, distance + x, y, radius)
    return Math.max(sides.low, sides.high)
  }
  const halves = (distance: number) =>
    line.map((balloon) =>
      balloon
        ? halfOf(balloon, Math.max(distance, reach - balloon.start))
        : LINE_ROOM
    )
  const sumOf = (values: readonly number[]) =>
    values.reduce((sum, half) => sum + half, 0)
  /** How far the line reaches to its first side. The way in is at 0. */
  const before = (values: readonly number[]) =>
    hasLine
      ? 2 * sumOf(values.slice(0, line.indexOf(undefined))) + LINE_ROOM
      : sumOf(values)
  const distance = smallest(reach, (distance) => {
    const own = halves(distance)
    const first = before(own)
    return (
      own.every((half) => half <= HALF) &&
      Math.max(first, 2 * sumOf(own) - first) <= limit
    )
  })
  const own = halves(distance)
  const slack = fills ? (limit - sumOf(own)) / line.length : 0
  let angle = fills ? -limit : -before(own)
  return line.flatMap((balloon, index) => {
    const half = own[index]! + slack
    angle += half
    const spoke = balloon && {
      balloon,
      // A small one comes closer, as far as its share of the angle allows.
      distance: smallest(
        reach - balloon.start,
        (distance) => halfOf(balloon, distance) <= Math.min(half, HALF) + 1e-9
      ),
      angle
    }
    angle += half
    return spoke ?? []
  })
}

/** Makes the angles to both sides of the x axis large enough for a disc. */
function widen(
  sides: { low: number; high: number },
  x: number,
  y: number,
  radius: number
): void {
  const distance = Math.hypot(x, y)
  const half = radius < distance ? Math.asin(radius / distance) : HALF
  const turn = Math.atan2(y, x)
  sides.low = Math.max(sides.low, half - turn)
  sides.high = Math.max(sides.high, half + turn)
}

function enclose(
  nodes: readonly Place[],
  kids: readonly Hanging[],
  reach: Float64Array
): Balloon {
  const discs: Disc[] = nodes.map(({ node, x, y }) => ({
    x,
    y,
    radius: reach[node]!
  }))
  for (const { balloon, x, y, angle } of kids) {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (const disc of balloon.outline)
      discs.push({
        x: x + disc.x * cos - disc.y * sin,
        y: y + disc.x * sin + disc.y * cos,
        radius: disc.radius
      })
  }
  const outline = discs.length > CORNERS ? surround(discs) : discs
  let start = Infinity
  let size = 0
  for (const { x, radius } of outline) start = Math.min(start, x - radius)
  for (const { x, y, radius } of outline)
    size = Math.max(size, Math.hypot(x - start, y) + radius)
  return { nodes, kids, outline, start, size }
}

/** The corners of a shape with a fixed number of sides around all discs. */
function surround(discs: readonly Disc[]): Disc[] {
  const step = (2 * Math.PI) / CORNERS
  const sides = Array.from({ length: CORNERS }, (_, index) => {
    const cos = Math.cos(index * step)
    const sin = Math.sin(index * step)
    let far = -Infinity
    for (const { x, y, radius } of discs)
      far = Math.max(far, x * cos + y * sin + radius)
    return { cos, sin, far }
  })
  return sides.map((a, index) => {
    const b = sides[(index + 1) % CORNERS]!
    return {
      x: (a.far * b.sin - b.far * a.sin) / Math.sin(step),
      y: (b.far * a.cos - a.far * b.cos) / Math.sin(step),
      radius: 0
    }
  })
}

/** The smallest value from `start` on that fits. Larger ones must fit too. */
function smallest(start: number, fits: (value: number) => boolean): number {
  if (fits(start)) return start
  let low = start
  let high = start * 2
  while (!fits(high)) {
    low = high
    high *= 2
  }
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2
    if (fits(middle)) high = middle
    else low = middle
  }
  return high
}

/** The places of all nodes in one picture. */
function unfold(root: Balloon): Place[] {
  const places: Place[] = []
  const open: Hanging[] = [{ balloon: root, x: 0, y: 0, angle: 0 }]
  for (const { balloon, x, y, angle } of open) {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const turn = (point: { x: number; y: number }) => ({
      x: x + point.x * cos - point.y * sin,
      y: y + point.x * sin + point.y * cos
    })
    for (const place of balloon.nodes)
      places.push({
        node: place.node,
        ...turn(place),
        outward: place.outward === undefined ? undefined : place.outward + angle
      })
    for (const kid of balloon.kids)
      open.push({ ...kid, ...turn(kid), angle: kid.angle + angle })
  }
  return places
}

function turnPart(
  places: readonly Place[],
  { width, height }: Draft<unknown, unknown>,
  startAngle: number | undefined,
  clockwise: boolean
) {
  const turnBy = (angle: number) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const flip = clockwise ? -1 : 1
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    const turned = places.map(({ node, x, y, outward }): Place => {
      const place = { x: x * cos - y * sin, y: flip * (x * sin + y * cos) }
      const [halfWidth, halfHeight] = [width[node]! / 2, height[node]! / 2]
      left = Math.min(left, place.x - halfWidth)
      right = Math.max(right, place.x + halfWidth)
      top = Math.min(top, place.y - halfHeight)
      bottom = Math.max(bottom, place.y + halfHeight)
      return {
        node,
        ...place,
        outward: outward === undefined ? undefined : flip * (outward + angle)
      }
    })
    const box = { x: left, y: top, width: right - left, height: bottom - top }
    return { places: turned, box, moved: { x: 0, y: 0 } }
  }
  if (startAngle !== undefined) return turnBy(startAngle)
  let best = turnBy(0)
  const sizeOf = ({ box }: typeof best) =>
    Math.max(box.width / ASPECT_RATIO, box.height)
  for (let turn = 1; turn < TURNS; turn++) {
    const other = turnBy((turn * 2 * Math.PI) / TURNS)
    if (sizeOf(other) < sizeOf(best) - 1e-6) best = other
  }
  return best
}
