import type { graphlib } from '@dagrejs/dagre'

import { placeAcross, STRAIGHTNESS, WORTH_IT } from './hierarchical-across.js'
import type { LayerNode, LayerWay } from './hierarchical-layer-nodes.js'
import { rankInTurns } from './hierarchical-ranks.js'
import { tighten, type TightenGap } from './hierarchical-tighten.js'
import { isDue, type Work } from './slices.js'

/** A place by its position along the layers and across them. */
export interface PinnedPlace {
  readonly along: number
  readonly across: number
}

interface PlanEdge {
  readonly sourceKey: string
  readonly targetKey: string
}

export interface PinPlanInput<E extends PlanEdge> {
  readonly keys: readonly string[]
  readonly edges: readonly E[]
  readonly weightOf: (edge: E) => number
  /** The middle of the box of each pinned node. */
  readonly pins: ReadonlyMap<string, PinnedPlace>
  /** Room that a node takes along the layers. */
  readonly lengthOf: (key: string) => number
  /** Room for edge labels between two layers. */
  readonly labelLength: number
  /** Between two layers with a name there. */
  readonly leastGap: number
  readonly layerGap: number
  /** Counts with the largest node everywhere, which always leaves enough room. */
  readonly isCareful: boolean
  /** Nodes with the same result share a layer. */
  readonly layerOf: (key: string) => string
  readonly first?: string | undefined
  readonly last?: string | undefined
  /** Edges that lead back already without the pins. The others have no cycle. */
  readonly back: ReadonlySet<E>
}

export interface PinPlan<E> {
  /** Even numbers from zero. Odd layers have room for edge labels. */
  readonly rankOf: ReadonlyMap<string, number>
  readonly back: ReadonlySet<E>
  readonly level: ReadonlySet<E>
  /** Where the layers with pinned nodes are, by their number. */
  readonly layers: ReadonlyMap<number, number>
}

/** Layers count twice, because an edge label takes one between two others. */
const STEP = 2
/** Edges that pass more layers than this per edge get fewer empty layers. */
const MAX_PASSED = 20

interface Link<E> {
  from: number
  to: number
  length: number
  readonly weight: number
  readonly edge?: E
  isBack: boolean
}

/**
 * Gives every node a layer that fits the places of the pinned nodes. Pinned
 * nodes that are about as far along share one. As many layers as fit go between
 * two of them. An edge that this leaves no room for runs backward or inside its
 * layer.
 */
