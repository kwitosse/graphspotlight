import type { GraphId } from '@graphspotlight/core'

import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  oneOf,
  type ArrangementOptions,
  type DirectLayout
} from './arrange.js'
import type { TreeLayoutDirection } from '../tree.js'
import {
  addPassages,
  placeInRanks,
  rankCenters,
  routeThroughRanks
} from './ranks.js'

export interface LineageLayoutOptions extends ArrangementOptions {
  /** The node in the middle. */
  readonly focusId: GraphId
  /** The way the edges read. Default `'LR'`. */
  readonly direction?: TreeLayoutDirection
  /** Space between two steps. Default 100. */
  readonly levelGap?: number
}

/**
 * Creates a layout around one node: everything that leads to it on one side,
 * everything that follows from it on the other, step by step. It suits data
 * lineage and the question of what a change affects.
 */
export function createLineageLayout<N = unknown, E = unknown>(
  options: LineageLayoutOptions
): DirectLayout<N, E> {
  const { focusId, direction = 'LR' } = options
  const nodeGap = options.nodeGap ?? 24
  const levelGap = gap(options.levelGap ?? 100, 'levelGap')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  return arrangement({ name: 'lineage', options, routes: true }, (draft) => {
    const { nodes, links } = draft
    const focus = draft.indexOf(focusId)
    if (focus < 0)
      throw new Error(`The focus node ${String(focusId)} is not in the graph.`)
    const next = nodes.map((): number[] => [])
    const previous = nodes.map((): number[] => [])
    for (const { source, target } of links) {
      next[source]!.push(target)
      previous[target]!.push(source)
    }
    const step = new Int32Array(nodes.length)
    const seen = new Uint8Array(nodes.length)
    const spread = (
      start: readonly number[],
      ways: readonly (readonly [readonly number[][], number])[]
    ) => {
      const queue = [...start]
      for (const node of queue)
        for (const [neighbors, by] of ways)
          for (const other of neighbors[node]!) {
            if (seen[other]) continue
            seen[other] = 1
            step[other] = step[node]! + by
            queue.push(other)
          }
    }
    seen[focus] = 1
    spread([focus], [[next, 1]])
    spread([focus], [[previous, -1]])
    // Side branches, such as another input of something that follows.
    const both = [
      [next, 1],
      [previous, -1]
    ] as const
    spread(
      nodes.map((_, node) => node).filter((node) => seen[node]),
      both
    )

    const axis = axes(draft, direction)
    const related = nodes.map((_, node) => node).filter((node) => seen[node])
    // Nodes without any connection to the focus go below the rest.
    const others: number[] = []
    nodes.forEach((_, node) => {
      if (seen[node]) return
      seen[node] = 1
      others.push(node)
      spread([node], both)
    })
    const first = nodes.reduce(
      (least, _, node) => Math.min(least, step[node]!),
      0
    )
    const rankOf = step.map((value) => value - first)
    const count = rankOf.reduce((most, rank) => Math.max(most, rank), 0) + 1
    const main = new Uint8Array(nodes.length)
    for (const node of related) main[node] = 1
    const ranksOf = (wanted: number): number[][] => {
      const members = Array.from({ length: count }, (): number[] => [])
      nodes.forEach((_, node) => {
        if (main[node] === wanted) members[rankOf[node]!]!.push(node)
      })
      return members
    }
    const all = Array.from({ length: count }, (): number[] => [])
    nodes.forEach((_, node) => all[rankOf[node]!]!.push(node))
    const centers = rankCenters(all, axis.alongSize, levelGap)
    let across = new Float64Array(0)
    const passages = new Map<(typeof links)[number], readonly number[]>()
    let bottom = 0
    for (const part of others.length > 0 ? [1, 0] : [1]) {
      const inside = links.filter(({ source }) => main[source] === part)
      // Passages of the second part are numbered after those of the first.
      const size = new Float64Array(Math.max(across.length, nodes.length))
      size.set(axis.acrossSize)
      const wide = addPassages(ranksOf(part), inside, size)
      const placed = placeInRanks(wide.members, wide.links, wide.size, nodeGap)
      let top = Infinity
      let low = -Infinity
      for (const row of wide.members)
        for (const node of row) {
          top = Math.min(top, placed[node]! - wide.size[node]! / 2)
          low = Math.max(low, placed[node]! + wide.size[node]! / 2)
        }
      const move = part === 1 ? 0 : bottom + nodeGap * 3 - top
      const merged = new Float64Array(placed.length)
      merged.set(across)
      for (const row of wide.members)
        for (const node of row) merged[node] = placed[node]! + move
      across = merged
      bottom = low
      for (const [link, chain] of wide.passages) passages.set(link, chain)
    }
    nodes.forEach((_, node) =>
      axis.put(node, centers[rankOf[node]!]!.center, across[node]!)
    )
    routeThroughRanks(draft, rankOf, centers, across, passages, axis, levelGap)
  })
}
