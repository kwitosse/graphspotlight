/** Rows lie below each other, columns next to each other. */
export type LaneAxis = 'row' | 'column'

/** A row or a column of a table. */
export interface TableLane {
  /** The value that its nodes have in their data. */
  readonly id: string | number
  /** Shown in its header. Default is the ID. */
  readonly title?: string
  /**
   * The height of a row or the width of a column that someone chose. A lane
   * still grows when its nodes need more room.
   */
  readonly size?: number
}

/** Plain data that an app can save as JSON. */
export interface LaneTableState {
  /** From top to bottom. */
  readonly rows?: readonly TableLane[]
  /** From left to right. */
  readonly columns?: readonly TableLane[]
}

/** The rows and columns of a table that people can change. */
export interface LaneTable {
  getState(): Required<LaneTableState>
  /** Replaces all lanes. Without lane editing, run the layout afterwards. */
  setState(state: LaneTableState): void
  subscribe(listener: (state: Required<LaneTableState>) => void): () => void
}

function copyLanes(
  lanes: readonly TableLane[] = [],
  name: string
): readonly TableLane[] {
  const seen = new Set<string>()
  return Object.freeze(
    lanes.map(({ id, title, size }) => {
      if (typeof id !== 'string' && !Number.isFinite(id))
        throw new TypeError(
          `The ID of a lane in ${name} must be a text or a number.`
        )
      if (seen.has(String(id)))
        throw new Error(`${name} contain the lane ${String(id)} twice.`)
      seen.add(String(id))
      if (size !== undefined && !(Number.isFinite(size) && size >= 0))
        throw new RangeError(
          `The size of the lane ${String(id)} must be a number of at least 0.`
        )
      return Object.freeze({
        id,
        ...(title !== undefined && { title: String(title) }),
        ...(size !== undefined && { size })
      })
    })
  )
}

const copyState = ({ rows, columns }: LaneTableState) =>
  Object.freeze({
    rows: copyLanes(rows, 'rows'),
    columns: copyLanes(columns, 'columns')
  })

/**
 * Holds the order, titles and chosen sizes of the rows and columns of
 * `createLaneTableLayout()`. Create it once and keep it.
 */
export function createLaneTable(state: LaneTableState = {}): LaneTable {
  let current = copyState(state)
  const listeners = new Set<(state: Required<LaneTableState>) => void>()
  return Object.freeze({
    getState: () => current,
    setState(next: LaneTableState) {
      if (next === current) return
      current = copyState(next)
      for (const listener of [...listeners]) listener(current)
    },
    subscribe(listener: (state: Required<LaneTableState>) => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    }
  })
}
