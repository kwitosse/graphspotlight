import type { Point } from '@graphspotlight/core'

import { withoutStraightPoints } from './hierarchical-orthogonal.js'
import {
  MAX_CLEARANCE,
  MAX_LANE_SPACING,
  type RankedBox,
  type RankedEdge,
  type Spot
} from './hierarchical-routes.js'
import type { Work } from './slices.js'

/** Routes one row, and says how far its ranks moved to make room. */
export type RowRouter = (
  boxes: readonly RankedBox[],
  edges: readonly RankedEdge[]
) => Work<{
  readonly routes: ReadonlyMap<string, readonly Point[]>
  readonly shift: (key: string) => number
}>

export interface RowOptions {
  readonly horizontal: boolean
  /** -1 when the edges run against the axis, from right to left for example. */
  readonly forward: 1 | -1
  readonly maxLayers: number
  readonly rankSpacing: number
  readonly nodeSpacing: number
  readonly edgeSpacing: number
}

export interface WrappedRows {
  readonly routes: ReadonlyMap<string, readonly Point[]>
  /** How far a node moves from its place in the picture with one row. */
  readonly moved: (key: string) => Point
}

/** A line from the end of one row to the start of a later one. */
interface Link {
  readonly fromRow: number
  readonly toRow: number
  readonly exit: string
  readonly entries: Set<string>
  gapTrack: number
  sideTrack: number
}

/**
 * Cuts a picture with many ranks into rows, like a text. An edge to a later
 * row runs around the end of its row and through the space above the other one.
 * Returns undefined when all ranks fit in one row.
 */