export function* planPins<E extends PlanEdge>(
  input: PinPlanInput<E>
): Work<PinPlan<E>> {
  const { keys, edges, pins, layerOf } = input
  const { tightest, usual } = measureLayers(input)
  const rows = joinRows(pins, tightest)

  // Rows of pinned nodes come first, then all other layers.
  const unitOfLayer = new Map<string, number>()
  rows.forEach(({ keys }, row) => {
    for (const key of keys)
      if (!unitOfLayer.has(layerOf(key))) unitOfLayer.set(layerOf(key), row)
  })
  const rowOf = new Map(
    rows.flatMap(({ keys }, row) => keys.map((key) => [key, row] as const))
  )
  let count = rows.length
  const unitOf = new Map<string, number>()
  for (const key of keys) {
    const layer = layerOf(key)
    let unit = rowOf.get(key) ?? unitOfLayer.get(layer)
    if (unit === undefined) unitOfLayer.set(layer, (unit = count++))
    unitOf.set(key, unit)
  }

  const links: Link<E>[] = []
  for (const edge of edges) {
    let from = unitOf.get(edge.sourceKey)!
    let to = unitOf.get(edge.targetKey)!
    if (from === to) continue
    let isBack = input.back.has(edge)
    if (isBack) [from, to] = [to, from]
    // The places of two pinned nodes decide.
    if (from < rows.length && to < rows.length && from > to) {
      ;[from, to] = [to, from]
      isBack = !isBack
    }
    const weight = input.weightOf(edge)
    links.push({ from, to, length: STEP, weight, edge, isBack })
  }
  const bind = (from: number, to: number) => {
    if (from !== to && (from >= rows.length || to >= rows.length))
      links.push({ from, to, length: 0, weight: 0, isBack: false })
  }
  const first = unitOf.get(input.first ?? '')
  const last = unitOf.get(input.last ?? '')
  for (let unit = 0; unit < count; unit += 1) {
    if (first !== undefined && unit !== last) bind(first, unit)
    if (last !== undefined && unit !== first) bind(unit, last)
  }
  if (isDue()) yield

  const order = sortUnits(count, rows.length, links)
  if (isDue()) yield
  const leaving = listLinks(count, links, ({ from }) => from)
  const entering = listLinks(count, links, ({ to }) => to)

  const settle = function* (spread: boolean): Work<Float64Array> {
    const rowRanks = placeRows(spread)
    const ranks = fitBetween(rowRanks)
    for (const link of links) {
      const room = ranks[link.to] - ranks[link.from]
      if (room >= link.length) continue
      // Without an edge, it is only a wish.
      if (link.edge === undefined) link.length = -Infinity
      else if (room === 0) link.length = 0
      else {
        ;[link.from, link.to] = [link.to, link.from]
        link.isBack = !link.isBack
      }
    }
    return yield* shorten(ranks, rowRanks)
  }
  const original = links.map((link) => ({ ...link }))
  let ranks = yield* settle(true)
  const passed = links.reduce(
    (total, { from, to }) => total + Math.abs(ranks[to] - ranks[from]),
    0
  )
  if (passed > MAX_PASSED * STEP * (links.length + 1)) {
    original.forEach((link, index) => Object.assign(links[index], link))
    ranks = yield* settle(false)
  }

  const least = ranks.reduce((least, rank) => Math.min(least, rank), Infinity)
  const rankOf = new Map(
    keys.map((key) => [key, ranks[unitOf.get(key)!] - least])
  )
  const back = new Set<E>()
  const level = new Set<E>()
  for (const edge of edges) {
    if (edge.sourceKey === edge.targetKey) continue
    const room = rankOf.get(edge.targetKey)! - rankOf.get(edge.sourceKey)!
    if (room === 0) level.add(edge)
    else if (room < 0) back.add(edge)
  }
  return {
    rankOf,
    back,
    level,
    layers: new Map(rows.map(({ along }, row) => [ranks[row] - least, along]))
  }

  /** How many layers apart the rows of pinned nodes are. */
  function placeRows(spread: boolean): Float64Array {
    const places = new Float64Array(rows.length)
    /** The least that a unit needs, as a distance from one of the rows. */
    const needs = new Map<number, { row: number; length: number }>()
    const most = rows.map(({ along }, row) =>
      row === 0
        ? 0
        : STEP *
          Math.max(1, Math.floor((along - rows[row - 1].along) / tightest))
    )
    for (const unit of order) {
      let need = needs.get(unit)
      if (unit < rows.length) {
        if (unit > 0) {
          const usually = spread
            ? STEP *
              Math.round((rows[unit].along - rows[unit - 1].along) / usual)
            : 0
          const least =
            places[unit - 1] +
            Math.min(
              most[unit],
              Math.max(STEP, Math.min(usually, STEP * count))
            )
          const wanted = Math.max(
            least,
            need ? places[need.row] + need.length : 0
          )
          let missing = wanted - places[unit - 1] - most[unit]
          // The rows before can move apart as well.
          for (let row = unit - 1; need && row > need.row; row -= 1) {
            const room = most[row] - (places[row] - places[row - 1])
            const by = Math.min(room, missing)
            if (by <= 0) continue
            for (let other = row; other < unit; other += 1) places[other] += by
            missing -= by
          }
          places[unit] = Math.min(wanted, places[unit - 1] + most[unit])
        }
        need = { row: unit, length: 0 }
      }
      if (need === undefined) continue
      for (const link of leaving[unit]) {
        const { to, length } = links[link]
        const known = needs.get(to)
        const next = { row: need.row, length: need.length + length }
        if (
          !known ||
          places[known.row] + known.length < places[next.row] + next.length
        )
          needs.set(to, next)
      }
    }
    return places
  }

  /** Puts every unit as early as the ones before it and the rows allow. */
  function fitBetween(rowRanks: Float64Array): Float64Array {
    const latest = new Float64Array(count).fill(Infinity)
    for (let at = count - 1; at >= 0; at -= 1) {
      const unit = order[at]
      if (unit < rows.length) latest[unit] = rowRanks[unit]
      else
        for (const link of leaving[unit])
          latest[unit] = Math.min(
            latest[unit],
            latest[links[link].to] - links[link].length
          )
    }
    const ranks = new Float64Array(count)
    for (const unit of order) {
      if (unit < rows.length) {
        ranks[unit] = rowRanks[unit]
        continue
      }
      let earliest = -Infinity
      for (const link of entering[unit])
        earliest = Math.max(
          earliest,
          ranks[links[link].from] + links[link].length
        )
      if (earliest === -Infinity)
        earliest = latest[unit] === Infinity ? 0 : latest[unit]
      ranks[unit] = Math.min(earliest, latest[unit])
    }
    return ranks
  }

  /** Makes the edges as short as they get while the rows keep their layers. */
  function* shorten(
    ranks: Float64Array,
    rowRanks: Float64Array
  ): Work<Float64Array> {
    const isRow = (unit: number) => unit < rows.length
    const near = Array.from({ length: count + 1 }, (): number[] => [])
    const open = links.filter(({ length }) => length !== -Infinity)
    const steps = open.map(({ from, to, length, weight }) => {
      // All rows count as one unit that cannot change.
      const source = isRow(from) ? count : from
      const target = isRow(to) ? count : to
      near[source].push(target)
      near[target].push(source)
      return {
        v: String(source),
        w: String(target),
        weight,
        minlen:
          length +
          (isRow(from) ? rowRanks[from] : 0) -
          (isRow(to) ? rowRanks[to] : 0)
      }
    })
    const seen = new Uint8Array(count + 1)
    const reach = (start: number) => {
      const waiting = [start]
      seen[start] = 1
      for (const unit of waiting)
        for (const other of near[unit])
          if (!seen[other]) {
            seen[other] = 1
            waiting.push(other)
          }
    }
    reach(count)
    for (let unit = rows.length; unit < count; unit += 1) {
      if (seen[unit]) continue
      // Nothing connects it with a pinned node.
      steps.push({
        v: String(count),
        w: String(unit),
        weight: 0,
        minlen: ranks[unit]
      })
      reach(unit)
    }
    const found = new Map<string, { rank: number }>([
      [String(count), { rank: 0 }]
    ])
    for (let unit = rows.length; unit < count; unit += 1)
      found.set(String(unit), { rank: 0 })
    yield* rankInTurns(
      {
        graph: () => ({}),
        nodes: () => [...found.keys()],
        node: (key: string) => found.get(key),
        edges: () => steps.filter(({ v, w }) => v !== w),
        edge: (step: object) => step
      } as unknown as graphlib.Graph,
      undefined,
      (key) => (key === String(count) ? 0 : ranks[Number(key)])
    )
    const zero = found.get(String(count))!.rank
    return Float64Array.from({ length: count }, (_, unit) =>
      isRow(unit) ? rowRanks[unit] : found.get(String(unit))!.rank - zero
    )
  }
}

