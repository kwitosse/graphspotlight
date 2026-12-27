/** Up to this many bodies share one leaf. Comparing them beats more levels. */
const LEAF_SIZE = 8
/**
 * Leaves only exceed their size when bodies are closer than the tree resolves.
 * Beyond this many, comparing them all would take minutes in a large pile.
 */
const PILE_SIZE = 64
/** Barnes-Hut accuracy: wider cells than this share of the distance open. */
const THETA = 1.2
/** Bodies per chunk. A chunk takes a few milliseconds at most. */
const CHUNK = 2048
const LINK_CHUNK = 32_768
const VELOCITY_KEPT = 0.6
const COLLISION_STRENGTH = 0.7
/** How much a body follows the forces once a moving one runs into it. */
const WOKEN = 0.5
/** Squared share of the room between two bodies at which that happens. */
const TIGHT = 0.85
/** Center of mass x and y, mass and squared opening distance. */
const CELL_FIELDS = 4
/** Bounding box, then the largest radius inside. */
const BOX_FIELDS = 5

export interface FlatBodies {
  readonly x: Float64Array
  readonly y: Float64Array
  /** How many nodes each body stands for. */
  readonly mass: Float64Array
  /** Bodies keep the sum of their radii between them. */
  readonly radius: Float64Array
}

export interface FlatLinks {
  readonly source: Uint32Array
  readonly target: Uint32Array
  readonly weight: Float64Array
  readonly length: Float64Array
}

export interface FlatForceOptions {
  readonly ticks: number
  readonly startAlpha: number
  readonly finalAlpha: number
  /** Negative values push, as in d3-force. */
  readonly charge: number
  readonly centerStrength: number
  /** The number of last ticks that also push touching bodies apart. */
  readonly collisionTicks: number
  /**
   * How much each body follows the forces, from 0 (stays in place) to 1. A body
   * that a moving one runs into starts to move as well.
   */
  readonly mobility?: Float64Array
}

/**
 * The forces of d3-force for tens of thousands of bodies. Flat arrays in
 * spatial order replace its objects, which makes a tick many times faster. It
 * moves the given bodies, and it yields often so that the caller can pause it.
 */
export function* applyFlatForces(
  bodies: FlatBodies,
  links: FlatLinks,
  options: FlatForceOptions
): Generator<void, void> {
  const { x, y, radius } = bodies
  const { source, target, weight, length } = links
  const count = x.length
  const { ticks, charge, centerStrength, mobility } = options
  const vx = new Float64Array(count)
  const vy = new Float64Array(count)
  const degree = new Float64Array(count)
  for (let link = 0; link < source.length; link++) {
    degree[source[link]!]! += weight[link]!
    degree[target[link]!]! += weight[link]!
  }
  const tree = createTree(count)
  const cooling = Math.pow(
    options.finalAlpha / options.startAlpha,
    1 / Math.max(1, ticks)
  )
  let alpha = options.startAlpha

  for (let tick = 0; tick < ticks; tick++) {
    alpha *= cooling
    for (let start = 0; start < source.length; start += LINK_CHUNK) {
      const end = Math.min(source.length, start + LINK_CHUNK)
      for (let link = start; link < end; link++) {
        const a = source[link]!
        const b = target[link]!
        const dx = x[b]! + vx[b]! - x[a]! - vx[a]!
        const dy = y[b]! + vy[b]! - y[a]! - vy[a]!
        const distance = Math.sqrt(dx * dx + dy * dy)
        if (distance === 0) continue
        const strength = weight[link]! / Math.min(degree[a]!, degree[b]!)
        const pull = (alpha * strength * (distance - length[link]!)) / distance
        // The end with fewer links moves farther.
        const share = degree[a]! / (degree[a]! + degree[b]!)
        vx[b]! -= dx * pull * share
        vy[b]! -= dy * pull * share
        vx[a]! += dx * pull * (1 - share)
        vy[a]! += dy * pull * (1 - share)
      }
      yield
    }

    if (charge !== 0) {
      sortIntoTree(tree, x, y, bodies.mass, radius)
      yield
      for (let start = 0; start < count; start += CHUNK) {
        repel(
          tree,
          start,
          Math.min(count, start + CHUNK),
          charge * alpha,
          vx,
          vy,
          mobility
        )
        yield
      }
    }
    const pull = centerStrength * alpha
    for (let body = 0; body < count; body++) {
      vx[body]! -= x[body]! * pull
      vy[body]! -= y[body]! * pull
    }

    if (tick >= ticks - options.collisionTicks) {
      for (let body = 0; body < count; body++) {
        x[body]! += vx[body]!
        y[body]! += vy[body]!
      }
      sortIntoTree(tree, x, y, bodies.mass, radius)
      yield
      for (let body = 0; body < count; body++) {
        x[body]! -= vx[body]!
        y[body]! -= vy[body]!
      }
      for (let start = 0; start < count; start += CHUNK) {
        separate(tree, start, Math.min(count, start + CHUNK), vx, vy, mobility)
        yield
      }
    }

    if (mobility)
      for (let body = 0; body < count; body++) {
        vx[body]! *= mobility[body]!
        vy[body]! *= mobility[body]!
      }
    for (let body = 0; body < count; body++) {
      x[body]! += vx[body]! *= VELOCITY_KEPT
      y[body]! += vy[body]! *= VELOCITY_KEPT
    }
  }
}

