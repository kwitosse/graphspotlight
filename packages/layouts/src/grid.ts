import type { Point } from '@graphspotlight/core'

import type {
  GraphLayout,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { MEASURED_NODE_GAP, placeMeasuredNodes } from './measured-nodes.js'
import {
  boundsFromPoints,
  clonePoint,
  freezeLayoutResult,
  validateFiniteNumber,
  validateInteger,
  validatePoint
} from './utils.js'

export const DEFAULT_GRID_LAYOUT_CELL_WIDTH = 120
export const DEFAULT_GRID_LAYOUT_CELL_HEIGHT = 96

export interface GridLayoutOptions {
  readonly columns?: number
  /**
   * Distance between the centers of two columns. Default 120. With measured
   * nodes, a column gets wider when one of its nodes needs more room.
   */
  readonly cellWidth?: number
  /**
   * Distance between the centers of two rows. Default 96. With measured nodes, a
   * row gets higher when one of its nodes needs more room.
   */
  readonly cellHeight?: number
  readonly center?: Point
}

export interface ResolvedGridLayoutOptions {
  readonly columns: number | null
  readonly cellWidth: number
  readonly cellHeight: number
  readonly center: Point
}

export class GridLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'grid'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    measuresNodes: true
  })

  readonly options: ResolvedGridLayoutOptions

  constructor(options: GridLayoutOptions = {}) {
    this.options = normalizeGridLayoutOptions(options)
  }

  get configurationKey(): string {
    return JSON.stringify(this.options)
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    const result = this.placePoints(snapshot)
    return context?.geometry === undefined
      ? result
      : this.fitCells(snapshot, result, context.geometry)
  }

  /** Widens the columns and rows that are too small for a measured node. */
  private fitCells(
    snapshot: LayoutInput<NodeData, EdgeData>,
    points: LayoutResult,
    geometry: LayoutGeometrySnapshot
  ): LayoutResult {
    return placeMeasuredNodes(
      snapshot,
      points,
      geometry,
      'Grid layout',
      (nodes) => {
        const columns =
          nodes.length < 2
            ? 1
            : (this.options.columns ?? Math.ceil(Math.sqrt(nodes.length)))
        const rows = Math.ceil(nodes.length / columns)
        const usedColumns = Math.min(columns, nodes.length)
        const widths = new Array<number>(usedColumns).fill(
          this.options.cellWidth
        )
        const heights = new Array<number>(rows).fill(this.options.cellHeight)
        nodes.forEach(({ width, height }, index) => {
          const column = index % columns
          const row = Math.floor(index / columns)
          widths[column] = Math.max(widths[column], width + MEASURED_NODE_GAP)
          heights[row] = Math.max(heights[row], height + MEASURED_NODE_GAP)
        })
        const { center, cellWidth } = this.options
        const x = cellCenters(
          widths,
          center.x,
          // Empty columns count as well, so that the grid stays where it is.
          (columns - usedColumns) * cellWidth
        )
        const y = cellCenters(heights, center.y, 0)
        return nodes.map((_node, index) => ({
          x: x[index % columns],
          y: y[Math.floor(index / columns)]
        }))
      }
    )
  }

  private placePoints(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
    const nodes = snapshot.nodes

    if (nodes.length === 0) {
      return freezeLayoutResult([], null)
    }

    if (nodes.length === 1) {
      const node = nodes[0]

      return freezeLayoutResult(
        [
          {
            id: node.id,
            key: node.key,
            position: clonePoint(this.options.center)
          }
        ],
        boundsFromPoints([this.options.center])
      )
    }

    const columns = this.options.columns ?? Math.ceil(Math.sqrt(nodes.length))
    const rows = Math.ceil(nodes.length / columns)
    const positions = nodes.map((node, index): LayoutNodePosition => {
      const column = index % columns
      const row = Math.floor(index / columns)

      return {
        id: node.id,
        key: node.key,
        position: {
          x:
            this.options.center.x +
            (column - (columns - 1) / 2) * this.options.cellWidth,
          y:
            this.options.center.y +
            (row - (rows - 1) / 2) * this.options.cellHeight
        }
      }
    })

    return freezeLayoutResult(
      positions,
      boundsFromPoints(positions.map((position) => position.position))
    )
  }
}

/**
 * Creates a layout that places nodes in rows and columns. With measured nodes,
 * for example from `measureNodes`, the cells grow so that no nodes overlap.
 */
export function createGridLayout<NodeData = unknown, EdgeData = unknown>(
  options: GridLayoutOptions = {}
): GridLayout<NodeData, EdgeData> {
  return new GridLayout<NodeData, EdgeData>(options)
}

function cellCenters(
  sizes: readonly number[],
  center: number,
  emptySpace: number
): number[] {
  let edge =
    center - (sizes.reduce((sum, size) => sum + size, 0) + emptySpace) / 2
  return sizes.map((size) => {
    edge += size
    return edge - size / 2
  })
}

function normalizeGridLayoutOptions(
  options: GridLayoutOptions
): ResolvedGridLayoutOptions {
  const columns = options.columns ?? null
  const cellWidth = options.cellWidth ?? DEFAULT_GRID_LAYOUT_CELL_WIDTH
  const cellHeight = options.cellHeight ?? DEFAULT_GRID_LAYOUT_CELL_HEIGHT
  const center = options.center ?? { x: 0, y: 0 }

  if (columns !== null) {
    validateInteger(columns, 'Grid layout columns')

    if (columns < 1) {
      throw new RangeError('Grid layout columns must be greater than 0.')
    }
  }

  validateFiniteNumber(cellWidth, 'Grid layout cell width')
  validateFiniteNumber(cellHeight, 'Grid layout cell height')
  validatePoint(center, 'Grid layout center')

  if (cellWidth <= 0) {
    throw new RangeError('Grid layout cell width must be greater than 0.')
  }

  if (cellHeight <= 0) {
    throw new RangeError('Grid layout cell height must be greater than 0.')
  }

  return Object.freeze({
    columns,
    cellWidth,
    cellHeight,
    center: clonePoint(center)
  })
}
