import type { Point } from '@graphspotlight/core'

import { createLayoutAbortError } from '../abort-error.js'
import type { ResolvedObstacleRouterOptions } from '../obstacle-router-options.js'
import {
  BoxIndex,
  simplifyRoute,
  type RoutingBox,
  type RoutingBudget
} from '../routing-grid.js'
import type { SeparableRoute } from '../routing-lanes.js'
import type { RouteJob } from '../routing-job.js'
import {
  createRouteJob,
  createRoutingBox,
  createRoutingBudget,
  limitsFor,
  pairOf,
  readRoutedEdge,
  routeJobs
} from '../routing-search.js'
import type { Draft } from './arrange.js'
import type { CellLink } from './cells.js'
import {
  levelsOf,
  middleOf,
  NO_PADDING,
  type Item,
  type Level,
  type Part
} from './orthogonal-levels.js'

/**
 * A right-angled way for each link. It goes around all nodes, and around the
 * groups that hold none of its two ends.
 */
export async function routeLevels(
  levels: readonly Level[],
  draft: Draft<unknown, unknown>,
  options: ResolvedObstacleRouterOptions,
  signal: AbortSignal | undefined
): Promise<readonly (readonly Point[])[]> {
  const { nodes, links, boxes } = draft
  const homes: Level[] = []
  for (const level of levels)
    for (const { node } of level.items) if (node >= 0) homes[node] = level
  const boxOf = ({ node, level, x, y, width, height }: Item): RoutingBox => {
    const { size, padding } =
      node < 0 ? { size: { width, height }, padding: NO_PADDING } : boxes[node]!
    return createRoutingBox(
      {
        // Keys of nodes never start with a space.
        key: node < 0 ? ` ${levels.indexOf(level!)}` : nodes[node]!.key,
        position: {
          x: x + (padding.left - padding.right) / 2,
          y: y + (padding.top - padding.bottom) / 2
        },
        size,
        padding
      },
      options.clearance
    )
  }
  const siblings = new Map<string, string[]>()
  /** Links with the same groups around their ends have the same obstacles. */
  const batches = new Map<
    string,
    { open: Set<Level>; depth: number; links: number[] }
  >()
  links.forEach(({ source, target, edge }, index) => {
    const pair = pairOf(edge)
    const keys = siblings.get(pair)
    if (keys) keys.push(edge.key)
    else siblings.set(pair, [edge.key])
    const open = new Set([
      ...levelsOf(homes[source]!),
      ...levelsOf(homes[target]!)
    ])
    const key = [...open]
      .map((level) => levels.indexOf(level))
      .sort((a, b) => a - b)
      .join()
    const batch = batches.get(key)
    if (batch) batch.links.push(index)
    else {
      const depth = Math.min(homes[source]!.depth, homes[target]!.depth)
      batches.set(key, { open, depth, links: [index] })
    }
  })
  const budget = createBudget(options, links.length, signal)
  const routes: (readonly Point[])[] = []
  const placed: SeparableRoute[] = []
  // Links inside a group have the fewest ways to go, so they choose first.
  for (const { open, links: members } of [...batches.values()].sort(
    (a, b) => b.depth - a.depth
  )) {
    const obstacles = [...open].flatMap(({ items }) =>
      items.filter(({ level }) => !level || !open.has(level)).map(boxOf)
    )
    const byKey = new Map(obstacles.map((box) => [box.key, box]))
    const jobs = members.map((index): RouteJob & { index: number } => {
      const { edge } = links[index]!
      return {
        ...createRouteJob(
          readRoutedEdge(edge, options),
          byKey.get(edge.sourceKey)!,
          byKey.get(edge.targetKey)!,
          siblings.get(pairOf(edge))!
        ),
        index
      }
    })
    await routeJobs([...jobs], placed, new BoxIndex(obstacles), options, budget)
    for (const { index, edge, source, target, route } of jobs) {
      const points =
        route?.points ??
        // Out of work: at least the angles are right.
        simplifyRoute([
          source.center,
          { x: target.center.x, y: source.center.y },
          target.center
        ])
      routes[index] = points
      placed.push({ ends: edge, points })
    }
  }
  return routes
}

/** A straight piece of an edge. */
interface Piece {
  readonly link: CellLink
  /** Place across the piece, and the stretch along it. */
  readonly at: number
  readonly from: number
  readonly to: number
}

/** How much of each size counts when two pictures of a part are compared. */
const CROSSING_WEIGHT = 2
const SIZE_WEIGHT = 2
/** Width divided by height, close to that of most graph views. */
const ASPECT_RATIO = 1.6

/** Draws one part alone and rates it by crossings, bends and size. */
export async function ratePart(
  { items, links, x, y, box }: Part,
  options: ResolvedObstacleRouterOptions,
  signal: AbortSignal | undefined
): Promise<number> {
  const obstacles = items.map(({ width, height }, index) =>
    createRoutingBox(
      {
        key: String(index),
        position: { x: middleOf(x, index), y: middleOf(y, index) },
        size: { width, height },
        padding: NO_PADDING
      },
      options.clearance
    )
  )
  const jobs = links.map(({ source, target }, index) => {
    const key = String(index)
    const [from, to] = [obstacles[source]!, obstacles[target]!]
    return createRouteJob(
      readRoutedEdge(
        { id: key, key, sourceKey: from.key, targetKey: to.key },
        options
      ),
      from,
      to,
      [key]
    )
  })
  await routeJobs(
    [...jobs],
    [],
    new BoxIndex(obstacles),
    options,
    createBudget(options, links.length, signal)
  )
  let bends = 0
  let edges = 0
  const flat: Piece[] = []
  const upright: Piece[] = []
  for (const [index, { route }] of jobs.entries()) {
    const link = links[index]!
    edges += link.count
    if (!route) continue
    bends += link.count * (route.points.length - 2)
    for (const [at, b] of route.points.slice(1).entries()) {
      const a = route.points[at]!
      if (a.y === b.y)
        flat.push({
          link,
          at: a.y,
          from: Math.min(a.x, b.x),
          to: Math.max(a.x, b.x)
        })
      else
        upright.push({
          link,
          at: a.x,
          from: Math.min(a.y, b.y),
          to: Math.max(a.y, b.y)
        })
    }
  }
  let crossings = 0
  for (const a of flat)
    for (const b of upright)
      if (
        b.at > a.from &&
        b.at < a.to &&
        a.at > b.from &&
        a.at < b.to &&
        !shareBox(a.link, b.link)
      )
        crossings += a.link.count * b.link.count
  // The small numbers keep a perfect 0 from outweighing everything else.
  return (
    CROSSING_WEIGHT * Math.log(crossings + 5) +
    Math.log(bends / edges + 0.1) +
    SIZE_WEIGHT * Math.log(Math.max(box.width / ASPECT_RATIO, box.height))
  )
}

const shareBox = (a: CellLink, b: CellLink) =>
  a.source === b.source ||
  a.source === b.target ||
  a.target === b.source ||
  a.target === b.target

function createBudget(
  options: ResolvedObstacleRouterOptions,
  edges: number,
  signal: AbortSignal | undefined
): RoutingBudget {
  return createRoutingBudget(limitsFor(options, {}, edges), () => {
    if (signal?.aborted)
      throw createLayoutAbortError(
        'The orthogonal layout was cancelled.',
        'superseded'
      )
  })
}
