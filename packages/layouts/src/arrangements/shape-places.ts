import type { Point } from '@graphspotlight/core'

import { LinkGrid } from '../untangle.js'
import type { Body, Chain, Shapes, Star } from './shapes.js'

/** Up to this many leaves stand on one circle, then on two. */
const ONE_ROW = 24
const TWO_ROWS = 80
/** Links inside a shape are at least this share of a usual link. */
const SHORTEST = 0.75
const GROWTH = 1.06
const FULL = 2 * Math.PI
/** How often a chain in a tight place gets smoother. */
const SMOOTHINGS = 8
/** The directions that a chain with a loose end tries. */
const LOOSE_TURNS = 12
const LOOSE_ANGLE = Math.PI / 18
/** The least angle between a leaf and another link of its hub. */
const LEAST_ANGLE = 0.02

export interface ShapeInput {
  readonly x: Float64Array
  readonly y: Float64Array
  readonly width: Float64Array
  readonly height: Float64Array
  readonly nodeGap: number
  /** A usual link length. */
  readonly usual: number
  /** Smaller numbers come first in a fan. Without it, leaves stay near by. */
  readonly rank?: ArrayLike<number>
  /** The radius that each star and ring needed, by hub or first node. */
  readonly radii: Map<string, number>
}

interface Offsets {
  readonly x: number[]
  readonly y: number[]
}

const turned = (angle: number) => ((angle % FULL) + FULL) % FULL

/**
 * Where the members of a body belong, seen from its middle: leaves evenly around
 * their hub, between its other links, and the nodes of a ring on a circle that
 * is turned the way they already stand.
 */
export function offsetsOf(
  body: Body,
  { inner }: Shapes,
  input: ShapeInput,
  /** The positions in `input` are this much smaller than the picture. */
  scale = 1
): Offsets {
  const { x, y } = input
  const { ring, stars, members } = body
  const angle = (from: number, to: number) =>
    Math.atan2(y[to]! - y[from]!, x[to]! - x[from]!)
  const at = new Map<number, Point>()
  if (ring.length === 0) {
    const star = stars[0]!
    at.set(star.hub, { x: 0, y: 0 })
    const angles = inner[star.hub]!.map((node) => angle(star.hub, node))
    fan(star, angles, undefined, input, scale, at)
  } else {
    let middleX = 0
    let middleY = 0
    for (const node of ring) {
      middleX += x[node]! / ring.length
      middleY += y[node]! / ring.length
    }
    const count = ring.length
    const starOf = new Map(stars.map((star) => [star.hub, star]))
    const places = ring.map((_, index) => (index / count) * FULL)
    // The turn and direction with the shortest ways from where the nodes are.
    let best = { length: -1, turn: 0, sign: 1 }
    for (const sign of [1, -1]) {
      let sumX = 0
      let sumY = 0
      for (const [index, node] of ring.entries()) {
        const dx = x[node]! - middleX
        const dy = y[node]! - middleY
        const back = -sign * places[index]!
        sumX += dx * Math.cos(back) - dy * Math.sin(back)
        sumY += dx * Math.sin(back) + dy * Math.cos(back)
      }
      const length = Math.hypot(sumX, sumY)
      if (length > best.length)
        best = { length, turn: Math.atan2(sumY, sumX), sign }
    }
    const angles = places.map((place) => best.turn + best.sign * place)
    const place = (radius: number) => {
      for (const [index, node] of ring.entries())
        at.set(node, {
          x: Math.cos(angles[index]!) * radius,
          y: Math.sin(angles[index]!) * radius
        })
      for (const [index, node] of ring.entries()) {
        const star = starOf.get(node)
        if (!star) continue
        const from = at.get(node)!
        const others = inner[node]!.map((other) => {
          const to = at.get(other)
          return to
            ? Math.atan2(to.y - from.y, to.x - from.x)
            : angle(node, other)
        })
        fan(star, others, angles[index]!, input, scale, at)
      }
    }
    grow(
      `ring ${ring[0]}`,
      (input.usual * SHORTEST) / 2 / Math.sin(Math.PI / count),
      input,
      scale,
      place,
      () =>
        members.every((node, index) => {
          for (let other = 0; other < index; other++)
            if (!isClear(node, members[other]!, at, input)) return false
          return true
        })
    )
  }
  return {
    x: members.map((node) => at.get(node)!.x / scale),
    y: members.map((node) => at.get(node)!.y / scale)
  }
}

