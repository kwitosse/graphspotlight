import type { GraphId, GraphNode } from '@graphspotlight/core'

import { arrangeByDistance } from '../distance-positions.js'
import { applyClusterForces } from '../flat-forces.js'
import {
  countLinks,
  gap,
  readField,
  steppedArrangement,
  type ArrangementOptions,
  type Draft,
  type NodeField,
  type SteppedLayout
} from './arrange.js'
import {
  applyAxis,
  createAxis,
  keepBefore,
  normalizeLineRules,
  separateByRules,
  type Axis
} from './line-rules.js'

export interface OrganicLayoutOptions<N = unknown> extends ArrangementOptions {
  /** The nodes of each list stand on one horizontal line, in any order. */
  readonly rows?: readonly (readonly GraphId[])[]
  /** The nodes of each list stand on one vertical line, in any order. */
  readonly columns?: readonly (readonly GraphId[])[]
  /** Each node of a list is left of the next one, at any height. */
  readonly leftToRight?: readonly (readonly GraphId[])[]
  /** Each node of a list is above the next one, anywhere to the side. */
  readonly topToBottom?: readonly (readonly GraphId[])[]
  /**
   * Nodes with the same value stay close together, without a box around them.
   * This is a wish: the rules above win, and nodes without a value are free.
   */
  readonly together?: NodeField<N, string | number | null | undefined>
  /** Length of an average edge. Default: from the sizes of the nodes. */
  readonly linkDistance?: number
}

/** The forces have no lengths of their own. They expect links about this long. */
const FORCE_LENGTH = 20
const FREE_ROUNDS = 200
const RULED_ROUNDS = 150
/** Strong enough that parts without links between them stay in one picture. */
const GRAVITY = 2
/** Nodes per chunk of the forces, which decides how often they pause. */
const FORCE_CHUNK = 2048
/** While the forces work, nodes with an order get room for a link between them. */
const RULE_SPACE = 0.7 * FORCE_LENGTH
/** How often the picture is turned, and as often once more mirrored. */
const TURNS = 16
/** So many turned pictures get their rules. The one with fewest crossings wins. */
const TRIALS = 6
/** Comparing more links with each other would take too long. */
const MAX_COMPARED_LINKS = 1000
/** The picture covers at least so many times the area of its nodes. */
const LEAST_ROOM = 6

/** Nodes that belong together. */
interface Groups {
  readonly members: readonly (readonly number[])[]
  /** The group of each node, or -1. */
  readonly of: Int32Array
}
/** Distance from the middle of a group to its nodes at the start, in links. */
const GROUP_REACH = 0.45
/** Radius of the circle that a group should stay in, in links. */
const GROUP_ROOM = 0.5
const GROUP_GAP = 0.5
/** How much longer links between groups are, as a share of both distances. */
const GROUP_LINK = 0.8
/** How strongly links between groups pull. Links inside a group count 1. */
const GROUP_LINK_WEIGHT = 0.5
/** Shares of the way that nodes take in each round. */
const GROUP_PULL = 0.3
const GROUP_INNER_PULL = 0.005
const GROUP_PUSH = 0.5

/**
 * Creates a force layout that follows rules: chosen nodes stand on one line, some
 * nodes are left of or above others, and nodes of one type stay together. The
 * other nodes arrange themselves around them. Without rules, it looks much like
 * the automatic layout.
 *
 * The rules for lines and order always hold, and nodes never overlap. Rules that
 * contradict each other throw an error here. IDs that are not in the graph have
 * no effect.
 */
