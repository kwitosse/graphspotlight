import type { GraphId } from '@graphspotlight/core'
import type {
  RenderNode,
  RenderSnapshot,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'

/** @experimental */
export interface DensityGridOptions<NodeData = unknown> {
  /** Target cell edge in CSS pixels; snapped to a power-of-two world size. Default 24. */
  readonly cellSize?: number
  /** Optional nonnegative weight per node (default 1). */
  readonly weight?: (node: RenderNode<NodeData>) => number
  /** Hard cap on occupied cells; extra nodes coarsen the grid. Default 20,000. */
  readonly maxCells?: number
}

/** @experimental */
export interface DensityCellBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** @experimental */
export interface DensityCell {
  readonly column: number
  readonly row: number
  /** Sum of node weights in this cell. */
  readonly value: number
  /** Source node ids in snapshot order: the cell's members for drill-down. */
  readonly nodeIds: readonly GraphId[]
  /** World-space cell rectangle. */
  readonly bounds: DensityCellBounds
}

/**
 * Derived, presentation-only aggregation of visible nodes into world cells.
 *
 * @experimental
 */
export interface DensityGrid {
  readonly worldCellSize: number
  readonly cells: readonly DensityCell[]
  readonly maxValue: number
  readonly nodeCount: number
}

const DEFAULT_CELL_SIZE = 24
const DEFAULT_MAX_CELLS = 20_000

/**
 * Bin visible nodes into a world-aligned grid. The world cell size is a power
 * of two derived from the zoom, so panning never changes the binning and the
 * same snapshot always yields the same cells (deterministic, no sampling).
 *
 * @experimental
 */
export function computeDensityGrid<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  options: DensityGridOptions<NodeData> = {}
): DensityGrid {
  const cellSize = options.cellSize ?? DEFAULT_CELL_SIZE
  const maxCells = options.maxCells ?? DEFAULT_MAX_CELLS
  if (!Number.isFinite(cellSize) || cellSize <= 0)
    throw new RangeError('Density cellSize must be finite and positive.')
  if (!Number.isInteger(maxCells) || maxCells < 1)
    throw new RangeError('Density maxCells must be a positive integer.')
  const zoom = snapshot.viewport.zoom
  let size = 2 ** Math.round(Math.log2(cellSize / zoom))
  let grid = bin(snapshot, size, options.weight)
  while (grid.cells.length > maxCells) {
    size *= 2
    grid = bin(snapshot, size, options.weight)
  }
  return grid
}

function bin<NodeData>(
  snapshot: RenderSnapshot<NodeData, unknown>,
  size: number,
  weight: DensityGridOptions<NodeData>['weight']
): DensityGrid {
  const cells = new Map<
    string,
    { column: number; row: number; value: number; nodeIds: GraphId[] }
  >()
  let maxValue = 0
  let nodeCount = 0
  for (const node of snapshot.nodes) {
    if (!node.style.visible || node.style.opacity <= 0) continue
    const value = weight ? weight(node) : 1
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError('Density weights must be finite and nonnegative.')
    const column = Math.floor(node.position.x / size)
    const row = Math.floor(node.position.y / size)
    const key = `${column}:${row}`
    let cell = cells.get(key)
    if (!cell) {
      cell = { column, row, value: 0, nodeIds: [] }
      cells.set(key, cell)
    }
    cell.value += value
    cell.nodeIds.push(node.id)
    maxValue = Math.max(maxValue, cell.value)
    nodeCount++
  }
  return Object.freeze({
    worldCellSize: size,
    maxValue,
    nodeCount,
    cells: Object.freeze(
      [...cells.values()]
        .sort((a, b) => a.row - b.row || a.column - b.column)
        .map((cell) =>
          Object.freeze({
            column: cell.column,
            row: cell.row,
            value: cell.value,
            nodeIds: Object.freeze(cell.nodeIds),
            bounds: Object.freeze({
              minX: cell.column * size,
              minY: cell.row * size,
              maxX: (cell.column + 1) * size,
              maxY: (cell.row + 1) * size
            })
          })
        )
    )
  })
}

/**
 * The occupied cell under a screen point, or null.
 *
 * @experimental
 */
export function densityCellAt(
  grid: DensityGrid,
  viewport: ViewportState,
  point: ScreenPoint
): DensityCell | null {
  const x = (point.x - viewport.width / 2) / viewport.zoom + viewport.center.x
  const y = (point.y - viewport.height / 2) / viewport.zoom + viewport.center.y
  const column = Math.floor(x / grid.worldCellSize)
  const row = Math.floor(y / grid.worldCellSize)
  return (
    grid.cells.find((cell) => cell.column === column && cell.row === row) ??
    null
  )
}

/** @experimental */
export interface DensityPaintOptions {
  /** Low and high colors of the ramp, as [r, g, b]. */
  readonly ramp?: readonly [readonly number[], readonly number[]]
  readonly opacity?: number
}

const DEFAULT_RAMP: readonly [readonly number[], readonly number[]] = [
  [125, 211, 252],
  [30, 64, 175]
]

/**
 * Paint occupied cells in screen CSS pixels with a square-root ramp.
 *
 * @experimental
 */
export function paintDensityGrid(
  context: CanvasRenderingContext2D,
  grid: DensityGrid,
  viewport: ViewportState,
  options: DensityPaintOptions = {}
): number {
  if (grid.maxValue <= 0) return 0
  const [low, high] = options.ramp ?? DEFAULT_RAMP
  const opacity = options.opacity ?? 0.55
  const size = grid.worldCellSize * viewport.zoom
  const offsetX = viewport.width / 2 - viewport.center.x * viewport.zoom
  const offsetY = viewport.height / 2 - viewport.center.y * viewport.zoom
  let painted = 0
  for (const cell of grid.cells) {
    const x = cell.bounds.minX * viewport.zoom + offsetX
    const y = cell.bounds.minY * viewport.zoom + offsetY
    if (
      x + size < 0 ||
      y + size < 0 ||
      x > viewport.width ||
      y > viewport.height
    )
      continue
    const t = Math.sqrt(cell.value / grid.maxValue)
    const channel = (index: number) =>
      Math.round(low[index]! + (high[index]! - low[index]!) * t)
    context.fillStyle = `rgba(${channel(0)}, ${channel(1)}, ${channel(2)}, ${opacity * (0.35 + 0.65 * t)})`
    context.fillRect(x, y, size, size)
    painted++
  }
  return painted
}