/** Places leaves around their hub, which already has a place. */
function fan(
  { hub, leaves }: Star,
  /** The directions of all other links of the hub. */
  others: readonly number[],
  /** The way out of a ring. Leaves stay on that side. */
  outward: number | undefined,
  input: ShapeInput,
  scale: number,
  at: Map<number, Point>
): void {
  const { x, y, width, height, nodeGap, usual, rank } = input
  const { x: hubX, y: hubY } = at.get(hub)!
  const sorted = others.map(turned).sort((a, b) => a - b)
  let gaps = sorted.map((from, index) => ({
    from,
    size: turned(sorted[(index + 1) % sorted.length]! - from) || FULL,
    leaves: 0
  }))
  if (sorted.length > 1)
    gaps = gaps.filter(({ size }) => size < FULL && size > LEAST_ANGLE)
  if (outward !== undefined)
    gaps = gaps.filter(
      ({ from, size }) =>
        Math.abs(turned(from + size / 2 - outward + Math.PI) - Math.PI) <
        Math.PI / 2
    )
  if (gaps.length === 0)
    gaps = [
      outward === undefined
        ? { from: -Math.PI / 2, size: FULL, leaves: 0 }
        : { from: outward - Math.PI / 2, size: Math.PI, leaves: 0 }
    ]
  // The leaves start after the link in front of the widest gap.
  const widest = gaps.reduce((best, next) =>
    next.size > best.size + 1e-9 ? next : best
  )
  gaps = [
    ...gaps.slice(gaps.indexOf(widest)),
    ...gaps.slice(0, gaps.indexOf(widest))
  ]
  const isFree = others.length === 0 && outward === undefined
  for (let leaf = 0; leaf < leaves.length; leaf++) {
    let best = gaps[0]!
    for (const next of gaps)
      if (next.size / (next.leaves + 1) > best.size / (best.leaves + 1) + 1e-9)
        best = next
    best.leaves++
  }
  const angles = gaps.flatMap(({ from, size, leaves: count }) =>
    Array.from({ length: count }, (_, index) =>
      isFree
        ? from + (index / count) * size
        : from + ((index + 1) / (count + 1)) * size
    )
  )
  const start = gaps[0]!.from
  const now = new Map(
    leaves.map((leaf) => [
      leaf,
      turned(Math.atan2(y[leaf]! - y[hub]!, x[leaf]! - x[hub]!) - start)
    ])
  )
  const order = [...leaves].sort(
    (a, b) =>
      (rank ? rank[a]! - rank[b]! : 0) || now.get(a)! - now.get(b)! || a - b
  )
  const count = leaves.length + others.length
  const rows =
    count <= ONE_ROW
      ? 1
      : count <= TWO_ROWS
        ? 2
        : Math.round(Math.sqrt(count / FULL))
  let deep = 0
  for (const leaf of leaves)
    deep = Math.max(
      deep,
      Math.hypot(width[leaf]! + nodeGap, height[leaf]! + nodeGap)
    )
  const place = (radius: number) => {
    for (const [index, leaf] of order.entries()) {
      const reach = radius + (index % rows) * deep
      at.set(leaf, {
        x: hubX + Math.cos(angles[index]!) * reach,
        y: hubY + Math.sin(angles[index]!) * reach
      })
    }
  }
  grow(
    `star ${hub}`,
    usual * SHORTEST,
    input,
    scale,
    place,
    () =>
      areClear(order, at, input, rows + 1) &&
      leaves.every((leaf) => isClear(leaf, hub, at, input))
  )
}