export function createOrganicLayout<N = unknown, E = unknown>(
  options: OrganicLayoutOptions<N> = {}
): SteppedLayout<N, E> {
  const nodeGap = options.nodeGap ?? 16
  if (options.linkDistance !== undefined)
    gap(options.linkDistance, 'linkDistance')
  const rules = normalizeLineRules(options)
  const hasRules = Object.values(rules).some((lists) => lists.length > 0)
  return steppedArrangement(
    { name: 'organic', options: { ...options, ...rules } },
    function* (draft: Draft<N, E>) {
      const { nodes, boxes, x, y } = draft
      // With the same padding on both sides, the middle of a box is the middle
      // of its node, so nodes with different paddings line up as well.
      const width = Float64Array.from(
        boxes,
        ({ size, padding: { left, right } }) =>
          size.width + 2 * Math.max(left, right)
      )
      const height = Float64Array.from(
        boxes,
        ({ size, padding: { top, bottom } }) =>
          size.height + 2 * Math.max(top, bottom)
      )
      const known = (lists: readonly (readonly GraphId[])[]) =>
        lists.map((ids) =>
          ids.map((id) => draft.indexOf(id)).filter((node) => node >= 0)
        )
      const axisFor = (
        lines: readonly (readonly GraphId[])[],
        sequences: readonly (readonly GraphId[])[],
        sizes: Float64Array
      ): Axis => {
        const lists = known(sequences)
        const axis = createAxis(nodes.length, known(lines), lists)
        for (const list of lists)
          for (const [index, second] of list.slice(1).entries()) {
            const first = list[index]!
            keepBefore(
              axis,
              first,
              second,
              (sizes[first]! + sizes[second]!) / 2 + nodeGap
            )
          }
        return axis
      }
      const across = axisFor(rules.columns, rules.leftToRight, width)
      const down = axisFor(rules.rows, rules.topToBottom, height)
      const groups =
        options.together === undefined
          ? undefined
          : findGroups(nodes, options.together)

      yield* placeByDistance(draft, groups)
      yield* applyForces(draft, groups, FREE_ROUNDS)
      const size = findSize(draft, groups, options, width, height, nodeGap)
      if (hasRules) {
        const keepRules = () => {
          applyAxis(across, x, 1 / size, RULE_SPACE)
          applyAxis(down, y, 1 / size, RULE_SPACE)
        }
        let best: { crossings: number; x: Float64Array; y: Float64Array }
        const pictures = yield* turn(x, y, keepRules)
        const trials = draft.links.length > MAX_COMPARED_LINKS ? 1 : TRIALS
        for (const [index, picture] of pictures.slice(0, trials).entries()) {
          x.set(picture.x)
          y.set(picture.y)
          yield* applyForces(draft, groups, RULED_ROUNDS, keepRules)
          const crossings = trials > 1 ? countCrossings(draft) : 0
          if (index === 0 || crossings < best!.crossings)
            best = { crossings, x: x.slice(), y: y.slice() }
          yield
        }
        x.set(best!.x)
        y.set(best!.y)
      }
      for (let node = 0; node < nodes.length; node++) {
        x[node]! *= size
        y[node]! *= size
      }
      yield* separateByRules(across, down, { x, y, width, height }, nodeGap)
      // A draft holds the middles of nodes with their real padding.
      for (const [node, { padding }] of boxes.entries()) {
        x[node]! += (padding.right - padding.left) / 2
        y[node]! += (padding.bottom - padding.top) / 2
      }
    }
  )
}

function findGroups<N>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, string | number | null | undefined>
): Groups {
  const byValue = new Map<string, number[]>()
  for (const [node, value] of readField(nodes, field).entries()) {
    if (value == null) continue
    const list = byValue.get(String(value))
    if (list) list.push(node)
    else byValue.set(String(value), [node])
  }
  const members = [...byValue.values()].filter((list) => list.length > 1)
  const of = new Int32Array(nodes.length).fill(-1)
  members.forEach((list, group) => list.forEach((node) => (of[node] = group)))
  return { members, of }
}

const isInside = ({ of }: Groups, source: number, target: number) =>
  of[source] === of[target]

/** A start without folds. Each group gets an invisible node in its middle. */
function* placeByDistance(
  { links, x, y }: Draft<unknown, unknown>,
  groups: Groups | undefined
): Generator<void, void> {
  const pairs = links.map(({ source, target }) => [source, target] as const)
  let lengths: Float64Array | undefined
  if (groups) {
    const reach = groups.members.map(
      (nodes) => GROUP_REACH * Math.sqrt(nodes.length)
    )
    const reachOf = (node: number) => reach[groups.of[node]!] ?? 0
    const all = links.map(({ source, target }) =>
      isInside(groups, source, target)
        ? 1
        : 1 + GROUP_LINK * (reachOf(source) + reachOf(target))
    )
    groups.members.forEach((nodes, group) => {
      for (const node of nodes) {
        pairs.push([node, x.length + group])
        all.push(reach[group]!)
      }
    })
    lengths = Float64Array.from(all)
  }
  const points = yield* arrangeByDistance(
    x.length + (groups?.members.length ?? 0),
    pairs,
    FORCE_LENGTH,
    undefined,
    undefined,
    lengths
  )
  for (let node = 0; node < x.length; node++) {
    x[node] = points[node]!.x
    y[node] = points[node]!.y
  }
}

/** Spreads the nodes out, which takes most crossings away. */
function* applyForces(
  draft: Draft<unknown, unknown>,
  groups: Groups | undefined,
  rounds: number,
  keepRules?: () => void
): Generator<void, void> {
  const { links, x, y } = draft
  const steps = applyClusterForces(
    {
      x,
      y,
      // With the number of links itself, links between busy nodes get too long.
      mass: countLinks(draft).map((count) => Math.sqrt(count + 1)),
      radius: new Float64Array(x.length)
    },
    {
      source: Uint32Array.from(links, ({ source }) => source),
      target: Uint32Array.from(links, ({ target }) => target),
      weight: Float64Array.from(links, ({ source, target }) =>
        !groups || isInside(groups, source, target) ? 1 : GROUP_LINK_WEIGHT
      )
    },
    { gravity: GRAVITY, linLog: false, iterations: rounds }
  )
  const stepsPerRound = 2 + Math.ceil(x.length / FORCE_CHUNK)
  for (let step = 1; !steps.next().done; step++) {
    if (step % stepsPerRound === 0) {
      if (groups) gather(groups, x, y)
      keepRules?.()
    }
    yield
  }
}

