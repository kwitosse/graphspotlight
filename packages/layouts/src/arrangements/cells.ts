import { createRandom } from '../distance-positions.js'

/** A box that covers whole cells. */
export interface CellBox {
  readonly wide: number
  readonly high: number
}

export interface CellLink {
  readonly source: number
  readonly target: number
  /** How many edges this link stands for. */
  readonly count: number
}

/** The upper left cell of each box. */
export interface CellPlaces {
  readonly column: Int32Array
  readonly row: Int32Array
}

/** What the search accepts to avoid something, in cells of extra edge length. */
const BEND_COST = 1
const CROSSING_COST = 8
/**
 * Lines that touch or lie on each other come apart later, and about half of
 * them cross then. This is how much of a crossing they count.
 */
const TOUCHING = 0.5
const BLOCKED_COST = 2
/** How far around the best place of a box the search looks, in cells. */
const REACH = 2
const ROUNDS = 12
/** At the start, a box may land this far from its neighbors, in cells. */
const FIRST_HEAT = 3
/** Free cells around all boxes, for boxes that move outwards. */
const BORDER = 6
/** Rounds between two times at which empty rows and columns are left out. */
const SQUEEZE_EVERY = 4
/** Above this many links, comparing all of them with each other takes too long. */
const MAX_COMPARED_LINKS = 600

/**
 * Finds cells for boxes so that linked ones are close and in one row or column,
 * with few crossings and nothing in between. The boxes start near the given
 * middles, in cells. The same input always gives the same result.
 */
