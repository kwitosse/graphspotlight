import type { GraphId, InternalGraphId, Point } from '@graphspotlight/core'

import type { TreeLayoutDirection } from '../tree.js'
import type { LayoutInput, LayoutRunContext } from '../types.js'
import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  groupNodes,
  largest,
  oneOf,
  type ArrangementOptions,
  type DirectLayout,
  type Draft,
  type EdgeField,
  type Link,
  type NodeField
} from './arrange.js'
import { addPassages, placeInRanks, slide } from './ranks.js'

/** The amount of an edge as a band between two bars. */
export interface FlowBand {
  readonly kind: 'band'
  readonly id: GraphId
  readonly key: InternalGraphId
  /** The amount from the data. */
  readonly value: number
  /** Thickness in graph units, measured along the bars. */
  readonly width: number
  /** True when the bands run up or down instead of to the side. */
  readonly vertical: boolean
  /**
   * The middle line. The band runs straight out of a bar and through each point.
   * Where only the position along the bars changes, it makes a turn.
   */
  readonly points: readonly Point[]
  /** Radius of the middle line in a turn. */
  readonly turnRadius: number
  /** Where the layout put the two nodes. */
  readonly source: Point
  readonly target: Point
}

/** The amount of an edge as a ribbon through a circle. */
export interface FlowRibbon {
  readonly kind: 'ribbon'
  readonly id: GraphId
  readonly key: InternalGraphId
  /** The amount from the data. */
  readonly value: number
  /** The middle of the circle. */
  readonly center: Point
  readonly radius: number
  /** Where the ribbon starts and ends, in radians clockwise from the right. */
  readonly sourceAngles: readonly [from: number, to: number]
  readonly targetAngles: readonly [from: number, to: number]
  /** Where the layout put the two nodes. */
  readonly source: Point
  readonly target: Point
}

/** The part of a ring that stands for a node. */
export interface FlowArc {
  readonly id: GraphId
  readonly key: InternalGraphId
  /** Everything that leaves or reaches the node. */
  readonly value: number
  /** The way from the position of the node to the middle of the circle. */
  readonly center: Point
  readonly innerRadius: number
  readonly outerRadius: number
  /** In radians, clockwise from the right. */
  readonly startAngle: number
  readonly endAngle: number
}

/**
 * A layout that draws amounts. Give it to `createFlowVisuals` of the engine
 * package to see its bands or ribbons instead of lines.
 */
export interface FlowLayout<N = unknown, E = unknown> extends DirectLayout<
  N,
  E
> {
  /** The edges of the last run, without those that have no amount. */
  getFlows(): readonly (FlowBand | FlowRibbon)[]
  /** The nodes of the last run that are parts of a ring. */
  getArcs(): readonly FlowArc[]
}

export interface SankeyLayoutOptions<
  N = unknown,
  E = unknown
> extends ArrangementOptions {
  /** The amount of each edge, a number of at least 0. */
  readonly value: EdgeField<E, number>
  /** `'LR'` (default) and `'RL'` give columns, `'TB'` and `'BT'` rows. */
  readonly direction?: TreeLayoutDirection
  /**
   * Nodes with the same value share a column. By default, columns follow from
   * the direction of the edges.
   */
  readonly column?: NodeField<N, string | number | null | undefined>
  /** Columns from first to last. Others follow as they appear in the data. */
  readonly columnOrder?: readonly (string | number)[]
  /**
   * Where a node goes that fits into several columns. `'justify'` (default) puts
   * all ends into the last column. `'start'` moves nodes as close to the start as
   * possible, `'end'` as close to the end.
   */
  readonly align?: 'justify' | 'start' | 'end'
  /** Space between two columns. Default 160. */
  readonly columnGap?: number
  /** Thickness of the bars. Default 16. */
  readonly barWidth?: number
  /** Length of all bars in the fullest column together. Default 400. */
  readonly breadth?: number
  /**
   * Graph units for an amount of 1. It replaces `breadth`, so that several
   * diagrams, or one before and after an update, use the same scale.
   */
  readonly scale?: number
}

/** A bar without any amount stays visible. */
const SMALLEST_BAR = 2
const TURN_INSET = 4
const TURN_SPACE = 6
const SWEEPS = 24

/**
 * Creates a Sankey diagram: every node is a bar and every edge a band, both as
 * thick as their amount. Edges that lead back run below the picture, so cycles
 * are allowed. Edges from a node to itself are not part of its amount.
 */