/** Moves groups apart as a whole, and their nodes to the middle of the group. */
function gather(
  { members, of }: Groups,
  x: Float64Array,
  y: Float64Array
): void {
  const circles = members.map((nodes) => {
    const circle = {
      x: 0,
      y: 0,
      moveX: 0,
      moveY: 0,
      radius: GROUP_ROOM * FORCE_LENGTH * Math.sqrt(nodes.length)
    }
    for (const node of nodes) {
      circle.x += x[node]! / nodes.length
      circle.y += y[node]! / nodes.length
    }
    return circle
  })
  for (const [index, a] of circles.entries())
    for (let other = index + 1; other < circles.length; other++) {
      const b = circles[other]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy) || 1e-9
      const missing = a.radius + b.radius + GROUP_GAP * FORCE_LENGTH - distance
      if (missing <= 0) continue
      const share = (missing * GROUP_PUSH) / 2 / distance
      a.moveX -= dx * share
      a.moveY -= dy * share
      b.moveX += dx * share
      b.moveY += dy * share
    }
  for (let node = 0; node < x.length; node++) {
    const circle = circles[of[node]!]
    if (!circle) continue
    const dx = x[node]! - circle.x
    const dy = y[node]! - circle.y
    const outside = Math.max(0, 1 - circle.radius / (Math.hypot(dx, dy) || 1))
    const share = outside * GROUP_PULL + GROUP_INNER_PULL
    x[node]! += circle.moveX - dx * share
    y[node]! += circle.moveY - dy * share
  }
}

/** How much larger the picture has to be than the forces made it. */
function findSize<N, E>(
  { links, x, y }: Draft<N, E>,
  groups: Groups | undefined,
  { linkDistance }: OrganicLayoutOptions<N>,
  width: Float64Array,
  height: Float64Array,
  nodeGap: number
): number {
  const count = x.length
  let length = 0
  // Groups pull their links together, so those say little about the usual length.
  if (!groups)
    for (const { source, target } of links)
      length +=
        Math.hypot(x[source]! - x[target]!, y[source]! - y[target]!) /
        links.length
  let diagonal = 0
  let room = 0
  let middleX = 0
  let middleY = 0
  for (let node = 0; node < count; node++) {
    diagonal += Math.hypot(width[node]!, height[node]!) / count
    room += (width[node]! + nodeGap) * (height[node]! + nodeGap)
    middleX += x[node]! / count
    middleY += y[node]! / count
  }
  const size = (linkDistance ?? diagonal * 1.5 + 44) / (length || FORCE_LENGTH)
  if (linkDistance !== undefined) return Math.max(size, 1e-3)
  let spread = 0
  for (let node = 0; node < count; node++)
    spread += ((x[node]! - middleX) ** 2 + (y[node]! - middleY) ** 2) / count
  // Nodes that fill a circle evenly spread over half its squared radius.
  const area = 2 * Math.PI * spread
  return area > 0 ? Math.max(size, Math.sqrt((LEAST_ROOM * room) / area)) : size
}

interface Picture {
  readonly x: Float64Array
  readonly y: Float64Array
}

/** Turned and mirrored pictures. First comes the one that rules move the least. */
function* turn(
  x: Float64Array,
  y: Float64Array,
  keepRules: () => void
): Generator<void, readonly Picture[]> {
  const original = { x: x.slice(), y: y.slice() }
  const pictures: (Picture & { readonly moved: number })[] = []
  for (let step = 0; step < TURNS * 2; step++) {
    const angle = (step / TURNS) * 2 * Math.PI
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const mirror = step < TURNS ? 1 : -1
    const turned = {
      x: original.x.map(
        (at, node) => at * cos - original.y[node]! * mirror * sin
      ),
      y: original.x.map(
        (at, node) => at * sin + original.y[node]! * mirror * cos
      )
    }
    x.set(turned.x)
    y.set(turned.y)
    keepRules()
    let moved = 0
    for (let node = 0; node < x.length; node++)
      moved +=
        (x[node]! - turned.x[node]!) ** 2 + (y[node]! - turned.y[node]!) ** 2
    pictures.push({ ...turned, moved })
    yield
  }
  return pictures.sort((a, b) => a.moved - b.moved)
}

function countCrossings({ links, x, y }: Draft<unknown, unknown>): number {
  /** Which side of the line from `a` to `b` a node is on. */
  const side = (a: number, b: number, node: number) =>
    (x[b]! - x[a]!) * (y[node]! - y[a]!) - (y[b]! - y[a]!) * (x[node]! - x[a]!)
  let crossings = 0
  for (const [index, { source: a, target: b }] of links.entries())
    for (let other = index + 1; other < links.length; other++) {
      const { source: c, target: d } = links[other]!
      if (a === c || a === d || b === c || b === d) continue
      if (
        side(a, b, c) * side(a, b, d) < 0 &&
        side(c, d, a) * side(c, d, b) < 0
      )
        crossings++
    }
  return crossings
}