export function* wrapRows(
  boxes: readonly RankedBox[],
  edges: readonly RankedEdge[],
  route: RowRouter,
  options: RowOptions
): Work<WrappedRows | undefined> {
  const { horizontal, forward, rankSpacing, nodeSpacing, edgeSpacing } = options
  // In here, every row runs in the direction of the axis.
  const turned = ({ x, y }: Point): Point =>
    horizontal ? { x: x * forward, y } : { x, y: y * forward }
  const spotOf = ({ x, y }: Point): Spot =>
    horizontal ? { along: x, across: y } : { along: y, across: x }
  const pointOf = ({ along, across }: Spot): Point =>
    horizontal ? { x: along, y: across } : { x: across, y: along }
  const straightBoxes = boxes.map((item) => ({
    ...item,
    box: turned(item.box),
    center: turned(item.center)
  }))
  const lengthOf = ({ boxSize }: RankedBox) =>
    horizontal ? boxSize.width : boxSize.height
  const breadthOf = ({ boxSize }: RankedBox) =>
    horizontal ? boxSize.height : boxSize.width

  const rankOf = new Map<string, number>()
  let rankCount = 0
  let line = -Infinity
  for (const { key, along } of straightBoxes
    .map(({ key, box }) => ({ key, along: spotOf(box).along }))
    .sort((a, b) => a.along - b.along)) {
    if (along - line > 1e-3) rankCount++
    line = along
    rankOf.set(key, rankCount - 1)
  }
  if (rankCount <= options.maxLayers) return undefined
  const rowOfRank = cutRows(rankCount, options.maxLayers, edges, rankOf)
  const rowOf = (key: string) => rowOfRank[rankOf.get(key)!]
  const rows = Array.from({ length: rowOfRank[rankCount - 1] + 1 }, () => ({
    boxes: [] as RankedBox[],
    edges: [] as RankedEdge[],
    start: Infinity,
    end: -Infinity,
    /** Where edges leave and enter the row, by the key of their point. */
    exits: new Map<string, number>(),
    entries: new Map<string, number>()
  }))
  const aside = squeezeRows(
    straightBoxes.map((item) => {
      const { across } = spotOf(item.box)
      const half = breadthOf(item) / 2
      return { key: item.key, low: across - half, high: across + half }
    }),
    rowOf,
    nodeSpacing
  )
  const boxOf = new Map<string, RankedBox>()
  for (const item of straightBoxes) {
    const row = rows[rowOf(item.key)]
    const { along } = spotOf(item.box)
    const move = (point: Point): Point => {
      const spot = spotOf(point)
      return pointOf({ ...spot, across: spot.across + aside.get(item.key)! })
    }
    const squeezed = {
      ...item,
      box: move(item.box),
      center: move(item.center)
    }
    boxOf.set(item.key, squeezed)
    row.boxes.push(squeezed)
    row.start = Math.min(row.start, along - lengthOf(item) / 2)
    row.end = Math.max(row.end, along + lengthOf(item) / 2)
  }

  const links = new Map<string, Link>()
  const parts = new Map<
    string,
    { link: Link; out: string; into: string; entry: string; isBack: boolean }
  >()
  const portOf = (key: string, port: number | undefined) =>
    port === undefined ? undefined : port + aside.get(key)!
  const acrossOf = (key: string) => spotOf(boxOf.get(key)!.center).across
  const placedEdges = edges.map((edge): RankedEdge => ({
    ...edge,
    // Routes go around the nodes in their new places, not where they went before.
    points: [],
    sourcePort: portOf(edge.sourceKey, edge.sourcePort),
    targetPort: portOf(edge.targetKey, edge.targetPort)
  }))
  for (const edge of placedEdges) {
    const { sourceKey, targetKey, sourcePort, targetPort } = edge
    if (sourceKey === targetKey) continue
    const [sourceRow, targetRow] = [rowOf(sourceKey), rowOf(targetKey)]
    if (sourceRow === targetRow) {
      rows[sourceRow].edges.push(edge)
      continue
    }
    const isBack = sourceRow > targetRow
    const [from, to] = isBack
      ? [
          { key: targetKey, port: targetPort, row: targetRow },
          { key: sourceKey, port: sourcePort, row: sourceRow }
        ]
      : [
          { key: sourceKey, port: sourcePort, row: sourceRow },
          { key: targetKey, port: targetPort, row: targetRow }
        ]
    // Edges of one node to the same row share their way around.
    const exit = JSON.stringify(['exit', from.key, from.port, to.row])
    const entry = JSON.stringify(['entry', to.key, to.port])
    const [out, into] = [`${exit} edge`, `${entry} edge`]
    let link = links.get(exit)
    if (link === undefined) {
      link = {
        fromRow: from.row,
        toRow: to.row,
        exit,
        entries: new Set(),
        gapTrack: 0,
        sideTrack: 0
      }
      links.set(exit, link)
      rows[from.row].exits.set(exit, from.port ?? acrossOf(from.key))
      rows[from.row].edges.push({
        key: out,
        sourceKey: from.key,
        targetKey: exit,
        points: [],
        sourcePort: from.port
      })
    }
    link.entries.add(entry)
    const target = rows[to.row]
    if (!target.entries.has(entry)) {
      target.entries.set(entry, to.port ?? acrossOf(to.key))
      target.edges.push({
        key: into,
        sourceKey: entry,
        targetKey: to.key,
        points: [],
        targetPort: to.port
      })
    }
    parts.set(edge.key, { link, out, into, entry, isBack })
  }

  const spacing = Math.min(MAX_LANE_SPACING, edgeSpacing)
  const clearance = Math.min(MAX_CLEARANCE, edgeSpacing / 2)
  const routeRow = function* (row: (typeof rows)[number]) {
    const ends = [
      ...spreadOut(row.exits, spacing).map(([key, across]) => ({
        key,
        spot: { along: row.end + rankSpacing / 2, across }
      })),
      ...spreadOut(row.entries, spacing).map(([key, across]) => ({
        key,
        spot: { along: row.start - rankSpacing / 2, across }
      }))
    ]
    const none = { width: 0, height: 0 }
    const { routes, shift } = yield* route(
      [
        ...row.boxes,
        ...ends.map(({ key, spot }): RankedBox => {
          const point = pointOf(spot)
          return {
            key,
            box: point,
            boxSize: none,
            center: point,
            bodySize: none
          }
        })
      ],
      row.edges
    )
    // The first rank of nodes starts at zero in every row.
    const start =
      row.start + Math.min(...row.boxes.map(({ key }) => shift(key)))
    const alongOf = (key: string, along: number) => along + shift(key) - start
    const spots = new Map<string, Spot>()
    let low = Infinity
    let high = -Infinity
    let end = -Infinity
    for (const item of row.boxes) {
      const { along, across } = spotOf(item.box)
      low = Math.min(low, across - breadthOf(item) / 2)
      high = Math.max(high, across + breadthOf(item) / 2)
      end = Math.max(end, alongOf(item.key, along) + lengthOf(item) / 2)
    }
    for (const { key, spot } of ends)
      spots.set(key, { ...spot, along: alongOf(key, spot.along) })
    const lines = new Map(
      [...routes].map(([key, points]) => [
        key,
        points.map((point): Spot => {
          const { along, across } = spotOf(point)
          return { along: along - start, across }
        })
      ])
    )
    for (const spot of [...spots.values(), ...[...lines.values()].flat()]) {
      low = Math.min(low, spot.across)
      high = Math.max(high, spot.across)
      end = Math.max(end, spot.along)
    }
    let begin = 0
    for (const spot of [...spots.values(), ...[...lines.values()].flat()])
      begin = Math.min(begin, spot.along)
    return { shift, start, spots, lines, low, high, begin, end }
  }
  const routed: (ReturnType<typeof routeRow> extends Work<infer Row>
    ? Row
    : never)[] = []
  for (const row of rows) routed.push(yield* routeRow(row))

  // The rows follow each other, with room for the lines between them.
  const offsets = [0]
  const gapStart = [0]
  for (let row = 1; row < rows.length; row++) {
    const count = [...links.values()].filter(
      (link) => link.toRow === row
    ).length
    const before = routed[row - 1]
    gapStart[row] = offsets[row - 1] + before.high + nodeSpacing / 2
    offsets[row] =
      gapStart[row] +
      Math.max(0, count - 1) * spacing +
      nodeSpacing / 2 -
      routed[row].low
  }
  const exitOf = (link: Link) => {
    const { along, across } = routed[link.fromRow].spots.get(link.exit)!
    return { along, across: across + offsets[link.fromRow] }
  }
  // The exit closest to the gap takes the inner way, so that lines are nested.
  const sorted = [...links.values()].sort(
    (a, b) => exitOf(b).across - exitOf(a).across
  )
  const used = rows.map(() => 0)
  const sides: { low: number; high: number }[][] = []
  for (const link of sorted) {
    link.gapTrack = used[link.toRow]++
    const low = exitOf(link).across - spacing
    const high = gapStart[link.toRow] + link.gapTrack * spacing + spacing
    let track = sides.findIndex((taken) =>
      taken.every((other) => other.high < low || other.low > high)
    )
    if (track < 0) track = sides.push([]) - 1
    sides[track].push({ low, high })
    link.sideTrack = track
  }
  const right = Math.max(...routed.map(({ end }) => end)) + clearance
  const left = Math.min(...routed.map(({ begin }) => begin)) - clearance

  const placed = (row: number, { along, across }: Spot): Spot => ({
    along,
    across: across + offsets[row]
  })
  const centerOf = (key: string): Spot => {
    const row = rowOf(key)
    const { shift, start } = routed[row]
    const { along, across } = spotOf(boxOf.get(key)!.center)
    return placed(row, { along: along + shift(key) - start, across })
  }
  const routes = new Map<string, readonly Point[]>()
  routed.forEach(({ lines }, row) => {
    for (const [key, spots] of lines)
      routes.set(
        key,
        spots.map((spot) => turned(pointOf(placed(row, spot))))
      )
  })
  for (const edge of placedEdges) {
    const part = parts.get(edge.key)
    if (part === undefined) continue
    const { link, out, into, entry, isBack } = part
    const [from, to] = isBack
      ? [
          { key: edge.targetKey, port: edge.targetPort },
          { key: edge.sourceKey, port: edge.sourcePort }
        ]
      : [
          { key: edge.sourceKey, port: edge.sourcePort },
          { key: edge.targetKey, port: edge.targetPort }
        ]
    const atPort = ({ key, port }: typeof from): Spot => {
      const center = centerOf(key)
      return port === undefined
        ? center
        : { along: center.along, across: port + offsets[rowOf(key)] }
    }
    const exitSpot = exitOf(link)
    const entrySpot = placed(link.toRow, routed[link.toRow].spots.get(entry)!)
    const wayOut = routed[link.fromRow].lines
      .get(out)
      ?.map((spot) => placed(link.fromRow, spot)) ?? [atPort(from), exitSpot]
    const wayIn = routed[link.toRow].lines
      .get(into)
      ?.map((spot) => placed(link.toRow, spot)) ?? [entrySpot, atPort(to)]
    const outer = right + link.sideTrack * spacing
    const between = gapStart[link.toRow] + link.gapTrack * spacing
    const inner = left - (used[link.toRow] - 1 - link.gapTrack) * spacing
    const spots = withoutStraightPoints([
      ...wayOut,
      { along: outer, across: exitSpot.across },
      { along: outer, across: between },
      { along: inner, across: between },
      { along: inner, across: entrySpot.across },
      ...wayIn
    ])
    routes.set(
      edge.key,
      (isBack ? spots.reverse() : spots).map((spot) => turned(pointOf(spot)))
    )
  }
  for (const { out, into } of parts.values()) {
    routes.delete(out)
    routes.delete(into)
  }
  const centers = new Map(boxes.map(({ key, center }) => [key, center]))
  return {
    routes,
    moved: (key) => {
      const before = centers.get(key)!
      const after = turned(pointOf(centerOf(key)))
      return { x: after.x - before.x, y: after.y - before.y }
    }
  }
}