/** Makes a shape larger until its nodes have room. */
function grow(
  name: string,
  least: number,
  { radii }: ShapeInput,
  scale: number,
  place: (radius: number) => void,
  isClear: () => boolean
): void {
  let radius = radii.get(name) ?? 0
  // While the nodes still move, the size from the last check is close enough.
  const isKnown = radius > 0 && scale !== 1
  if (!isKnown) radius = least
  place(radius)
  if (isKnown) return
  while (!isClear()) {
    radius *= GROWTH
    place(radius)
  }
  radii.set(name, radius)
}

type Sizes = Pick<ShapeInput, 'width' | 'height' | 'nodeGap'>

function isClear(
  a: number,
  b: number,
  at: ReadonlyMap<number, Point>,
  { width, height, nodeGap }: Sizes
): boolean {
  const from = at.get(a)!
  const to = at.get(b)!
  return (
    Math.abs(from.x - to.x) >= (width[a]! + width[b]!) / 2 + nodeGap ||
    Math.abs(from.y - to.y) >= (height[a]! + height[b]!) / 2 + nodeGap
  )
}

/** Compares each node with the next ones on its circle. */
function areClear(
  nodes: readonly number[],
  at: ReadonlyMap<number, Point>,
  sizes: Sizes,
  ahead = 2
): boolean {
  return nodes.every((node, index) => {
    for (let step = 1; step <= Math.min(ahead, nodes.length - 1); step++)
      if (!isClear(node, nodes[(index + step) % nodes.length]!, at, sizes))
        return false
    return true
  })
}

/** A round area that belongs to a body. */
interface Circle {
  readonly body: number
  /** The node in its middle, or -1 for the middle of a ring. */
  readonly hub: number
  x: number
  y: number
  readonly radius: number
}

/**
 * Moves every body as a whole to where its members are, shapes it, and pushes
 * everything else out of it.
 */
export function keepShapes(
  shapes: Shapes,
  input: ShapeInput,
  scale: number
): void {
  const { x, y, width, height, nodeGap } = input
  const { bodies } = shapes
  const circles: Circle[] = []
  const bodyOf = new Int32Array(x.length).fill(-1)
  for (const [body, shape] of bodies.entries()) {
    const { ring, stars, members } = shape
    const offsets = offsetsOf(shape, shapes, input, scale)
    const count = members.length
    let middleX = 0
    let middleY = 0
    for (const [index, node] of members.entries()) {
      middleX += (x[node]! - offsets.x[index]!) / count
      middleY += (y[node]! - offsets.y[index]!) / count
    }
    for (const [index, node] of members.entries()) {
      x[node] = middleX + offsets.x[index]!
      y[node] = middleY + offsets.y[index]!
      bodyOf[node] = body
    }
    const reach = (nodes: readonly number[], fromX: number, fromY: number) =>
      Math.max(
        ...nodes.map((node) => Math.hypot(x[node]! - fromX, y[node]! - fromY))
      )
    if (ring.length > 0)
      circles.push({
        body,
        hub: -1,
        x: middleX,
        y: middleY,
        radius: reach(ring, middleX, middleY)
      })
    for (const { hub, leaves } of stars)
      circles.push({
        body,
        hub,
        x: x[hub]!,
        y: y[hub]!,
        radius: reach(leaves, x[hub]!, y[hub]!)
      })
  }
  const roomOf = (node: number) =>
    ((width[node]! + height[node]!) / 2 + nodeGap) / scale
  const free: number[] = []
  let widest = 0
  for (let node = 0; node < x.length; node++) {
    if (bodyOf[node] !== -1) continue
    free.push(node)
    widest = Math.max(widest, roomOf(node))
  }
  free.sort((a, b) => x[a]! - x[b]!)
  const left = free.map((node) => x[node]!)
  const moveX = new Float64Array(bodies.length)
  const moveY = new Float64Array(bodies.length)
  for (const [index, circle] of circles.entries()) {
    const mass = bodies[circle.body]!.members.length
    let low = 0
    let high = left.length
    const from = circle.x - circle.radius - widest
    while (low < high) {
      const middle = (low + high) >> 1
      if (left[middle]! < from) low = middle + 1
      else high = middle
    }
    for (
      let at = low;
      at < free.length && left[at]! < circle.x + circle.radius + widest;
      at++
    ) {
      const node = free[at]!
      const dx = x[node]! - circle.x
      const dy = y[node]! - circle.y
      const distance = Math.hypot(dx, dy) || 1e-9
      const missing = circle.radius + roomOf(node) - distance
      if (missing <= 0) continue
      const share = missing / distance / (mass + 1)
      x[node]! += dx * share * mass
      y[node]! += dy * share * mass
      moveX[circle.body]! -= dx * share
      moveY[circle.body]! -= dy * share
    }
    for (let other = index + 1; other < circles.length; other++) {
      const next = circles[other]!
      if (next.body === circle.body) continue
      const dx = next.x - circle.x
      const dy = next.y - circle.y
      const distance = Math.hypot(dx, dy) || 1e-9
      const missing =
        circle.radius + next.radius + (2 * nodeGap) / scale - distance
      if (missing <= 0) continue
      const nextMass = bodies[next.body]!.members.length
      const share = missing / distance / (mass + nextMass)
      moveX[circle.body]! -= dx * share * nextMass
      moveY[circle.body]! -= dy * share * nextMass
      moveX[next.body]! += dx * share * mass
      moveY[next.body]! += dy * share * mass
    }
  }
  for (const [body, { members }] of bodies.entries())
    for (const node of members) {
      x[node]! += moveX[body]!
      y[node]! += moveY[body]!
    }
}

