import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  groupNodes,
  oneOf,
  readNumbers,
  type ArrangementOptions,
  type NodeField,
  type RegionLayout
} from './arrange.js'
import type { TreeLayoutDirection } from '../tree.js'
import {
  flowRanks,
  placeInBands,
  rankCenters,
  routeThroughRanks
} from './ranks.js'

export interface SwimlaneLayoutOptions<N = unknown> extends ArrangementOptions {
  /** Nodes with the same value share a lane. */
  readonly lane: NodeField<N, string | number | null | undefined>
  /** Lanes from first to last. Others follow as they appear in the data. */
  readonly laneOrder?: readonly (string | number)[]
  /** A number for each node, such as a phase. Without it, the edges decide. */
  readonly step?: NodeField<N, number>
  /** The way the process reads. Default `'LR'`, with lanes below each other. */
  readonly direction?: TreeLayoutDirection
  /** Space between two steps. Default 72. */
  readonly stepGap?: number
  /** Space inside a lane, before its first and after its last node. Default 20. */
  readonly lanePadding?: number
}

/**
 * Creates a layout for a process with a lane for each team or system. Steps
 * follow the edges. `getRegions()` returns the lanes.
 */
export function createSwimlaneLayout<N = unknown, E = unknown>(
  options: SwimlaneLayoutOptions<N>
): RegionLayout<N, E> {
  const { lane, laneOrder, step, direction = 'LR' } = options
  const nodeGap = options.nodeGap ?? 20
  const stepGap = gap(options.stepGap ?? 72, 'stepGap')
  const lanePadding = gap(options.lanePadding ?? 20, 'lanePadding')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  return arrangement({ name: 'swimlanes', options, routes: true }, (draft) => {
    const { nodes, links } = draft
    const axis = axes(draft, direction)
    const lanes = groupNodes(nodes, lane, laneOrder)
    const steps =
      step === undefined
        ? flowRanks(draft).rank
        : readNumbers(nodes, step, 'step')
    const ranks = [...new Set(steps)].sort((a, b) => a - b)
    const rankAt = new Map(ranks.map((value, index) => [value, index]))
    const rankOf = Array.from(steps, (value) => rankAt.get(value)!)
    const members = ranks.map((): number[] => [])
    rankOf.forEach((rank, node) => members[rank]!.push(node))

    const bands = placeInBands(
      members,
      links,
      axis.acrossSize,
      nodeGap,
      lanes.of,
      lanes.ids.length
    )
    const top: number[] = []
    let bottom = 0
    const { depth, passages } = bands
    depth.forEach((size) => {
      top.push(bottom)
      bottom += size + lanePadding * 2
    })
    const across = bands.spread(
      top.map((start, index) => start + lanePadding + depth[index]! / 2)
    )
    const centers = rankCenters(members, axis.alongSize, stepGap)
    nodes.forEach((_, node) =>
      axis.put(node, centers[rankOf[node]!]!.center, across[node]!)
    )
    const last = centers[centers.length - 1]!
    // The name of a lane stands above its first node when lanes are columns.
    const upright = direction === 'TB' || direction === 'BT'
    const margin = Math.max(stepGap / 2, upright ? 30 : 0)
    lanes.ids.forEach((id, index) =>
      draft.region({
        id,
        ...axis.box(
          -margin,
          top[index]!,
          last.start + last.length + margin * 2,
          depth[index]! + lanePadding * 2
        ),
        depth: 0
      })
    )
    routeThroughRanks(draft, rankOf, centers, across, passages, axis, stepGap)
  })
}