/** The least and the usual distance between the middles of two layers. */
function measureLayers({
  keys,
  pins,
  lengthOf,
  labelLength,
  leastGap,
  layerGap,
  isCareful
}: Omit<PinPlanInput<never>, 'edges' | 'weightOf' | 'back' | 'layerOf'>): {
  readonly tightest: number
  readonly usual: number
} {
  let longest = 0
  let sum = 0
  let free = 0
  for (const key of keys) {
    if (pins.has(key)) continue
    const length = lengthOf(key)
    longest = Math.max(longest, length)
    sum += length
    free += 1
  }
  const mean = free > 0 ? sum / free : 0
  return {
    tightest: (isCareful ? longest : mean) + labelLength + leastGap,
    usual: mean + labelLength + layerGap
  }
}

/** Joins pinned nodes that are too close along the layers for two of them. */
function joinRows(
  pins: ReadonlyMap<string, PinnedPlace>,
  distance: number
): { readonly keys: string[]; readonly along: number }[] {
  const rows: { keys: string[]; along: number }[] = []
  for (const [key, { along }] of [...pins].sort(
    ([, a], [, b]) => a.along - b.along
  )) {
    let row = { keys: [key], along }
    for (
      let before = rows[rows.length - 1];
      before && row.along - before.along < distance;
      before = rows[rows.length - 1]
    ) {
      rows.pop()
      const size = before.keys.length + row.keys.length
      row = {
        keys: [...before.keys, ...row.keys],
        along:
          (before.along * before.keys.length + row.along * row.keys.length) /
          size
      }
    }
    rows.push(row)
  }
  return rows
}

