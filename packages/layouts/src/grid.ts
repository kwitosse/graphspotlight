import type { Point } from '@graphspotlight/core'

import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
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
  readonly cellWidth?: number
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

  readonly options: ResolvedGridLayoutOptions

  constructor(options: GridLayoutOptions = {}) {
    this.options = normalizeGridLayoutOptions(options)
  }

  get configurationKey(): string {
    return JSON.stringify(this.options)
  }

  run(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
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

/** Creates a layout that places nodes in rows and columns. */
export function createGridLayout<NodeData = unknown, EdgeData = unknown>(
  options: GridLayoutOptions = {}
): GridLayout<NodeData, EdgeData> {
  return new GridLayout<NodeData, EdgeData>(options)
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