export function createSankeyLayout<N = unknown, E = unknown>(
  options: SankeyLayoutOptions<N, E>
): FlowLayout<N, E> {
  const { value, column, columnOrder, scale } = options
  const { direction = 'LR', align = 'justify' } = options
  const nodeGap = options.nodeGap ?? 24
  const columnGap = above(options.columnGap ?? 160, 'columnGap')
  const barWidth = above(options.barWidth ?? 16, 'barWidth')
  const breadth = above(options.breadth ?? 400, 'breadth')
  if (scale !== undefined) above(scale, 'scale')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  oneOf(align, ['justify', 'start', 'end'], 'align')
  return flowLayout('sankey', options, (draft, publish) => {
    const { nodes, links } = draft
    const amounts = readAmounts(links, value)
    const incoming = new Float64Array(nodes.length)
    const outgoing = new Float64Array(nodes.length)
    links.forEach(({ source, target }, index) => {
      outgoing[source]! += amounts[index]!
      incoming[target]! += amounts[index]!
    })
    const totals = incoming.map((sum, node) => Math.max(sum, outgoing[node]!))
    let rank: ArrayLike<number>
    let members: readonly (readonly number[])[]
    if (column === undefined) {
      const ranks = (rank = alignedRanks(draft, amounts, align))
      const rows = Array.from(
        { length: largest(ranks) + 1 },
        (): number[] => []
      )
      nodes.forEach((_, node) => rows[ranks[node]!]!.push(node))
      members = rows
    } else {
      const groups = groupNodes(nodes, column, columnOrder)
      rank = groups.of
      members = groups.members
    }
    const fullest = largest(
      members.map((row) => row.reduce((sum, node) => sum + totals[node]!, 0))
    )
    const unit = scale ?? (fullest > 0 ? breadth / fullest : 0)

    const axis = axes(draft, direction)
    const horizontal = direction === 'LR' || direction === 'RL'
    nodes.forEach((_, node) => {
      const length = Math.max(SMALLEST_BAR, totals[node]! * unit)
      axis.alongSize[node] = barWidth
      axis.acrossSize[node] = length
      draft.sizes.set(
        node,
        Object.freeze(
          horizontal
            ? { width: barWidth, height: length }
            : { width: length, height: barWidth }
        )
      )
    })

    const flows = links.map((link, index): Flow<E> => {
      const { source, target } = link
      return {
        link,
        value: amounts[index]!,
        width: amounts[index]! * unit,
        span: rank[target]! - rank[source]!,
        leaves: 0,
        arrives: 0
      }
    })
    const ahead = flows.filter(({ span }) => span > 0)
    // Edges that lead back. The first ones get the inner lanes.
    const back = flows
      .filter(({ span }) => span <= 0)
      .sort((a, b) => b.span - a.span || a.width - b.width)
    const wide = addPassages(
      members,
      ahead.map(({ link }) => link),
      axis.acrossSize
    )
    const weights: number[] = []
    for (const { link, width } of ahead) {
      const passages = wide.passages.get(link) ?? []
      for (const passage of passages) wide.size[passage] = width
      for (let step = 0; step <= passages.length; step++)
        weights.push(width || 0.01)
    }
    const across = placeInRanks(
      wide.members,
      wide.links,
      wide.size,
      nodeGap,
      undefined,
      weights
    )
    stackEnds(ahead, back, wide.passages, across, wide.size)
    straighten(ahead, wide, across, nodeGap)

    const room = members.map(() => ({ before: 0, after: 0 }))
    const turns = back.map(({ link, width }) => {
      const first = room[rank[link.source]!]!
      const last = room[rank[link.target]!]!
      const turn = {
        out: first.after + TURN_SPACE,
        into: last.before + TURN_SPACE
      }
      first.after = turn.out + width
      last.before = turn.into + width
      return turn
    })
    let end = 0
    const starts = room.map(({ before, after }, index) => {
      const start = end + before + (index > 0 ? columnGap : 0)
      end = start + barWidth + after
      return start
    })
    nodes.forEach((_, node) => {
      axis.put(node, starts[rank[node]!]! + barWidth / 2, across[node]!)
      // Names of the first column stand before it, all others after their bar.
      const isFirst = rank[node] === 0 && starts.length > 1
      if (horizontal)
        draft.outward.set(node, isFirst === (direction === 'LR') ? Math.PI : 0)
    })

    const bands: Omit<FlowBand, 'source' | 'target'>[] = []
    const add = (
      { link, value, width }: Flow<E>,
      line: readonly (readonly [along: number, across: number])[]
    ) => {
      const turnRadius = width / 2 + TURN_INSET
      const points = line.map(([x, y]) => axis.point(x, y))
      line.forEach(([x, y], index) => {
        const turn = [line[index - 1], line[index + 1]].some(
          (other) => other?.[0] === x
        )
        const reach = turn ? turnRadius + width / 2 : 0
        const box = axis.box(x - reach, y - width / 2, reach * 2, width)
        draft.cover(box.x, box.y, box.width, box.height)
      })
      draft.route(link, [
        { x: draft.x[link.source]!, y: draft.y[link.source]! },
        ...middleLine(line, turnRadius).map(([x, y]) => axis.point(x, y)),
        { x: draft.x[link.target]!, y: draft.y[link.target]! }
      ])
      const { id, key } = link.edge
      if (value > 0)
        bands.push({
          kind: 'band',
          id,
          key,
          value,
          width,
          vertical: !horizontal,
          points,
          turnRadius
        })
    }
    for (const flow of ahead) {
      const { source, target } = flow.link
      const line: [number, number][] = [
        [starts[rank[source]!]! + barWidth, across[source]! + flow.leaves]
      ]
      wide.passages.get(flow.link)?.forEach((passage, step) => {
        const start = starts[rank[source]! + step + 1]!
        const at = across[passage]!
        line.push([start, at], [start + barWidth, at])
      })
      line.push([starts[rank[target]!]!, across[target]! + flow.arrives])
      add(flow, line)
    }
    let lane = -Infinity
    across.forEach((at, node) => {
      lane = Math.max(lane, at + wide.size[node]! / 2 + nodeGap)
    })
    back.forEach((flow, index) => {
      const { source, target } = flow.link
      const { out, into } = turns[index]!
      const from = starts[rank[source]!]! + barWidth
      const to = starts[rank[target]!]!
      const leaves = across[source]! + flow.leaves
      const arrives = across[target]! + flow.arrives
      const at = lane + flow.width / 2
      lane += flow.width + TURN_SPACE
      add(flow, [
        [from, leaves],
        [from + out, leaves],
        [from + out, at],
        [to - into, at],
        [to - into, arrives],
        [to, arrives]
      ])
    })
    const byKey = new Map(links.map((link) => [link.edge.key, link]))
    return ({ x, y }) => {
      const move = (point: Point) =>
        Object.freeze({ x: point.x + x, y: point.y + y })
      publish(
        bands.map((band) => {
          const { source, target } = byKey.get(band.key)!
          const place = (node: number) =>
            move({ x: draft.x[node]!, y: draft.y[node]! })
          return Object.freeze({
            ...band,
            points: Object.freeze(band.points.map(move)),
            source: place(source),
            target: place(target)
          })
        }),
        []
      )
    }
  })
}