function listLinks<E>(
  count: number,
  links: readonly Link<E>[],
  unitOf: (link: Link<E>) => number
): number[][] {
  const lists = Array.from({ length: count }, (): number[] => [])
  links.forEach((link, index) => lists[unitOf(link)].push(index))
  return lists
}

/**
 * Sorts the units so that every link leads forward, with the rows in their
 * order. Turns the links around for which that is not possible.
 */
function sortUnits<E>(
  count: number,
  rowCount: number,
  links: Link<E>[]
): number[] {
  const leaving = listLinks(count, links, ({ from }) => from)
  const state = new Uint8Array(count)
  const done: number[] = []
  const turned = new Set<number>()
  // The first row leads to all others, so nothing can come between them.
  for (let start = 0; start < count; start += 1) {
    if (state[start]) continue
    state[start] = 1
    const path = [{ unit: start, at: start < rowCount - 1 ? -1 : 0 }]
    const enter = (unit: number) => {
      state[unit] = 1
      path.push({ unit, at: unit < rowCount - 1 ? -1 : 0 })
    }
    while (path.length > 0) {
      const step = path[path.length - 1]
      if (step.at === -1) {
        step.at = 0
        if (!state[step.unit + 1]) enter(step.unit + 1)
        continue
      }
      const link = leaving[step.unit][step.at++]
      if (link === undefined) {
        state[step.unit] = 2
        done.push(step.unit)
        path.pop()
        continue
      }
      const { to } = links[link]
      if (state[to] === 1) turned.add(link)
      else if (!state[to]) enter(to)
    }
  }
  for (const index of turned) {
    const link = links[index]
    if (link.edge === undefined) {
      link.length = -Infinity
      continue
    }
    ;[link.from, link.to] = [link.to, link.from]
    link.isBack = !link.isBack
  }
  return done.reverse()
}

export interface PinPlaceOptions {
  readonly pins: ReadonlyMap<string, PinnedPlace>
  /**
   * Where the layers with pinned nodes are, by their number. Without it, the
   * layers are the usual ones, and the pinned nodes decide where they go.
   */
  readonly layers?: ReadonlyMap<number, number> | undefined
  readonly leastGap: number
  readonly isCareful: boolean
  /** Where each node would like to be across the layers. */
  readonly wished: (key: string) => number
  readonly layerGap: number
  readonly nodeGap: number
  readonly edgeGap: number
  /** Always look for the shortest edges, for a path that should be straight. */
  readonly pullsStraight: boolean
}

/** Smallest share of the usual gaps for a node between two pinned ones. */
const LEAST_GAP = 0.4
/** The usual picture stays as it is unless edges get this much shorter. */
const WORTH_NEW_PLACES = 0.5
/** An edge gives way to a node. */
const PLACE_WEIGHT = 0.2

/** A stretch of a layer without a pinned node. */
interface Room {
  readonly low: number
  readonly high: number
}