/**
 * Closes wide empty stripes in each row, which nodes of other rows needed.
 * Returns how far each box moves across the ranks.
 */
function squeezeRows(
  boxes: readonly {
    readonly key: string
    readonly low: number
    readonly high: number
  }[],
  rowOf: (key: string) => number,
  gap: number
): ReadonlyMap<string, number> {
  const moves = new Map<string, number>()
  const rows = new Map<number, { high: number; move: number }>()
  for (const { key, low, high } of [...boxes].sort((a, b) => a.low - b.low)) {
    const row = rows.get(rowOf(key)) ?? { high: low, move: 0 }
    rows.set(rowOf(key), row)
    if (low - row.high > gap) row.move -= low - row.high - gap
    row.high = Math.max(row.high, high)
    moves.set(key, row.move)
  }
  return moves
}

/** The row of every rank. The cuts are where the fewest edges pass. */
function cutRows(
  rankCount: number,
  maxLayers: number,
  edges: readonly RankedEdge[],
  rankOf: ReadonlyMap<string, number>
): number[] {
  /** Edges that a cut before this rank would divide. */
  const divided = new Array<number>(rankCount + 1).fill(0)
  for (const { sourceKey, targetKey } of edges) {
    const [first, last] = [rankOf.get(sourceKey)!, rankOf.get(targetKey)!].sort(
      (a, b) => a - b
    )
    divided[first + 1]++
    divided[last + 1]--
  }
  for (let rank = 1; rank <= rankCount; rank++)
    divided[rank] += divided[rank - 1]
  const rowCount = Math.ceil(rankCount / maxLayers)
  // The fewest divided edges from a rank on, by the number of rows that follow.
  const costs = [new Array<number>(rankCount + 1).fill(Infinity)]
  costs[0][rankCount] = 0
  const costOf = (rows: number, from: number, length: number) => {
    const next = from + length
    return next > rankCount
      ? Infinity
      : costs[rows - 1][next] + (next < rankCount ? divided[next] : 0)
  }
  for (let count = 1; count <= rowCount; count++) {
    costs.push(new Array<number>(rankCount + 1).fill(Infinity))
    for (let from = 0; from < rankCount; from++)
      for (let length = 1; length <= maxLayers; length++)
        costs[count][from] = Math.min(
          costs[count][from],
          costOf(count, from, length)
        )
  }
  const rowOfRank: number[] = []
  for (let row = 0; row < rowCount; row++) {
    const from = rowOfRank.length
    const left = rowCount - row
    // Of equally good cuts, take rows of about the same length.
    const even = Math.ceil((rankCount - from) / left)
    let best = 0
    for (let length = 1; length <= maxLayers; length++)
      if (
        costOf(left, from, length) === costs[left][from] &&
        (best === 0 || Math.abs(length - even) < Math.abs(best - even))
      )
        best = length
    for (let count = 0; count < best; count++) rowOfRank.push(row)
  }
  return rowOfRank
}

/** Keeps points apart that would lie on top of each other. */
function spreadOut(
  places: ReadonlyMap<string, number>,
  spacing: number
): [string, number][] {
  let last = -Infinity
  return [...places]
    .sort(([, a], [, b]) => a - b)
    .map(([key, across]) => {
      last = Math.max(across, last + spacing)
      return [key, last]
    })
}