export function* placeInCells(
  boxes: readonly CellBox[],
  links: readonly CellLink[],
  start: { readonly x: Float64Array; readonly y: Float64Array }
): Generator<void, CellPlaces> {
  const count = boxes.length
  const column = new Int32Array(count)
  const row = new Int32Array(count)
  const wide = Int32Array.from(boxes, (box) => box.wide)
  const high = Int32Array.from(boxes, (box) => box.high)
  const linksOf: number[][] = boxes.map(() => [])
  links.forEach(({ source, target }, link) => {
    linksOf[source]!.push(link)
    linksOf[target]!.push(link)
  })
  const sources = Int32Array.from(links, ({ source }) => source)
  const targets = Int32Array.from(links, ({ target }) => target)
  const counts = Float64Array.from(links, (link) => link.count)
  const comparesLinks = links.length <= MAX_COMPARED_LINKS
  // The cells that boxes may use, with free ones around all boxes.
  let cells = new Int32Array(0)
  let columns = 0
  let rows = 0
  const isInside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < columns && y < rows
  /** The box in a cell, or -1. */
  const at = (x: number, y: number) =>
    isInside(x, y) ? cells[y * columns + x]! : -1
  const fill = (box: number, value: number) => {
    const from = row[box]! * columns + column[box]!
    for (let y = 0; y < high[box]!; y++)
      cells.fill(value, from + y * columns, from + y * columns + wide[box]!)
  }
  const middleX = new Float64Array(count)
  const middleY = new Float64Array(count)
  const put = (box: number, x: number, y: number) => {
    column[box] = x
    row[box] = y
    middleX[box] = x + wide[box]! / 2
    middleY[box] = y + high[box]! / 2
    fill(box, box)
  }
  const take = (box: number) => fill(box, -1)
  const isFree = (box: number, x: number, y: number) => {
    if (!isInside(x, y) || !isInside(x + wide[box]! - 1, y + high[box]! - 1))
      return false
    for (let dy = 0; dy < high[box]!; dy++)
      for (let dx = 0; dx < wide[box]!; dx++)
        if (cells[(y + dy) * columns + x + dx]! >= 0) return false
    return true
  }
  /** Moves all boxes next to the corner, with a free border around them. */
  const squeeze = () => {
    columns = leaveOutEmpty(column, wide) + 2 * BORDER
    rows = leaveOutEmpty(row, high) + 2 * BORDER
    cells = new Int32Array(columns * rows).fill(-1)
    for (let box = 0; box < count; box++)
      put(box, column[box]! + BORDER, row[box]! + BORDER)
  }

  // Enough cells for all boxes, wherever they start.
  const room = Math.ceil(
    Math.sqrt(boxes.reduce((sum, box) => sum + box.wide * box.high, 0))
  )
  const margin = BORDER + room + Math.max(...wide, ...high)
  const left = Math.floor(Math.min(...start.x)) - margin
  const top = Math.floor(Math.min(...start.y)) - margin
  columns = Math.ceil(Math.max(...start.x)) - left + margin
  rows = Math.ceil(Math.max(...start.y)) - top + margin
  cells = new Int32Array(columns * rows).fill(-1)

  // Large boxes first, because they need the most free cells.
  const order = boxes.map((_, box) => box)
  const bySize = [...order].sort(
    (a, b) => wide[b]! * high[b]! - wide[a]! * high[a]! || a - b
  )
  for (const [index, box] of bySize.entries()) {
    if (index % 64 === 63) yield
    const x = Math.round(start.x[box]! - left - wide[box]! / 2)
    const y = Math.round(start.y[box]! - top - high[box]! / 2)
    for (let ring = 0; ; ring++) {
      let best = Infinity
      let place: readonly [number, number] | undefined
      for (let dy = -ring; dy <= ring; dy++)
        for (
          let dx = -ring;
          dx <= ring;
          dx += Math.abs(dy) === ring ? 1 : 2 * ring
        ) {
          const distance = Math.hypot(
            x + dx + wide[box]! / 2 - start.x[box]! + left,
            y + dy + high[box]! / 2 - start.y[box]! + top
          )
          if (distance < best && isFree(box, x + dx, y + dy)) {
            best = distance
            place = [x + dx, y + dy]
          }
        }
      if (place) {
        put(box, ...place)
        break
      }
    }
  }
  squeeze()
  yield

  /** Calls `use` with each cell between two boxes that their link needs. */
  const follow = (a: number, b: number, use: (cell: number) => void) => {
    let fromX = middleX[a]!
    let fromY = middleY[a]!
    let toX = middleX[b]!
    let toY = middleY[b]!
    // A straight line runs in the middle of the side that both boxes share.
    const low = Math.max(column[a]!, column[b]!)
    const lowerX = Math.min(column[a]! + wide[a]!, column[b]! + wide[b]!)
    const upper = Math.max(row[a]!, row[b]!)
    const lower = Math.min(row[a]! + high[a]!, row[b]! + high[b]!)
    if (low < lowerX) fromX = toX = (low + lowerX) / 2
    else if (upper < lower) fromY = toY = (upper + lower) / 2
    const steps =
      2 * Math.ceil(Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY)))
    let last = -1
    for (let step = 1; step < steps; step++) {
      const x = Math.floor(fromX + ((toX - fromX) * step) / steps)
      const y = Math.floor(fromY + ((toY - fromY) * step) / steps)
      const cell = y * columns + x
      if (cell === last || !isInside(x, y)) continue
      last = cell
      const box = cells[cell]!
      if (box !== a && box !== b) use(cell)
    }
  }
  /** How many links need each cell. */
  let traffic = new Float64Array(0)
  const addTraffic = (box: number, sign: number, except = -1) => {
    for (const link of linksOf[box]!) {
      if (sources[link] === except || targets[link] === except) continue
      const change = sign * counts[link]!
      follow(sources[link]!, targets[link]!, (cell) => {
        traffic[cell]! += change
      })
    }
  }
  const countTraffic = () => {
    traffic = new Float64Array(cells.length)
    links.forEach(({ count }, link) =>
      follow(sources[link]!, targets[link]!, (cell) => {
        traffic[cell]! += count
      })
    )
  }
  const trafficAt = (box: number) => {
    let sum = 0
    for (let y = row[box]!; y < row[box]! + high[box]!; y++)
      for (let x = column[box]!; x < column[box]! + wide[box]!; x++)
        sum += traffic[y * columns + x]!
    return BLOCKED_COST * sum
  }
  countTraffic()
  /** Length, bends and boxes in the way of one link. */
  const wayCost = (a: number, b: number) => {
    const dx = Math.max(
      0,
      Math.abs(middleX[a]! - middleX[b]!) - (wide[a]! + wide[b]!) / 2 + 1
    )
    const dy = Math.max(
      0,
      Math.abs(middleY[a]! - middleY[b]!) - (high[a]! + high[b]!) / 2 + 1
    )
    let cost = dx + dy + (dx < 1 || dy < 1 ? 0 : BEND_COST)
    follow(a, b, (cell) => {
      if (cells[cell]! >= 0) cost += BLOCKED_COST
    })
    return cost
  }
  /** How many edges the straight line between two boxes crosses. */
  const crossings = (link: number) => {
    const { source: a, target: b } = links[link]!
    const ax = middleX[a]!
    const ay = middleY[a]!
    const bx = middleX[b]! - ax
    const by = middleY[b]! - ay
    let sum = 0
    for (let other = 0; other < sources.length; other++) {
      const c = sources[other]!
      const d = targets[other]!
      if (a === c || a === d || b === c || b === d) continue
      const cx = middleX[c]! - ax
      const cy = middleY[c]! - ay
      const dx = middleX[d]! - ax
      const dy = middleY[d]! - ay
      const sideC = bx * cy - by * cx
      const sideD = bx * dy - by * dx
      if (sideC * sideD > 0) continue
      if (sideC === 0 && sideD === 0) {
        // Both links lie on one line. They only touch where they share a part.
        const from = cx * bx + cy * by
        const to = dx * bx + dy * by
        if (Math.max(from, to) > 0 && Math.min(from, to) < bx * bx + by * by)
          sum += TOUCHING * counts[other]!
        continue
      }
      const ex = dx - cx
      const ey = dy - cy
      const sideA = ey * cx - ex * cy
      const sides = sideA * (sideA + ex * by - ey * bx)
      if (sides > 0) continue
      const touches = sides === 0 || sideC === 0 || sideD === 0
      sum += (touches ? TOUCHING : 1) * counts[other]!
    }
    return sum
  }
  /** What the places of a box and its links cost, without crossings. */
  const plainCost = (box: number) => {
    let cost = trafficAt(box)
    for (const link of linksOf[box]!)
      cost += counts[link]! * wayCost(sources[link]!, targets[link]!)
    return cost
  }
  /** Adds the crossings, and stops when the cost is above `limit`. */
  const withCrossings = (box: number, plain: number, limit = Infinity) => {
    let cost = plain
    if (comparesLinks)
      for (const link of linksOf[box]!) {
        if (cost >= limit) break
        cost += CROSSING_COST * counts[link]! * crossings(link)
      }
    return cost
  }
  const costOf = (box: number) => withCrossings(box, plainCost(box))

  const random = createRandom()
  for (let round = 0; round < ROUNDS; round++) {
    const heat = FIRST_HEAT * Math.max(0, 1 - (round / ROUNDS) * 1.25)
    for (let index = count - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      const box = order[index]!
      order[index] = order[other]!
      order[other] = box
    }
    let moves = 0
    for (const box of order) {
      const own = linksOf[box]!
      if (own.length === 0) continue
      const xs: number[] = []
      const ys: number[] = []
      for (const link of own) {
        const { source, target } = links[link]!
        const other = source === box ? target : source
        xs.push(middleX[other]!)
        ys.push(middleY[other]!)
      }
      const aimX = Math.round(
        median(xs) - wide[box]! / 2 + (random() * 2 - 1) * heat
      )
      const aimY = Math.round(
        median(ys) - high[box]! / 2 + (random() * 2 - 1) * heat
      )
      const fromX = column[box]!
      const fromY = row[box]!
      addTraffic(box, -1)
      const before = costOf(box)
      const plans: Plan[] = []
      const consider = (x: number, y: number) => {
        if (x === fromX && y === fromY) return
        const swap = at(x, y)
        if (swap >= 0 && swap !== box) {
          if (
            column[swap] !== x ||
            row[swap] !== y ||
            wide[swap] !== wide[box] ||
            high[swap] !== high[box]
          )
            return
          put(box, x, y)
          put(swap, fromX, fromY)
          plans.push({
            x,
            y,
            swap,
            cost: plainCost(box),
            other: plainCost(swap)
          })
          put(box, fromX, fromY)
          put(swap, x, y)
          return
        }
        take(box)
        if (isFree(box, x, y)) {
          put(box, x, y)
          plans.push({ x, y, swap: -1, cost: plainCost(box), other: 0 })
          take(box)
        }
        put(box, fromX, fromY)
      }
      for (let dy = -REACH; dy <= REACH; dy++)
        for (let dx = -REACH; dx <= REACH; dx++) consider(aimX + dx, aimY + dy)
      for (const [dx, dy] of STEPS) consider(fromX + dx, fromY + dy)
      let best = -1e-9
      let move: Plan | undefined
      // The most promising places first, so that the others can stop early.
      plans.sort((a, b) => a.cost - b.cost)
      for (const plan of plans) {
        const { x, y, swap } = plan
        const old = before + (swap < 0 ? 0 : costOf(swap))
        const limit = old + best
        if (plan.cost + plan.other >= limit) continue
        take(box)
        put(box, x, y)
        if (swap >= 0) put(swap, fromX, fromY)
        let cost = withCrossings(box, plan.cost + plan.other, limit)
        if (swap >= 0) cost = withCrossings(swap, cost, limit)
        if (swap >= 0) put(swap, x, y)
        else take(box)
        put(box, fromX, fromY)
        if (cost >= limit) continue
        best = cost - old
        move = plan
      }
      if (move) {
        moves++
        const { x, y, swap } = move
        if (swap >= 0) addTraffic(swap, -1, box)
        take(box)
        put(box, x, y)
        if (swap >= 0) {
          put(swap, fromX, fromY)
          addTraffic(swap, 1, box)
        }
      }
      addTraffic(box, 1)
      yield
    }
    if (heat === 0 && moves === 0) break
    if (round % SQUEEZE_EVERY === SQUEEZE_EVERY - 1) {
      squeeze()
      countTraffic()
    }
  }
  leaveOutEmpty(column, wide)
  leaveOutEmpty(row, high)
  return { column, row }
}

/** A place that a box could move to. */
interface Plan {
  readonly x: number
  readonly y: number
  /** The box that is there now and would change places, or -1. */
  readonly swap: number
  readonly cost: number
  readonly other: number
}

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const

/** Leaves out lines without a box and returns how many are left. */
function leaveOutEmpty(places: Int32Array, sizes: Int32Array): number {
  const used = new Set<number>()
  places.forEach((place, box) => {
    for (let at = 0; at < sizes[box]!; at++) used.add(place + at)
  })
  const next = new Map(
    [...used].sort((a, b) => a - b).map((place, index) => [place, index])
  )
  places.forEach((place, box) => (places[box] = next.get(place)!))
  return next.size
}

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  const half = values.length >> 1
  return values.length % 2
    ? values[half]!
    : (values[half - 1]! + values[half]!) / 2
}