interface Row {
  /** From one side to the other, without pinned nodes. */
  readonly nodes: readonly LayerNode[]
  readonly rooms: readonly Room[]
  /** The room of each node. */
  readonly roomOf: readonly number[]
  /** The share of the usual gaps that each room has space for. */
  readonly shares: readonly number[]
}

export interface PinPlacement {
  /** Crossings in the order of the layers, before the pinned nodes count. */
  readonly before: number
  readonly after: number
}

/**
 * Places all other nodes in their layers around the pinned ones. Returns
 * undefined when the pinned nodes do not fit the usual layers.
 */
export function* placeAroundPins(
  layers: readonly (readonly LayerNode[])[],
  ways: readonly LayerWay[],
  options: PinPlaceOptions
): Work<PinPlacement | undefined> {
  const { pins, wished, nodeGap, edgeGap } = options
  const isPinned = ({ key }: LayerNode) => pins.has(key)
  const heights = layers.map((layer) =>
    layer.reduce(
      (most, node) => (isPinned(node) ? most : Math.max(most, node.height)),
      0
    )
  )
  const known = options.layers ?? findLayers(layers, options)
  if (!known || !(options.isCareful || haveRoom(known, heights, options)))
    return undefined
  const before = countCrossings(layers, ways, ({ order }) => order)
  const places = placeLayers(heights, known, options.layerGap)
  // Without pins, edges have good ways past the nodes, which bend with them.
  yield* placeAcross(
    layers,
    ways.flatMap(({ edge, places }) => {
      const all = [edge.source, ...places, edge.target]
      return places
        .concat(edge.target)
        .map((target, at) => ({ source: all[at], target }))
    }),
    { nodeGap, edgeGap }
  )
  const moved = new Map<LayerNode, number>()
  const pinned: LayerNode[] = []
  layers.forEach((layer, rank) => {
    for (const node of layer) {
      const pin = pins.get(node.key)
      node.y = pin?.along ?? places[rank]
      if (pin) pinned.push(node)
      if (node.isDummy) continue
      const x = pin?.across ?? wished(node.key)
      moved.set(node, x - node.x)
      node.x = x
    }
  })
  for (const { edge, places } of ways) {
    const start = moved.get(edge.source)!
    const step = (moved.get(edge.target)! - start) / (places.length + 1)
    places.forEach((place, at) => (place.x += start + step * (at + 1)))
  }
  if (isDue()) yield

  const reach = pinned.reduce(
    (most, { height }) => Math.max(most, height / 2),
    0
  )
  pinned.sort((a, b) => a.y - b.y)
  const rows: Row[] = []
  for (const [rank, layer] of layers.entries()) {
    if (isDue()) yield
    const nodes = layer.filter((node) => !isPinned(node))
    if (nodes.length === 0) continue
    // The usual order does not know where the pinned nodes are.
    if (options.layers) keepSides(layer, isPinned)
    // Also those of other layers that reach into this one.
    const half = heights[rank] / 2 + options.layerGap / 8
    const inside: LayerNode[] = []
    for (
      let at = firstAfter(pinned, places[rank] - half - reach);
      at < pinned.length && pinned[at].y <= places[rank] + half + reach;
      at += 1
    ) {
      const { y, height } = pinned[at]
      if (Math.abs(y - places[rank]) < half + height / 2)
        inside.push(pinned[at])
    }
    const rooms = findRooms(inside)
    const row = fillRooms(nodes, rooms, nodeGap, edgeGap)
    spreadRow(row, nodeGap, edgeGap)
    rows.push(row)
  }
  yield* pull(ways, rows, options)
  return { before, after: countCrossings(layers, ways, ({ x }) => x) }
}

/** Where the pinned nodes put the usual layers, if they fit there. */
function findLayers(
  layers: readonly (readonly LayerNode[])[],
  { pins, leastGap }: PinPlaceOptions
): ReadonlyMap<number, number> | undefined {
  const known = new Map<number, number>()
  for (const [rank, layer] of layers.entries()) {
    const own = layer.flatMap(({ key }) => pins.get(key)?.along ?? [])
    if (own.length === 0) continue
    const along = own.reduce((sum, value) => sum + value, 0) / own.length
    const height = layer.reduce((most, node) => Math.max(most, node.height), 0)
    if (own.some((value) => Math.abs(value - along) > (height + leastGap) / 2))
      return undefined
    known.set(rank, along)
  }
  return known
}

