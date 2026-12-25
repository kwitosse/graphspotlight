import {
  FLOW_DIRECTIONS,
  arrangement,
  axes,
  gap,
  groupNodes,
  oneOf,
  type ArrangementOptions,
  type NodeField,
  type RegionLayout
} from './arrange.js'
import type { TreeLayoutDirection } from '../tree.js'
import {
  addPassages,
  placeInRanks,
  rankCenters,
  routeThroughRanks
} from './ranks.js'

export interface ColumnsLayoutOptions<N = unknown> extends ArrangementOptions {
  /** Nodes with the same value share a column. */
  readonly column: NodeField<N, string | number | null | undefined>
  /** Columns from first to last. Others follow as they appear in the data. */
  readonly columnOrder?: readonly (string | number)[]
  /** `'LR'` (default) and `'RL'` give columns, `'TB'` and `'BT'` rows. */
  readonly direction?: TreeLayoutDirection
  /** Space between two columns. Default 140. */
  readonly columnGap?: number
}

/**
 * Creates a layout with one column for each kind of node, such as users, roles
 * and permissions. It orders the nodes so that few edges cross. `getRegions()`
 * returns the columns.
 */
export function createColumnsLayout<N = unknown, E = unknown>(
  options: ColumnsLayoutOptions<N>
): RegionLayout<N, E> {
  const { column, columnOrder, direction = 'LR' } = options
  const nodeGap = options.nodeGap ?? 24
  const columnGap = gap(options.columnGap ?? 140, 'columnGap')
  oneOf(direction, FLOW_DIRECTIONS, 'direction')
  return arrangement({ name: 'columns', options, routes: true }, (draft) => {
    const axis = axes(draft, direction)
    const columns = groupNodes(draft.nodes, column, columnOrder)
    const wide = addPassages(columns.members, draft.links, axis.acrossSize)
    const across = placeInRanks(wide.members, wide.links, wide.size, nodeGap)
    const centers = rankCenters(columns.members, axis.alongSize, columnGap)
    let from = Infinity
    let to = -Infinity
    draft.nodes.forEach((_, node) => {
      axis.put(node, centers[columns.of[node]!]!.center, across[node]!)
      from = Math.min(from, across[node]! - axis.acrossSize[node]! / 2)
      to = Math.max(to, across[node]! + axis.acrossSize[node]! / 2)
    })
    const margin = Math.min(columnGap / 4, 24)
    columns.ids.forEach((id, index) => {
      const { start, length } = centers[index]!
      draft.region({
        id,
        ...axis.box(
          start - margin,
          from - margin,
          length + margin * 2,
          to - from + margin * 2
        ),
        depth: 0
      })
    })
    routeThroughRanks(
      draft,
      columns.of,
      centers,
      across,
      wide.passages,
      axis,
      columnGap
    )
  })
}