/** Draws each chain as an even curve, if nothing is in its way. */
export function* straightenChains(
  chains: readonly Chain[],
  links: readonly { readonly source: number; readonly target: number }[],
  { x, y, width, height, nodeGap, usual }: ShapeInput
): Generator<void, void> {
  if (chains.length === 0) return
  const grid = new LinkGrid(
    links.map(({ source, target }) => [source, target] as const),
    x,
    y,
    usual
  )
  const linksOf = new Map<number, number[]>(
    chains.flatMap(({ nodes }) => nodes.map((node) => [node, []]))
  )
  for (const [link, { source, target }] of links.entries()) {
    grid.add(link)
    linksOf.get(source)?.push(link)
    linksOf.get(target)?.push(link)
  }
  yield
  const crossings = (path: readonly number[]) => {
    let count = 0
    for (let index = 1; index < path.length; index++) {
      const a = path[index - 1]!
      const b = path[index]!
      count += grid.crossings(x[a]!, y[a]!, x[b]!, y[b]!, a, b)
    }
    return count
  }
  const isFree = (nodes: readonly number[]) =>
    nodes.every((node) => {
      for (let other = 0; other < x.length; other++)
        if (
          other !== node &&
          Math.abs(x[node]! - x[other]!) <
            (width[node]! + width[other]!) / 2 + nodeGap - 1e-6 &&
          Math.abs(y[node]! - y[other]!) <
            (height[node]! + height[other]!) / 2 + nodeGap - 1e-6
        )
          return false
      return true
    })
  for (const { start, nodes, end } of chains) {
    const count = nodes.length
    const path = end < 0 ? [start, ...nodes] : [start, ...nodes, end]
    const before = nodes.map((node) => ({ x: x[node]!, y: y[node]! }))
    const own = new Set(nodes.flatMap((node) => linksOf.get(node)!))
    for (const link of own) grid.remove(link)
    const least = crossings(path)
    const attempt = (places: readonly Point[]) => {
      for (const [index, node] of nodes.entries()) {
        x[node] = places[index]!.x
        y[node] = places[index]!.y
      }
      if (isFree(nodes) && crossings(path) <= least) return true
      for (const [index, node] of nodes.entries()) {
        x[node] = before[index]!.x
        y[node] = before[index]!.y
      }
      return false
    }
    const last = path.at(-1)!
    const startX = x[start]!
    const startY = y[start]!
    const dx = x[last]! - startX
    const dy = y[last]! - startY
    const chord = Math.hypot(dx, dy) || 1
    let room = 0
    for (let index = 1; index < path.length; index++)
      room = Math.max(
        room,
        Math.hypot(
          (width[path[index]!]! + width[path[index - 1]!]!) / 2 + nodeGap,
          (height[path[index]!]! + height[path[index - 1]!]!) / 2 + nodeGap
        )
      )
    const step = Math.max(room, usual * SHORTEST)
    const even =
      end < 0
        ? looseCourses(startX, startY, dx, dy, step, count)
        : arcs(startX, startY, dx, dy, (step * (count + 1)) / chord, before)
    if (!even.some(attempt)) {
      // Something is in the way, so the chain only loses its kinks.
      const smooth: (readonly Point[])[] = []
      let course: Point[] = [
        { x: startX, y: startY },
        ...before,
        ...(end < 0 ? [] : [{ x: x[end]!, y: y[end]! }])
      ]
      for (let round = 0; round < SMOOTHINGS; round++) {
        course = course.map((point, index) => {
          const a = course[index - 1]
          const b = course[index + 1]
          return a && b
            ? {
                x: point.x / 2 + (a.x + b.x) / 4,
                y: point.y / 2 + (a.y + b.y) / 4
              }
            : point
        })
        smooth.push(course.slice(1, count + 1))
      }
      smooth.reverse().some(attempt)
    }
    for (const link of own) grid.add(link)
    yield
  }
}

