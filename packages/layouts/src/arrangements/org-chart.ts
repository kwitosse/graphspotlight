import type { Point } from '@graphspotlight/core'

import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  oneOf,
  readField,
  type DirectLayout,
  type NodeField
} from './arrange.js'
import { growForest, type TreeArrangementOptions } from './forest.js'
import type { TreeLayoutDirection } from '../tree.js'

/**
 * How the reports of one manager stand: side by side, below each other, or in
 * two columns with the line between them.
 */
export type TeamPlacement = 'row' | 'stacked' | 'columns'

export interface OrgChartLayoutOptions<
  N = unknown
> extends TreeArrangementOptions<N> {
  /**
   * Marks assistants with `true`. They stand beside the line between their
   * manager and the team.
   */
  readonly assistant?: NodeField<N, boolean | null | undefined>
  /**
   * How teams stand. `'auto'` (default) places managers side by side. Teams in
   * which nobody leads others stand below each other, and with more than five
   * people in two columns.
   */
  readonly placement?: TeamPlacement | 'auto'
  /** Another placement for the team of this node. Nodes without one follow `placement`. */
  readonly placementOf?: NodeField<N, TeamPlacement | 'auto' | null | undefined>
  /** The way from a manager to the team. Default `'TB'`. */
  readonly direction?: TreeLayoutDirection
  /** Space between a manager and a team. Default 48. */
  readonly levelGap?: number
  /** How far people below each other move away from their line. Default 32. */
  readonly indent?: number
}

const PLACEMENTS = ['auto', 'row', 'stacked', 'columns'] as const
/** A longer team without managers gets a second column. */
const LONGEST_STACK = 5

/**
 * Creates an organization chart: assistants beside the line, managers side by
 * side, and compact teams. Each branch can have its own placement.
 */
