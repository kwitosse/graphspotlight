import type { GraphNode, Point } from '@graphspotlight/core'

import {
  arrangement,
  axes,
  gap,
  oneOf,
  readField,
  readNumbers,
  type LayoutRegion,
  type NodeField,
  type RegionLayout
} from './arrange.js'
import type { LaneAxis, LaneTable, TableLane } from './lane-table.js'
import { flowRanks, placeInBands, routeThroughRanks } from './ranks.js'

type LaneValue = string | number | null | undefined

export interface LaneTableLayoutOptions<N = unknown> {
  /** The rows and columns, from `createLaneTable()`. */
  readonly table: LaneTable
  /** The row of each node. Leave it out for a table with columns only. */
  readonly row?: NodeField<N, LaneValue>
  /** The column of each node. Leave it out for a table with rows only. */
  readonly column?: NodeField<N, LaneValue>
  /**
   * A number for each node that orders the nodes inside a cell. Without it, the
   * edges decide.
   */
  readonly step?: NodeField<N, number>
  /** The way the edges run. Default `'LR'`, or `'TB'` for columns only. */
  readonly direction?: 'LR' | 'TB'
  /** Smallest space between two nodes. Default 20. */
  readonly nodeGap?: number
  /** Space between two steps. Default 72. */
  readonly stepGap?: number
  /** Space between the border of a lane and its nodes. Default 20. */
  readonly lanePadding?: number
  /** Width of the titles beside the rows. Default 112. */
  readonly rowHeaderSize?: number
  /** Height of the titles above the columns. Default 36. */
  readonly columnHeaderSize?: number
  /**
   * The top left corner. It stays in place when lanes change. Default
   * `{ x: 0, y: 0 }`.
   */
  readonly origin?: Point
}

interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A row or column in the picture, with its header. */
export interface PlacedLane extends Box {
  readonly axis: LaneAxis
  readonly id: string | number
  readonly title: string
  readonly header: Box
  /** The smallest size that its nodes and its header allow. */
  readonly minSize: number
  /** False for a lane that is only in the data of the nodes. */
  readonly isDeclared: boolean
}

export interface LaneTableGeometry extends Box {
  readonly rows: readonly PlacedLane[]
  readonly columns: readonly PlacedLane[]
}

/** A layout that places nodes in the cells of a table. */
export interface LaneTableLayout<N = unknown, E = unknown> extends RegionLayout<
  N,
  E
> {
  readonly table: LaneTable
  readonly row: NodeField<N, LaneValue> | undefined
  readonly column: NodeField<N, LaneValue> | undefined
  /** Where the lanes are since the last run. Null before the first run. */
  getGeometry(): LaneTableGeometry | null
}

/** No lane gets smaller, so that its header stays easy to read and to grab. */
const MIN_LANE = 36
/** Of a lane without nodes, until someone chooses another size. */
const EMPTY_LANE = 80

interface Lanes {
  readonly lanes: readonly (TableLane & { readonly isDeclared: boolean })[]
  /** The lane of each node. */
  readonly of: readonly number[]
}

/** Declared lanes first, then those that only the data has. */
function readLanes<N>(
  nodes: readonly GraphNode<N>[],
  field: NodeField<N, LaneValue> | undefined,
  declared: readonly TableLane[]
): Lanes {
  if (field === undefined)
    return { lanes: [], of: new Array<number>(nodes.length).fill(0) }
  const lanes = declared.map((lane) => ({ ...lane, isDeclared: true }))
  const at = new Map(lanes.map(({ id }, index) => [String(id), index]))
  // A node without a value gets a lane without a title at the very end.
  const values = readField(nodes, field).map((value) => value ?? '')
  for (const id of new Set([...values.filter((value) => value !== ''), '']))
    if (!at.has(String(id)) && values.includes(id)) {
      at.set(String(id), lanes.length)
      lanes.push({ id, isDeclared: false })
    }
  return { lanes, of: values.map((value) => at.get(String(value))!) }
}

/**
 * Creates a layout for a table of lanes that people can change: rows, columns or
 * both, with titles. Edges run through the cells. Lanes without nodes stay
 * visible, and sizes that someone chose are kept.
 */