const CLUSTER_CHARGE = 10
/** Keeps parts without links between them from drifting away. */
const CLUSTER_GRAVITY = 0.05

export interface ClusterForceOptions {
  readonly iterations: number
  readonly gravity: number
  /** Edges pull with the logarithm of their length instead of the length. */
  readonly linLog: boolean
}

/**
 * The forces of ForceAtlas2 (Jacomy, Venturini, Heymann and Bastian, 2014): two
 * nodes push each other by the product of their masses, and edges pull. Every
 * node moves by its force divided by its mass. The steps get smaller over time.
 */
export function* applyClusterForces(
  { x, y, mass, radius }: FlatBodies,
  { source, target, weight }: Omit<FlatLinks, 'length'>,
  { iterations, gravity, linLog }: ClusterForceOptions
): Generator<void, void> {
  const count = x.length
  const vx = new Float64Array(count)
  const vy = new Float64Array(count)
  const tree = createTree(count)
  // Without the logarithm, long edges pull so hard that nodes would overshoot.
  const pace = linLog ? 1 : 0.1
  for (let round = 0; round < iterations; round++) {
    const heat = pace * Math.pow(1 - round / iterations, 1.5)
    sortIntoTree(tree, x, y, mass, radius)
    yield
    for (let start = 0; start < count; start += CHUNK) {
      repel(
        tree,
        start,
        Math.min(count, start + CHUNK),
        -CLUSTER_CHARGE,
        vx,
        vy
      )
      yield
    }
    for (let link = 0; link < source.length; link++) {
      const a = source[link]!
      const b = target[link]!
      const dx = x[b]! - x[a]!
      const dy = y[b]! - y[a]!
      const distance = Math.sqrt(dx * dx + dy * dy)
      if (distance === 0) continue
      const pull =
        weight[link]! * (linLog ? Math.log1p(distance) / distance : 1)
      vx[a]! += (dx * pull) / mass[a]!
      vy[a]! += (dy * pull) / mass[a]!
      vx[b]! -= (dx * pull) / mass[b]!
      vy[b]! -= (dy * pull) / mass[b]!
    }
    for (let body = 0; body < count; body++) {
      vx[body]! -= x[body]! * gravity * CLUSTER_GRAVITY
      vy[body]! -= y[body]! * gravity * CLUSTER_GRAVITY
    }
    for (let body = 0; body < count; body++) {
      x[body]! += vx[body]! * heat
      y[body]! += vy[body]! * heat
      vx[body]! *= VELOCITY_KEPT
      vy[body]! *= VELOCITY_KEPT
    }
    yield
  }
}

interface Tree {
  /** Bodies in spatial order, so that neighbors are close in memory too. */
  readonly order: Uint32Array
  readonly spare: Uint32Array
  readonly codes: Uint32Array
  readonly sortedCodes: Uint32Array
  readonly x: Float64Array
  readonly y: Float64Array
  readonly mass: Float64Array
  readonly radius: Float64Array
  /** Cells in depth-first order. `next` skips everything inside a cell. */
  readonly cells: Float64Array
  readonly boxes: Float64Array
  readonly next: Uint32Array
  /** The bodies of a leaf. Both are 0 for a cell with cells inside. */
  readonly from: Uint32Array
  readonly to: Uint32Array
  size: number
}