/** Whether the other layers fit between those with pinned nodes. */
function haveRoom(
  known: ReadonlyMap<number, number>,
  heights: readonly number[],
  { leastGap }: PinPlaceOptions
): boolean {
  let [last] = known.keys()
  for (const [rank, along] of known) {
    let least = 0
    for (let at = last; at < rank; at += 1)
      least += (heights[at] + heights[at + 1]) / 2 + leastGap / STEP
    if (along - known.get(last)! < least) return false
    last = rank
  }
  return true
}

function countCrossings(
  layers: readonly (readonly LayerNode[])[],
  ways: readonly LayerWay[],
  placeOf: (node: LayerNode) => number
): number {
  const steps = layers.map((): [from: number, to: number][] => [])
  const orders = layers.map(
    (layer) =>
      new Map(
        [...layer]
          .sort((a, b) => placeOf(a) - placeOf(b))
          .map((node, at) => [node, at])
      )
  )
  for (const { edge, places } of ways) {
    let from = edge.source
    for (const to of [...places, edge.target]) {
      steps[from.rank].push([
        orders[from.rank].get(from)!,
        orders[to.rank].get(to)!
      ])
      from = to
    }
  }
  let crossings = 0
  steps.forEach((own, rank) => {
    own.sort(([a, b], [c, d]) => a - c || b - d)
    // A tree of sums over the places in the next layer.
    const size = (layers[rank + 1]?.length ?? 0) + 1
    const sums = new Int32Array(size + 1)
    own.forEach(([, to], passed) => {
      let before = 0
      for (let at = to + 1; at > 0; at -= at & -at) before += sums[at]
      crossings += passed - before
      for (let at = to + 1; at <= size; at += at & -at) sums[at] += 1
    })
  })
  return crossings
}

/** Distance of the layers, evenly between two layers with pinned nodes. */
function placeLayers(
  heights: readonly number[],
  layers: ReadonlyMap<number, number>,
  layerGap: number
): Float64Array {
  const places = new Float64Array(heights.length)
  const known = [...layers].sort(([a], [b]) => a - b)
  const usual = layerGap / STEP
  const step = (from: number, to: number) => (heights[from] + heights[to]) / 2
  const [first] = known[0]
  known.forEach(([rank, along], index) => {
    places[rank] = along
    if (index === 0) return
    const [before, start] = known[index - 1]
    let bodies = 0
    for (let at = before; at < rank; at += 1) bodies += step(at, at + 1)
    const gap = (along - start - bodies) / (rank - before)
    // A large hole stays empty instead of stretching all edges in it.
    const middle = gap > 2 * usual ? (before + rank) / 2 : rank
    for (let at = before + 1; at < rank && at <= middle; at += 1)
      places[at] =
        gap < 0
          ? start + ((along - start) * (at - before)) / (rank - before)
          : places[at - 1] + step(at - 1, at) + Math.min(gap, 2 * usual)
    for (let at = rank - 1; at > middle; at -= 1)
      places[at] = places[at + 1] - step(at, at + 1) - 2 * usual
  })
  for (let at = first - 1; at >= 0; at -= 1)
    places[at] = places[at + 1] - step(at, at + 1) - usual
  for (let at = known[known.length - 1][0] + 1; at < heights.length; at += 1)
    places[at] = places[at - 1] + step(at - 1, at) + usual
  return places
}

/** Moves wishes to the side of the pinned nodes that the order wants. */
function keepSides(
  layer: readonly LayerNode[],
  isPinned: (node: LayerNode) => boolean
): void {
  let least = -Infinity
  for (const node of layer)
    if (isPinned(node)) least = node.x
    else node.x = Math.max(node.x, least)
  let most = Infinity
  for (let at = layer.length - 1; at >= 0; at -= 1)
    if (isPinned(layer[at])) most = layer[at].x
    else layer[at].x = Math.min(layer[at].x, most)
}