/** Straight lines away from a node, the present direction first. */
function looseCourses(
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  step: number,
  count: number
): (readonly Point[])[] {
  return Array.from({ length: LOOSE_TURNS }, (_, turn) => {
    const angle =
      Math.atan2(dy, dx) +
      Math.ceil(turn / 2) * (turn % 2 === 0 ? LOOSE_ANGLE : -LOOSE_ANGLE)
    return Array.from({ length: count }, (_, index) => ({
      x: startX + Math.cos(angle) * step * (index + 1),
      y: startY + Math.sin(angle) * step * (index + 1)
    }))
  })
}

/** Curves between two nodes, first on the side where the chain is now. */
function arcs(
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  /** How much longer than the straight line the chain has to be. */
  longer: number,
  now: readonly Point[]
): (readonly Point[])[] {
  let lean = 0
  for (const point of now)
    lean += dx * (point.y - startY) - dy * (point.x - startX)
  const side = lean < 0 ? -1 : 1
  return [
    [1, side],
    [1.15, side],
    [1.4, side],
    [1, -side],
    [1.4, -side]
  ].map(([share, sign]) =>
    arc(startX, startY, dx, dy, Math.max(longer, 1) * share!, sign!, now.length)
  )
}

/** Points at even distances on a part of a circle between two places. */
function arc(
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  /** How much longer than the straight line the curve is. */
  longer: number,
  side: number,
  count: number
): Point[] {
  // Half the angle of the arc, from: angle / sin(angle) = longer.
  let low = 0
  let high = Math.PI - 1e-3
  for (let round = 0; round < 40; round++) {
    const middle = (low + high) / 2
    if (middle / Math.sin(middle) < longer) low = middle
    else high = middle
  }
  const half = low
  return Array.from({ length: count }, (_, index) => {
    const share = (index + 1) / (count + 1)
    let along = share
    let across = 0
    if (half > 1e-3) {
      const angle = half * (2 * share - 1)
      along = 0.5 + Math.sin(angle) / (2 * Math.sin(half))
      across = (Math.cos(angle) - Math.cos(half)) / (2 * Math.sin(half))
    }
    return {
      x: startX + dx * along - dy * across * side,
      y: startY + dy * along + dx * across * side
    }
  })
}
