import type {
  CanvasGraphLayer,
  RenderSnapshot,
  ScreenPoint
} from '@graphspotlight/renderer'

import {
  computeDensityGrid,
  densityCellAt,
  paintDensityGrid,
  type DensityCell,
  type DensityGrid,
  type DensityGridOptions,
  type DensityPaintOptions
} from './grid.js'

/** @experimental */
export interface DensityOverviewOptions<NodeData = unknown>
  extends DensityGridOptions<NodeData>, DensityPaintOptions {
  readonly id?: string
  /** Show the overview at or below this zoom. Default 0.75. */
  readonly maxZoom?: number
  /** Show it only when at least this many nodes are visible. Default 500. */
  readonly minNodes?: number
  /** Called when the overview turns on or off, with a readable summary. */
  readonly onChange?: (state: DensityOverviewState) => void
}

/** @experimental */
export interface DensityOverviewState {
  readonly active: boolean
  readonly grid: DensityGrid | null
  /** Text for an aria-live region or legend; marks the view as derived. */
  readonly description: string
}

/** @experimental */
export interface DensityOverview<NodeData = unknown, EdgeData = unknown> {
  /** Register with `renderer.addLayer(overview.layer)` (Canvas renderer). */
  readonly layer: CanvasGraphLayer<NodeData, EdgeData>
  getState(): DensityOverviewState
  /** The derived cell under a screen point while the overview is active. */
  cellAt(point: ScreenPoint): DensityCell | null
}

/**
 * Density overview as an underlay between edges and nodes. It is derived and
 * presentation-only: nodes stay drawn above it and remain pickable, source data
 * and selection are untouched, and cells expose their member ids so apps can
 * drill down explicitly (select members or fit their bounds).
 *
 * @experimental
 */
export function createDensityOverview<NodeData = unknown, EdgeData = unknown>(
  options: DensityOverviewOptions<NodeData> = {}
): DensityOverview<NodeData, EdgeData> {
  const maxZoom = options.maxZoom ?? 0.75
  const minNodes = options.minNodes ?? 500
  if (!Number.isFinite(maxZoom) || maxZoom <= 0)
    throw new RangeError('Density maxZoom must be finite and positive.')
  if (!Number.isInteger(minNodes) || minNodes < 0)
    throw new RangeError('Density minNodes must be a nonnegative integer.')
  let cache: {
    nodes: RenderSnapshot['nodes']
    zoom: number
    grid: DensityGrid
  } | null = null
  let state: DensityOverviewState = inactive()
  let viewport: RenderSnapshot['viewport'] | null = null
  /** The mounted layer's `invalidate`. Exports draw with another one. */
  let mounted: (() => void) | null = null

  const covers = (snapshot: RenderSnapshot<NodeData, EdgeData>) => {
    const visible = snapshot.nodes.reduce(
      (count, node) =>
        node.style.visible && node.style.opacity > 0 ? count + 1 : count,
      0
    )
    return snapshot.viewport.zoom <= maxZoom && visible >= minNodes
  }

  const resolve = (snapshot: RenderSnapshot<NodeData, EdgeData>) => {
    viewport = snapshot.viewport
    if (!covers(snapshot)) {
      publish(inactive())
      return null
    }
    if (
      cache === null ||
      cache.nodes !== (snapshot.nodes as RenderSnapshot['nodes']) ||
      cache.zoom !== snapshot.viewport.zoom
    )
      cache = {
        nodes: snapshot.nodes as RenderSnapshot['nodes'],
        zoom: snapshot.viewport.zoom,
        grid: computeDensityGrid(snapshot, options)
      }
    const grid = cache.grid
    publish({
      active: true,
      grid,
      description:
        `Density overview (derived): ${grid.nodeCount} nodes in ${grid.cells.length} cells, ` +
        `up to ${grid.maxValue} per cell. Nodes stay selectable; zoom in or choose a cell to inspect its members.`
    })
    return grid
  }

  const publish = (next: DensityOverviewState) => {
    const changed =
      next.active !== state.active || (next.active && next.grid !== state.grid)
    state = next
    if (changed) options.onChange?.(state)
  }

  return {
    layer: {
      id: options.id ?? 'density-overview',
      type: 'canvas',
      order: 'underlay',
      coordinates: 'screen',
      mount(layer) {
        mounted = layer.invalidate
        return () => {
          mounted = null
          publish(inactive())
        }
      },
      draw(context, layer) {
        // An export has its own camera. The state belongs to the screen.
        const exporting = mounted !== null && layer.invalidate !== mounted
        const grid = exporting
          ? covers(layer.snapshot)
            ? computeDensityGrid(layer.snapshot, options)
            : null
          : resolve(layer.snapshot)
        if (grid) paintDensityGrid(context, grid, layer.viewport, options)
      }
    },
    getState: () => state,
    cellAt(point) {
      if (!state.active || state.grid === null || viewport === null) return null
      return densityCellAt(state.grid, viewport, point)
    }
  }
}

function inactive(): DensityOverviewState {
  return Object.freeze({
    active: false,
    grid: null,
    description: 'Density overview off: individual nodes are shown.'
  })
}