function firstAfter(nodes: readonly LayerNode[], y: number): number {
  let low = 0
  let high = nodes.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (nodes[middle].y < y) low = middle + 1
    else high = middle
  }
  return low
}

function findRooms(pinned: readonly LayerNode[]): Room[] {
  const rooms: Room[] = []
  let low = -Infinity
  for (const { x, width } of [...pinned].sort(
    (a, b) => a.x - a.width / 2 - (b.x - b.width / 2)
  )) {
    if (low === -Infinity || x - width / 2 > low)
      rooms.push({ low, high: x - width / 2 })
    low = Math.max(low, x + width / 2)
  }
  return [...rooms, { low, high: Infinity }]
}

/**
 * Decides between which pinned nodes each node goes, close to where it would
 * like to be. The order stays, and no room gets more than it can hold.
 */
function fillRooms(
  nodes: readonly LayerNode[],
  rooms: readonly Room[],
  nodeGap: number,
  edgeGap: number
): Row {
  const count = nodes.length
  if (rooms.length === 1)
    return { nodes, rooms, roomOf: nodes.map(() => 0), shares: [1] }
  /** Sums over the first nodes. */
  const bodies = new Float64Array(count + 1)
  const gaps = new Float64Array(count + 1)
  nodes.forEach(({ width, isDummy }, at) => {
    bodies[at + 1] = bodies[at] + width
    gaps[at + 1] = gaps[at] + (isDummy ? edgeGap : nodeGap)
  })
  const shareOf = ({ low, high }: Room, from: number, to: number) =>
    Math.min(
      1,
      (high - low - (bodies[to] - bodies[from])) /
        (gaps[to] - gaps[from] + nodeGap)
    )
  let costs = new Float64Array(count + 1).fill(Infinity)
  costs[0] = 0
  const starts: Int32Array[] = []
  for (const room of rooms) {
    const isOpen = room.high === Infinity || room.low === -Infinity
    /** What it costs to have all nodes so far in this room. */
    const moved = new Float64Array(count + 1)
    nodes.forEach(({ x, width, isDummy }, at) => {
      const away = Math.max(
        0,
        room.low + width / 2 - x,
        x - (room.high - width / 2)
      )
      moved[at + 1] = moved[at] + away * (isDummy ? PLACE_WEIGHT : 1)
    })
    const next = new Float64Array(count + 1)
    const start = new Int32Array(count + 1)
    // For an open room, the best start so far is enough.
    let best = 0
    for (let to = 0; to <= count; to += 1) {
      if (isOpen) {
        if (costs[to] - moved[to] < costs[best] - moved[best]) best = to
      } else {
        best = to
        for (
          let from = to - 1;
          from >= 0 && shareOf(room, from, to) >= LEAST_GAP;
          from -= 1
        )
          if (costs[from] - moved[from] < costs[best] - moved[best]) best = from
      }
      next[to] = costs[best] - moved[best] + moved[to]
      start[to] = best
    }
    costs = next
    starts.push(start)
  }
  const roomOf = new Array<number>(count)
  const shares = new Array<number>(rooms.length).fill(1)
  let to = count
  for (let room = rooms.length - 1; room >= 0; room -= 1) {
    const from = starts[room][to]
    shares[room] = shareOf(rooms[room], from, to)
    for (let at = from; at < to; at += 1) roomOf[at] = room
    to = from
  }
  return { nodes, rooms, roomOf, shares }
}