interface Flow<E> {
  readonly link: Link<E>
  readonly value: number
  readonly width: number
  /** How many columns it moves on. 0 or less leads back. */
  readonly span: number
  /** Where it touches the bars, from their middle. */
  leaves: number
  arrives: number
}

/** The shared part of both layouts: they remember what they have drawn. */
export function flowLayout<N, E>(
  name: string,
  options: ArrangementOptions,
  place: (
    draft: Draft<N, E>,
    publish: (
      flows: readonly (FlowBand | FlowRibbon)[],
      arcs: readonly FlowArc[]
    ) => void
  ) => (moved: Point) => void
): FlowLayout<N, E> {
  let flows: readonly (FlowBand | FlowRibbon)[] = Object.freeze([])
  let arcs: readonly FlowArc[] = Object.freeze([])
  const publish = (
    nextFlows: typeof flows = [],
    nextArcs: typeof arcs = []
  ) => {
    flows = Object.freeze(nextFlows)
    arcs = Object.freeze(nextArcs)
  }
  const { capabilities, configurationKey, run } = arrangement<N, E>(
    { name, options, routes: true },
    (draft) => place(draft, publish)
  )
  return Object.freeze({
    name,
    capabilities,
    configurationKey,
    getFlows: () => flows,
    getArcs: () => arcs,
    run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext) {
      if (snapshot.nodes.length === 0) publish()
      return run(snapshot, context)
    }
  })
}