function createTree(count: number): Tree {
  const cells = 2 * count
  return {
    order: new Uint32Array(count),
    spare: new Uint32Array(count),
    codes: new Uint32Array(count),
    sortedCodes: new Uint32Array(count),
    x: new Float64Array(count),
    y: new Float64Array(count),
    mass: new Float64Array(count),
    radius: new Float64Array(count),
    cells: new Float64Array(cells * CELL_FIELDS),
    boxes: new Float64Array(cells * BOX_FIELDS),
    next: new Uint32Array(cells),
    from: new Uint32Array(cells),
    to: new Uint32Array(cells),
    size: 0
  }
}

/** Puts a zero bit in front of every bit of a 16-bit number. */
function spreadBits(value: number): number {
  value = (value | (value << 8)) & 0x00ff00ff
  value = (value | (value << 4)) & 0x0f0f0f0f
  value = (value | (value << 2)) & 0x33333333
  return (value | (value << 1)) & 0x55555555
}

function sortIntoTree(
  tree: Tree,
  x: Float64Array,
  y: Float64Array,
  mass: Float64Array,
  radius: Float64Array
): void {
  const count = x.length
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let body = 0; body < count; body++) {
    if (x[body]! < minX) minX = x[body]!
    if (x[body]! > maxX) maxX = x[body]!
    if (y[body]! < minY) minY = y[body]!
    if (y[body]! > maxY) maxY = y[body]!
  }
  const scale = 65535 / Math.max(maxX - minX, maxY - minY, 1e-9)
  const { codes, sortedCodes } = tree
  let { order, spare } = tree
  for (let body = 0; body < count; body++) {
    codes[body] =
      spreadBits((x[body]! - minX) * scale) |
      (spreadBits((y[body]! - minY) * scale) << 1)
    order[body] = body
  }
  // Four passes of a radix sort end in the array they started from.
  for (let shift = 0; shift < 32; shift += 8) {
    const starts = new Uint32Array(257)
    for (let body = 0; body < count; body++)
      starts[((codes[body]! >>> shift) & 255) + 1]!++
    for (let digit = 0; digit < 256; digit++)
      starts[digit + 1]! += starts[digit]!
    for (let at = 0; at < count; at++) {
      const body = order[at]!
      spare[starts[(codes[body]! >>> shift) & 255]!++] = body
    }
    ;[order, spare] = [spare, order]
  }
  for (let at = 0; at < count; at++) {
    const body = order[at]!
    sortedCodes[at] = codes[body]!
    tree.x[at] = x[body]!
    tree.y[at] = y[body]!
    tree.mass[at] = mass[body]!
    tree.radius[at] = radius[body]!
  }
  tree.size = 0
  if (count > 0) buildCell(tree, 0, count, 30)
}

function buildCell(tree: Tree, from: number, to: number, shift: number): void {
  const { sortedCodes, cells, boxes } = tree
  const cell = tree.size++
  let mass = 0
  let sumX = 0
  let sumY = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let radius = 0
  const first = sortedCodes[from]!
  const last = sortedCodes[to - 1]!
  // Skip levels at which all bodies fall into the same quarter.
  while (shift >= 0 && first >>> shift === last >>> shift) shift -= 2
  if (to - from <= LEAF_SIZE || shift < 0) {
    tree.from[cell] = from
    tree.to[cell] = to
    for (let at = from; at < to; at++) {
      const bodyX = tree.x[at]!
      const bodyY = tree.y[at]!
      const bodyMass = tree.mass[at]!
      mass += bodyMass
      sumX += bodyX * bodyMass
      sumY += bodyY * bodyMass
      if (bodyX < minX) minX = bodyX
      if (bodyX > maxX) maxX = bodyX
      if (bodyY < minY) minY = bodyY
      if (bodyY > maxY) maxY = bodyY
      if (tree.radius[at]! > radius) radius = tree.radius[at]!
    }
  } else {
    tree.from[cell] = tree.to[cell] = 0
    for (let start = from; start < to;) {
      const quarter = sortedCodes[start]! >>> shift
      let low = start + 1
      let high = to
      while (low < high) {
        const middle = (low + high) >>> 1
        if (sortedCodes[middle]! >>> shift === quarter) low = middle + 1
        else high = middle
      }
      const child = tree.size
      buildCell(tree, start, low, shift - 2)
      const at = child * CELL_FIELDS
      const box = child * BOX_FIELDS
      const childMass = cells[at + 2]!
      mass += childMass
      sumX += cells[at]! * childMass
      sumY += cells[at + 1]! * childMass
      minX = Math.min(minX, boxes[box]!)
      minY = Math.min(minY, boxes[box + 1]!)
      maxX = Math.max(maxX, boxes[box + 2]!)
      maxY = Math.max(maxY, boxes[box + 3]!)
      radius = Math.max(radius, boxes[box + 4]!)
      start = low
    }
  }
  const width = Math.max(maxX - minX, maxY - minY)
  const at = cell * CELL_FIELDS
  cells[at] = sumX / mass
  cells[at + 1] = sumY / mass
  cells[at + 2] = mass
  const isPile = tree.to[cell]! - tree.from[cell]! > PILE_SIZE
  cells[at + 3] = isPile ? 0 : (width * width) / (THETA * THETA)
  const box = cell * BOX_FIELDS
  boxes[box] = minX
  boxes[box + 1] = minY
  boxes[box + 2] = maxX
  boxes[box + 3] = maxY
  boxes[box + 4] = radius
  tree.next[cell] = tree.size
}