export function createLaneTableLayout<N = unknown, E = unknown>(
  options: LaneTableLayoutOptions<N>
): LaneTableLayout<N, E> {
  const { table, row, column, step } = options
  if (typeof table?.getState !== 'function')
    throw new TypeError('table must come from createLaneTable().')
  if (row === undefined && column === undefined)
    throw new TypeError('A lane table needs row, column or both.')
  const direction = options.direction ?? (row === undefined ? 'TB' : 'LR')
  oneOf(direction, ['LR', 'TB'], 'direction')
  const nodeGap = gap(options.nodeGap ?? 20, 'nodeGap')
  const stepGap = gap(options.stepGap ?? 72, 'stepGap')
  const lanePadding = gap(options.lanePadding ?? 20, 'lanePadding')
  const rowHeader = gap(options.rowHeaderSize ?? 112, 'rowHeaderSize')
  const columnHeader = gap(options.columnHeaderSize ?? 36, 'columnHeaderSize')
  const origin = Object.freeze({ x: 0, y: 0, ...options.origin })
  const isLR = direction === 'LR'
  let geometry: LaneTableGeometry | null = null

  const layout = arrangement<N, E>(
    {
      name: 'lane table',
      options: { center: origin },
      routes: true,
      keepsOrigin: true,
      placesNothing: true
    },
    (draft) => {
      const { nodes, links } = draft
      const axis = axes(draft, direction)
      const state = table.getState()
      const rows = readLanes(nodes, row, state.rows)
      const columns = readLanes(nodes, column, state.columns)
      const [along, across] = isLR ? [columns, rows] : [rows, columns]

      // Edges between two lanes say nothing about the order inside a lane.
      const steps =
        step === undefined
          ? flowRanks({
              ...draft,
              links: links.filter(
                ({ source, target }) => along.of[source] === along.of[target]
              )
            }).rank
          : readNumbers(nodes, step, 'step')
      const rankOf = new Array<number>(nodes.length).fill(0)
      const members: number[][] = []
      const ranksOf = (along.lanes.length ? along.lanes : [null]).map(
        (_, lane) => {
          const first = members.length
          const rankAt = new Map<number, number>()
          const inside = nodes
            .map((_, node) => node)
            .filter((node) => along.of[node] === lane)
            .sort((a, b) => steps[a]! - steps[b]! || a - b)
          for (const node of inside) {
            const value = steps[node]!
            if (!rankAt.has(value)) {
              rankAt.set(value, members.length)
              members.push([])
            }
            rankOf[node] = rankAt.get(value)!
            members[rankOf[node]!]!.push(node)
          }
          return { first, end: members.length }
        }
      )

      const sizeOf = (lane: TableLane | undefined, content: number) => {
        const minSize = Math.max(MIN_LANE, content)
        const free = content > 0 ? minSize : EMPTY_LANE
        return { minSize, size: Math.max(minSize, lane?.size ?? free) }
      }
      const headerAlong = isLR
        ? row === undefined
          ? 0
          : rowHeader
        : column === undefined
          ? 0
          : columnHeader
      const headerAcross = isLR
        ? column === undefined
          ? 0
          : columnHeader
        : row === undefined
          ? 0
          : rowHeader

      // Across the edges, a lane is as deep as its fullest step.
      const bands = placeInBands(
        members,
        links,
        axis.acrossSize,
        nodeGap,
        across.of,
        Math.max(1, across.lanes.length)
      )
      const used = new Set(across.of)
      let end = headerAcross
      const acrossSpans = Array.from(bands.depth, (depth, index) => {
        const { size, minSize } = sizeOf(
          across.lanes[index],
          // An edge alone can pass through a lane without nodes.
          used.has(index) || depth > 0 ? depth + lanePadding * 2 : 0
        )
        const start = end
        end += size
        return { start, size, minSize }
      })
      const place = bands.spread(
        acrossSpans.map(({ start, size }) => start + size / 2)
      )
      const acrossEnd = end

      // Along the edges, the steps of a lane stand in its middle.
      const centers: { start: number; center: number; length: number }[] = []
      // Edges need the same room between two lanes as between two steps.
      const padding = Math.max(lanePadding, stepGap / 2)
      end = headerAlong
      const alongSpans = ranksOf.map(({ first, end: last }, index) => {
        const lengths = members
          .slice(first, last)
          .map((rank) =>
            rank.reduce(
              (most, node) => Math.max(most, axis.alongSize[node]!),
              0
            )
          )
        const content =
          lengths.reduce((sum, length) => sum + length, 0) +
          stepGap * Math.max(0, lengths.length - 1)
        const { size, minSize } = sizeOf(
          along.lanes[index],
          lengths.length > 0 ? content + padding * 2 : 0
        )
        const start = end
        let at = start + (size - content) / 2
        for (const length of lengths) {
          centers.push({ start: at, center: at + length / 2, length })
          at += length + stepGap
        }
        end += size
        return { start, size, minSize }
      })
      const alongEnd = end

      nodes.forEach((_, node) =>
        axis.put(node, centers[rankOf[node]!]!.center, place[node]!)
      )
      routeThroughRanks(
        draft,
        rankOf,
        centers,
        place,
        bands.passages,
        axis,
        stepGap
      )

      const width = isLR ? alongEnd : acrossEnd
      const height = isLR ? acrossEnd : alongEnd
      const box = (x: number, y: number, w: number, h: number): Box =>
        Object.freeze({
          x: x + origin.x,
          y: y + origin.y,
          width: w,
          height: h
        })
      const lanesOf = (
        name: LaneAxis,
        { lanes }: Lanes,
        spans: typeof alongSpans
      ): readonly PlacedLane[] =>
        Object.freeze(
          lanes.map(({ id, title, isDeclared }, index) => {
            const { start, size, minSize } = spans[index]!
            const isRow = name === 'row'
            draft.region({
              id: String(id),
              depth: 0,
              x: isRow ? 0 : start,
              y: isRow ? start : 0,
              width: isRow ? width : size,
              height: isRow ? size : height
            })
            return Object.freeze({
              axis: name,
              id,
              title: title ?? String(id),
              ...(isRow
                ? box(0, start, width, size)
                : box(start, 0, size, height)),
              header: isRow
                ? box(0, start, rowHeader, size)
                : box(start, 0, size, columnHeader),
              minSize,
              isDeclared
            })
          })
        )
      geometry = Object.freeze({
        ...box(0, 0, width, height),
        rows: lanesOf('row', rows, isLR ? acrossSpans : alongSpans),
        columns: lanesOf('column', columns, isLR ? alongSpans : acrossSpans)
      })
    }
  )
  return Object.freeze({
    ...layout,
    // The table changes, so two layouts are never known to be the same.
    configurationKey: undefined,
    table,
    row,
    column,
    getGeometry: () => geometry,
    getRegions: (): readonly LayoutRegion[] => layout.getRegions()
  })
}