export function readAmounts<E>(
  links: readonly Link<E>[],
  field: EdgeField<E, number>
): Float64Array {
  return Float64Array.from(links, ({ edge }) => {
    const value: unknown =
      typeof field === 'function'
        ? field(edge)
        : (edge.data as Record<string, unknown> | undefined)?.[field]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
      return value
    throw new TypeError(
      `value of edge ${String(edge.id)} must be a number of at least 0.`
    )
  })
}

export function above(value: number, label: string): number {
  if (gap(value, label) > 0) return value
  throw new RangeError(`${label} must be above 0.`)
}

/**
 * The column of each node. Where edges form a cycle, those with small amounts
 * lead back.
 */
function alignedRanks(
  { nodes, links }: Draft<unknown, unknown>,
  amounts: Float64Array,
  align: 'justify' | 'start' | 'end'
): Uint32Array {
  const count = nodes.length
  const out = nodes.map((): number[] => [])
  const into = nodes.map((): number[] => [])
  links.forEach(({ source, target }, index) => {
    out[source]!.push(index)
    into[target]!.push(index)
  })
  const outLeft = Uint32Array.from(out, ({ length }) => length)
  const intoLeft = Uint32Array.from(into, ({ length }) => length)
  /** How much more leaves a node than reaches it, among the nodes left. */
  const surplus = new Float64Array(count)
  links.forEach(({ source, target }, index) => {
    surplus[source]! += amounts[index]!
    surplus[target]! -= amounts[index]!
  })
  const taken = new Uint8Array(count)
  const first: number[] = []
  const last: number[] = []
  const free: number[] = []
  nodes.forEach((_, node) => {
    if (outLeft[node] === 0 || intoLeft[node] === 0) free.push(node)
  })
  const take = (node: number) => {
    taken[node] = 1
    ;(intoLeft[node]! > 0 && outLeft[node] === 0 ? last : first).push(node)
    for (const index of out[node]!) {
      const { target } = links[index]!
      surplus[target]! += amounts[index]!
      if (--intoLeft[target]! === 0) free.push(target)
    }
    for (const index of into[node]!) {
      const { source } = links[index]!
      surplus[source]! -= amounts[index]!
      if (--outLeft[source]! === 0) free.push(source)
    }
  }
  for (let left = count; left > 0;) {
    let node = free.pop()
    if (node === undefined) {
      // Only cycles are left. Start where the most leaves.
      node = -1
      for (let other = 0; other < count; other++)
        if (!taken[other] && (node < 0 || surplus[other]! > surplus[node]!))
          node = other
    } else if (taken[node]) continue
    take(node)
    left--
  }
  const order = [...first, ...last.reverse()]
  const turn = new Uint32Array(count)
  order.forEach((node, index) => (turn[node] = index))
  const rank = new Uint32Array(count)
  const next = (node: number) =>
    out[node]!.map((index) => links[index]!.target).filter(
      (target) => turn[target]! > turn[node]!
    )
  for (const node of order)
    for (const target of next(node))
      rank[target] = Math.max(rank[target]!, rank[node]! + 1)
  const end = largest(rank)
  if (align !== 'start')
    for (const node of order.reverse()) {
      const targets = next(node)
      if (targets.length === 0) {
        // A node without any edge has nothing to wait for.
        if (into[node]!.length > 0) rank[node] = end
      } else if (align === 'end')
        rank[node] = targets.reduce(
          (least, target) => Math.min(least, rank[target]! - 1),
          end
        )
    }
  return rank
}

/** Gives every band its place at both bars, so that none cross there. */
function stackEnds<E>(
  ahead: readonly Flow<E>[],
  back: readonly Flow<E>[],
  passages: ReadonlyMap<Link<E>, readonly number[]>,
  across: Float64Array,
  size: Float64Array
): void {
  type End = { flow: Flow<E>; at: number }
  const collect = (
    nodeOf: (link: Link<E>) => number,
    nextOf: (link: Link<E>) => number,
    side: 'leaves' | 'arrives'
  ) => {
    const ends = new Map<number, End[]>()
    const push = (flow: Flow<E>, at: number) => {
      const node = nodeOf(flow.link)
      const known = ends.get(node)
      if (known) known.push({ flow, at })
      else ends.set(node, [{ flow, at }])
    }
    for (const flow of ahead) push(flow, across[nextOf(flow.link)]!)
    // The outer lanes start above the inner ones.
    back.forEach((flow, lane) => push(flow, Number.MAX_VALUE / (lane + 1)))
    for (const [node, list] of ends) {
      let offset = -size[node]! / 2
      for (const { flow } of list.sort((a, b) => sortEnds(a, b))) {
        flow[side] = offset + flow.width / 2
        offset += flow.width
      }
    }
  }
  const sortEnds = (a: End, b: End) => {
    const ahead = Number(a.flow.span <= 0) - Number(b.flow.span <= 0)
    return ahead || (a.flow.span <= 0 ? b.at - a.at : a.at - b.at)
  }
  collect(
    ({ source }) => source,
    (link) => passages.get(link)?.[0] ?? link.target,
    'leaves'
  )
  collect(
    ({ target }) => target,
    (link) => passages.get(link)?.at(-1) ?? link.source,
    'arrives'
  )
}

