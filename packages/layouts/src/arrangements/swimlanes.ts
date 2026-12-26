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
  addPassages,
  flowRanks,
  placeInRanks,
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

    const wide = addPassages(members, links, axis.acrossSize, lanes.of)
    const band = wide.band!
    const order = placeInRanks(
      wide.members,
      wide.links,
      wide.size,
      nodeGap,
      band
    )
    // Every lane is as deep as its fullest step.
    const depth = new Float64Array(lanes.ids.length)
    const cells = wide.members.map((row) => {
      const cell = lanes.ids.map((): number[] => [])
      for (const node of [...row].sort((a, b) => order[a]! - order[b]!))
        cell[band[node]!]!.push(node)
      return cell.map((inside, index) => {
        let size = -nodeGap
        for (const node of inside) size += wide.size[node]! + nodeGap
        depth[index] = Math.max(depth[index]!, size)
        return { inside, size }
      })
    })
    const top: number[] = []
    let bottom = 0
    depth.forEach((size) => {
      top.push(bottom)
      bottom += size + lanePadding * 2
    })
    const across = new Float64Array(wide.size.length)
    for (const cell of cells)
      cell.forEach(({ inside, size }, index) => {
        let at = top[index]! + lanePadding + (depth[index]! - size) / 2
        for (const node of inside) {
          across[node] = at + wide.size[node]! / 2
          at += wide.size[node]! + nodeGap
        }
      })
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
    routeThroughRanks(
      draft,
      rankOf,
      centers,
      across,
      wide.passages,
      axis,
      stepGap
    )
  })
}
