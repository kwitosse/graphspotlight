import {
  arrangement,
  gap,
  groupNodes,
  readNumbers,
  type ArrangementOptions,
  type NodeField,
  type RegionLayout
} from './arrange.js'

export interface TimelineLayoutOptions<N = unknown> extends ArrangementOptions {
  /** A date, a date text such as `'2026-05-01'`, or a number. */
  readonly time: NodeField<N, Date | string | number>
  /** Nodes with the same value share a lane. Default: one lane for all. */
  readonly lane?: NodeField<N, string | number | null | undefined>
  /** Lanes from first to last. Others follow as they appear in the data. */
  readonly laneOrder?: readonly (string | number)[]
  /** Distance between the first and the last moment. Default: from the data. */
  readonly width?: number
  /** Space inside a lane, above and below its nodes. Default 20. */
  readonly lanePadding?: number
}

export interface TimelineLayout<N = unknown, E = unknown> extends RegionLayout<
  N,
  E
> {
  /** Where a moment is on the x axis, for tick marks. Null before the first run. */
  positionOf(time: Date | string | number): number | null
}

/**
 * Creates a layout with time from left to right. A node is always exactly at
 * its moment. Nodes that would overlap move to another row. `getRegions()`
 * returns the lanes.
 */
export function createTimelineLayout<N = unknown, E = unknown>(
  options: TimelineLayoutOptions<N>
): TimelineLayout<N, E> {
  const { time, lane, laneOrder } = options
  const nodeGap = options.nodeGap ?? 16
  const padding = gap(options.lanePadding ?? 20, 'lanePadding')
  if (options.width !== undefined) gap(options.width, 'width')
  const centerX = options.center?.x ?? 0
  let scale: ((time: number) => number) | null = null
  const layout = arrangement<N, E>(
    { name: 'timeline', options, keepsOrigin: true },
    (draft) => {
      const { nodes, width, height } = draft
      const times = readNumbers(nodes, time, 'time', toTime)
      let first = Infinity
      let last = -Infinity
      let room = 0
      times.forEach((value, node) => {
        first = Math.min(first, value)
        last = Math.max(last, value)
        room += width[node]! + nodeGap
      })
      // About four rows in all, when the moments are spread evenly.
      const length = options.width ?? Math.max(640, room / 4)
      const span = last - first
      const at = (value: number) =>
        span === 0 ? 0 : ((value - first) / span - 0.5) * length
      scale = (value) => at(value) + centerX

      const lanes = lane
        ? groupNodes(nodes, lane, laneOrder)
        : { ids: [''], members: [nodes.map((_, node) => node)] }
      let left = Infinity
      let right = -Infinity
      let top = 0
      const boxes = lanes.members.map((members, index) => {
        const start = top
        top += padding
        const rows: { end: number; height: number; nodes: number[] }[] = []
        const inOrder = [...members].sort(
          (a, b) => times[a]! - times[b]! || a - b
        )
        for (const node of inOrder) {
          const middle = at(times[node]!)
          const begin = middle - width[node]! / 2
          let row = rows.find(({ end }) => end + nodeGap <= begin)
          if (!row) rows.push((row = { end: 0, height: 0, nodes: [] }))
          row.end = begin + width[node]!
          row.height = Math.max(row.height, height[node]!)
          row.nodes.push(node)
          draft.x[node] = middle
          left = Math.min(left, begin)
          right = Math.max(right, row.end)
        }
        rows.forEach((row, line) => {
          if (line > 0) top += nodeGap
          for (const node of row.nodes) draft.y[node] = top + row.height / 2
          top += row.height
        })
        top += padding
        return { id: lanes.ids[index]!, y: start, height: top - start }
      })
      const middle = top / 2
      nodes.forEach((_, node) => (draft.y[node]! -= middle))
      if (lane)
        for (const box of boxes)
          draft.region({
            ...box,
            x: left - padding,
            y: box.y - middle,
            width: right - left + padding * 2,
            depth: 0
          })
    }
  )
  return Object.freeze({
    ...layout,
    positionOf(value: Date | string | number) {
      const moment = toTime(value)
      return scale && Number.isFinite(moment) ? scale(moment) : null
    }
  })
}

function toTime(value: unknown): number {
  if (typeof value === 'number') return value
  if (value instanceof Date) return value.getTime()
  return typeof value === 'string' ? Date.parse(value) : NaN
}