/** Moves the bars, in their order, so that the bands run as level as possible. */
function straighten<E>(
  ahead: readonly Flow<E>[],
  {
    members,
    size,
    passages
  }: Pick<ReturnType<typeof addPassages<E>>, 'members' | 'size' | 'passages'>,
  across: Float64Array,
  space: number
): void {
  /** For each node, how far a neighbor wants to have it from itself. */
  interface Pull {
    readonly node: number
    readonly shift: number
    readonly weight: number
  }
  const before = Array.from(size, (): Pull[] => [])
  const after = Array.from(size, (): Pull[] => [])
  for (const { link, width, leaves, arrives } of ahead) {
    const way = [link.source, ...(passages.get(link) ?? []), link.target]
    const weight = width || 0.01
    for (let step = 1; step < way.length; step++) {
      const from = way[step - 1]!
      const to = way[step]!
      const shift =
        (step === 1 ? leaves : 0) - (step === way.length - 1 ? arrives : 0)
      before[to]!.push({ node: from, shift, weight })
      after[from]!.push({ node: to, shift: -shift, weight })
    }
  }
  const rows = members.map((row) =>
    [...row].sort((a, b) => across[a]! - across[b]!)
  )
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const down = sweep % 2 === 0
    // At first, each sweep looks one way, so that changes travel far.
    const both = sweep >= SWEEPS / 2
    for (const row of down ? rows : [...rows].reverse()) {
      const weights: number[] = []
      const goals = row.map((node) => {
        let sum = 0
        let total = 0
        const pulls = [
          ...(both || down ? before[node]! : []),
          ...(both || !down ? after[node]! : [])
        ]
        for (const { node: other, shift, weight } of pulls) {
          sum += (across[other]! + shift) * weight
          total += weight
        }
        weights.push(total || 0.01)
        return total > 0 ? sum / total : across[node]!
      })
      slide(row, goals, size, space, across, weights)
    }
  }
}

const CURVE_STEPS = 8
const CORNER_STEPS = 4

/** The middle line of a band as short pieces, for labels and plain lines. */
function middleLine(
  line: readonly (readonly [number, number])[],
  turnRadius: number
): (readonly [number, number])[] {
  const result: (readonly [number, number])[] = [line[0]!]
  for (let index = 1; index < line.length; index++) {
    const [x0, y0] = line[index - 1]!
    const [x1, y1] = line[index]!
    if (x0 === x1) {
      // Out to the side where the line was going, and back.
      const side = Math.sign(x0 - line[index - 2]![0]) || 1
      const way = Math.sign(y1 - y0)
      const radius = Math.min(turnRadius, Math.abs(y1 - y0) / 2)
      for (let step = 1; step <= CORNER_STEPS; step++) {
        const angle = (Math.PI / 2) * (step / CORNER_STEPS)
        result.push([
          x0 + side * radius * Math.sin(angle),
          y0 + way * radius * (1 - Math.cos(angle))
        ])
      }
      for (let step = 0; step <= CORNER_STEPS; step++) {
        const angle = (Math.PI / 2) * (step / CORNER_STEPS)
        result.push([
          x0 + side * radius * Math.cos(angle),
          y1 - way * radius * (1 - Math.sin(angle))
        ])
      }
      continue
    }
    const steps = Math.abs(y1 - y0) < 1e-6 ? 1 : CURVE_STEPS
    for (let step = 1; step <= steps; step++) {
      const t = step / steps
      const bent = t * t * (3 - 2 * t)
      // The curve that a band has, with its handles halfway.
      const along = 1.5 * t * (1 - t) + t * t * t
      result.push([
        steps === 1 ? x1 : x0 + (x1 - x0) * along,
        y0 + (y1 - y0) * bent
      ])
    }
  }
  return result
}