/** Pushes the bodies `start` to `end`, in tree order, away from all others. */
function repel(
  tree: Tree,
  start: number,
  end: number,
  charge: number,
  vx: Float64Array,
  vy: Float64Array,
  mobility?: Float64Array
): void {
  const { order, x, y, mass, cells, next, from, to, size } = tree
  for (let at = start; at < end; at++) {
    if (mobility && mobility[order[at]!] === 0) continue
    const bodyX = x[at]!
    const bodyY = y[at]!
    let pushX = 0
    let pushY = 0
    for (let cell = 0; cell < size;) {
      const field = cell * CELL_FIELDS
      const dx = cells[field]! - bodyX
      const dy = cells[field + 1]! - bodyY
      const squared = dx * dx + dy * dy
      if (cells[field + 3]! < squared) {
        const share =
          cells[field + 2]! / (squared < 1 ? Math.sqrt(squared) : squared)
        pushX += dx * share
        pushY += dy * share
        cell = next[cell]!
        continue
      }
      for (let other = from[cell]!; other < to[cell]!; other++) {
        const ox = x[other]! - bodyX
        const oy = y[other]! - bodyY
        let near = ox * ox + oy * oy
        if (near === 0) continue
        if (near < 1) near = Math.sqrt(near)
        const share = mass[other]! / near
        pushX += ox * share
        pushY += oy * share
      }
      cell++
    }
    const body = order[at]!
    vx[body]! += pushX * charge
    vy[body]! += pushY * charge
  }
}

/** Moves the bodies `start` to `end`, in tree order, out of touching ones. */
function separate(
  tree: Tree,
  start: number,
  end: number,
  vx: Float64Array,
  vy: Float64Array,
  mobility?: Float64Array
): void {
  const { order, x, y, radius, boxes, next, from, to, size } = tree
  for (let at = start; at < end; at++) {
    const body = order[at]!
    if (mobility && mobility[body] === 0) continue
    const bodyX = x[at]!
    const bodyY = y[at]!
    const own = radius[at]!
    for (let cell = 0; cell < size;) {
      const box = cell * BOX_FIELDS
      const reach = own + boxes[box + 4]!
      if (
        bodyX + reach < boxes[box]! ||
        bodyY + reach < boxes[box + 1]! ||
        bodyX - reach > boxes[box + 2]! ||
        bodyY - reach > boxes[box + 3]!
      ) {
        cell = next[cell]!
        continue
      }
      // Every pair meets once, from its earlier body. A body that rests does
      // not look around, so the moving one has to find it.
      const first = mobility ? from[cell]! : Math.max(from[cell]!, at + 1)
      const last = Math.min(to[cell]!, first + PILE_SIZE)
      for (let other = first; other < last; other++) {
        const dx = bodyX - x[other]!
        const dy = bodyY - y[other]!
        const room = own + radius[other]!
        const squared = dx * dx + dy * dy
        if (squared >= room * room || squared === 0) continue
        const distance = Math.sqrt(squared)
        const neighbor = order[other]!
        if (mobility) {
          if (other <= at && mobility[neighbor]! > 0) continue
          if (squared < TIGHT * room * room) {
            mobility[body] = Math.max(mobility[body]!, WOKEN)
            mobility[neighbor] = Math.max(mobility[neighbor]!, WOKEN)
          }
        }
        const push = ((room - distance) / distance) * COLLISION_STRENGTH
        const share =
          (radius[other]! * radius[other]!) /
          (own * own + radius[other]! * radius[other]!)
        vx[body]! += dx * push * share
        vy[body]! += dy * push * share
        vx[neighbor]! -= dx * push * (1 - share)
        vy[neighbor]! -= dy * push * (1 - share)
      }
      cell++
    }
  }
}