/** Keeps nodes apart, as close to their wishes as possible. */
function spreadRow(
  { nodes, rooms, roomOf, shares }: Row,
  nodeGap: number,
  edgeGap: number
): void {
  let from = 0
  while (from < nodes.length) {
    const room = roomOf[from]
    let to = from + 1
    while (to < nodes.length && roomOf[to] === room) to += 1
    const share = shares[room]
    const halfOf = ({ width, isDummy }: LayerNode) =>
      width / 2 + (share * (isDummy ? edgeGap : nodeGap)) / 2
    // Neighbors that want to be too close share the middle of their wishes.
    const blocks: { sum: number; weight: number; size: number }[] = []
    const ahead: number[] = []
    let length = 0
    for (let at = from; at < to; at += 1) {
      const node = nodes[at]
      const half = halfOf(node)
      ahead.push(length + half)
      const weight = node.isDummy ? PLACE_WEIGHT : 1
      let block = { sum: (node.x - length - half) * weight, weight, size: 1 }
      length += 2 * half
      for (
        let before = blocks[blocks.length - 1];
        before && before.sum / before.weight > block.sum / block.weight;
        before = blocks[blocks.length - 1]
      ) {
        blocks.pop()
        block = {
          sum: before.sum + block.sum,
          weight: before.weight + block.weight,
          size: before.size + block.size
        }
      }
      blocks.push(block)
    }
    const low = rooms[room].low + (share * nodeGap) / 2
    const high = rooms[room].high - (share * nodeGap) / 2 - length
    let at = from
    for (const { sum, weight, size } of blocks) {
      const start = Math.max(low, Math.min(high, sum / weight))
      for (const end = at + size; at < end; at += 1)
        nodes[at].x = start + ahead[at - from]
    }
    from = to
  }
}

/** Makes the edges shorter where that is worth it. The pinned nodes stay. */
function* pull(
  ways: readonly LayerWay[],
  rows: readonly Row[],
  { pins, layers, nodeGap, edgeGap, pullsStraight }: PinPlaceOptions
): Work {
  // The first one stands for all pinned nodes, which cannot move.
  const free = rows.flatMap(({ nodes }) => nodes)
  if (free.length === 0) return
  const indexes = new Map(free.map((node, index) => [node, index + 1]))
  const links = ways.flatMap(({ edge, places }) => {
    const all = [edge.source, ...places, edge.target]
    return all.slice(1).flatMap((right, at) => {
      const left = all[at]
      const weight =
        STRAIGHTNESS[Number(left.isDummy) + Number(right.isDummy)] * edge.weight
      const a = indexes.get(left) ?? 0
      const b = indexes.get(right) ?? 0
      if (a === 0 && b === 0) return []
      const offset =
        (pins.get(right.key)?.across ?? 0) - (pins.get(left.key)?.across ?? 0)
      return [{ a, b, weight, offset }]
    })
  })
  const gaps: TightenGap[] = []
  for (const { nodes, rooms, roomOf, shares } of rows)
    nodes.forEach((node, at) => {
      const room = roomOf[at]
      const { low, high } = rooms[room]
      const share = shares[room]
      const own = ({ width, isDummy }: LayerNode) =>
        width / 2 + (share * (isDummy ? edgeGap : nodeGap)) / 2
      const index = indexes.get(node)!
      const isFirst = roomOf[at - 1] !== room
      if (!isFirst)
        gaps.push({
          left: index - 1,
          right: index,
          distance: own(nodes[at - 1]) + own(node)
        })
      else if (low !== -Infinity)
        gaps.push({
          left: 0,
          right: index,
          distance: low + (share * nodeGap) / 2 + own(node)
        })
      if (roomOf[at + 1] !== room && high !== Infinity)
        gaps.push({
          left: index,
          right: 0,
          distance: (share * nodeGap) / 2 + own(node) - high
        })
    })
  const x = new Float64Array(free.length + 1)
  free.forEach((node, index) => (x[index + 1] = node.x))
  const length = () =>
    links.reduce(
      (sum, { a, b, weight, offset }) =>
        sum + weight * Math.abs(x[a] - x[b] - offset),
      0
    )
  const before = length()
  if (isDue()) yield
  yield* tighten({ count: x.length, links, gaps }, x)
  // The usual picture already had this choice, so it takes more to change it.
  const limit = layers ? WORTH_IT : WORTH_NEW_PLACES
  if (!pullsStraight && length() >= limit * before) return
  free.forEach((node, index) => (node.x = x[index + 1] - x[0]))
}