export function createOrgChartLayout<N = unknown, E = unknown>(
  options: OrgChartLayoutOptions<N> = {}
): DirectLayout<N, E> {
  const { assistant, placement = 'auto', placementOf } = options
  const { direction = 'TB', nodeGap = 16 } = options
  const levelGap = gap(options.levelGap ?? 48, 'levelGap')
  const indent = gap(options.indent ?? 32, 'indent')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  oneOf(placement, PLACEMENTS, 'placement')
  return arrangement({ name: 'org-chart', options, routes: true }, (draft) => {
    const { nodes } = draft
    const { children, roots, order, parent, treeLinks } = growForest(
      draft,
      options
    )
    const { alongSize, acrossSize, put, point } = axes(draft, direction)
    const helps = readMarks(assistant)
    const chosen = readPlacements()

    // A block is a node with everyone below it. It reaches from `before` to
    // `after` beside the middle of its node, and `deep` from its top.
    const count = nodes.length
    const before = Float64Array.from(acrossSize, (size) => size / 2)
    const after = before.slice()
    const deep = Float64Array.from(alongSize)
    // Where the middle and the top of a node are, seen from its manager.
    const across = new Float64Array(count)
    const along = new Float64Array(count)
    /** Where the edge to a node bends, seen from the middle of its manager. */
    const bends = new Map<number, (from: number, to: number) => Point[]>()

    for (let at = order.length - 1; at >= 0; at--) arrangeTeam(order[at]!)

    let start = 0
    for (const root of roots) {
      across[root] = start + before[root]!
      start = across[root]! + after[root]! + nodeGap * 3
    }
    for (const node of order) {
      const manager = parent[node]!
      if (manager >= 0) {
        across[node]! += across[manager]!
        along[node]! += along[manager]!
      }
      put(node, along[node]! + alongSize[node]! / 2, across[node]!)
    }
    for (const link of treeLinks) {
      const down = parent[link.target] === link.source
      const [manager, node] = down
        ? [link.source, link.target]
        : [link.target, link.source]
      const middle = (of: number) => along[of]! + alongSize[of]! / 2
      const end = (of: number) => point(middle(of), across[of]!)
      const between = bends.get(node)!(middle(manager), middle(node)).map(
        (bend) => point(bend.y, bend.x + across[manager]!)
      )
      if (between.length === 0) continue
      const points = [end(manager), ...between, end(node)]
      draft.route(link, down ? points : points.reverse())
    }

    function arrangeTeam(node: number) {
      const helpers = children[node]!.filter((child) => helps[child])
      const team = children[node]!.filter((child) => !helps[child])
      let top = alongSize[node]!
      if (helpers.length > 0)
        top = besideLine(node, helpers, top + levelGap / 2) + levelGap
      if (team.length === 0) {
        if (helpers.length > 0) deep[node] = top - levelGap
        return
      }
      const own = chosen[node] ?? placement
      const leads = team.some((child) => children[child]!.length > 0)
      const way =
        own !== 'auto'
          ? own
          : leads
            ? 'row'
            : team.length > LONGEST_STACK
              ? 'columns'
              : 'stacked'
      const assisted = helpers.length > 0
      if (way === 'row')
        deep[node] = sideBySide(node, team, assisted ? top : top + levelGap)
      else if (way === 'columns')
        deep[node] = besideLine(node, team, assisted ? top : top + nodeGap)
      else
        deep[node] = belowEachOther(
          node,
          team,
          assisted ? top : top + nodeGap,
          assisted ? top - levelGap / 2 : undefined
        )
    }

    /** Grows the block of a manager by a block that already has its place. */
    function cover(node: number, child: number) {
      before[node] = Math.max(before[node]!, before[child]! - across[child]!)
      after[node] = Math.max(after[node]!, after[child]! + across[child]!)
    }

    function sideBySide(node: number, team: readonly number[], top: number) {
      let left = 0
      for (const child of team) {
        across[child] = left + before[child]!
        left = across[child]! + after[child]! + nodeGap
      }
      const center = (across[team[0]!]! + across[team[team.length - 1]!]!) / 2
      // A straight line looks better than one with a tiny step.
      const close = team.find(
        (child) => Math.abs(across[child]! - center) < indent
      )
      const middle = close === undefined ? center : across[close]!
      let bottom = top
      for (const child of team) {
        const aside = (across[child]! -= middle)
        along[child] = top
        bottom = Math.max(bottom, top + deep[child]!)
        cover(node, child)
        const line = top - levelGap / 2
        bends.set(child, (from) =>
          Math.abs(aside) < 1e-6
            ? []
            : [
                { x: 0, y: line + from - alongSize[node]! / 2 },
                { x: aside, y: line + from - alongSize[node]! / 2 }
              ]
        )
      }
      return bottom
    }

    /** Pairs to the left and right of the line down from the manager. */
    function besideLine(node: number, team: readonly number[], top: number) {
      let bottom = top
      for (let at = 0; at < team.length; at += 2) {
        const pair = team.slice(at, at + 2)
        const start = at === 0 ? top : bottom + nodeGap
        // Both edges leave the line at the same point.
        const middle = Math.max(...pair.map((child) => alongSize[child]! / 2))
        pair.forEach((child, side) => {
          across[child] =
            side === 0
              ? -indent / 2 - after[child]!
              : indent / 2 + before[child]!
          along[child] = start + middle - alongSize[child]! / 2
          bottom = Math.max(bottom, along[child]! + deep[child]!)
          cover(node, child)
          bends.set(child, (_, to) => [{ x: 0, y: to }])
        })
      }
      return bottom
    }

    /** One column, with its line near the edge of the manager. */
    function belowEachOther(
      node: number,
      team: readonly number[],
      top: number,
      turn: number | undefined
    ) {
      const edge = -acrossSize[node]! / 2
      const line = edge + Math.min(acrossSize[node]!, indent) / 2
      let bottom = top - nodeGap
      for (const child of team) {
        across[child] = edge + indent + before[child]!
        along[child] = bottom + nodeGap
        bottom = along[child]! + deep[child]!
        cover(node, child)
        bends.set(child, (from, to) => [
          ...(turn === undefined
            ? [{ x: line, y: from }]
            : [
                // Past the assistants first.
                { x: 0, y: turn + from - alongSize[node]! / 2 },
                { x: line, y: turn + from - alongSize[node]! / 2 }
              ]),
          { x: line, y: to }
        ])
      }
      return bottom
    }

    function readMarks(field: typeof assistant): boolean[] {
      if (field === undefined) return []
      return readField(nodes, field).map((value: unknown, node) => {
        if (value == null || typeof value === 'boolean') return value === true
        throw new TypeError(
          `assistant of node ${String(nodes[node]!.id)} must be true or false: ${String(value)}.`
        )
      })
    }

    function readPlacements() {
      if (placementOf === undefined) return []
      return readField(nodes, placementOf).map((value, node) =>
        value == null
          ? undefined
          : oneOf(
              value,
              PLACEMENTS,
              `placement of node ${String(nodes[node]!.id)}`
            )
      )
    }
  })
}
