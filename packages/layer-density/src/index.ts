/**
 * Density overview for zoomed-out dense graphs, and areas where a value is high.
 *
 * @packageDocumentation
 * @experimental
 */

export { computeDensityGrid, densityCellAt, paintDensityGrid } from './grid.js'
export type {
  DensityCell,
  DensityCellBounds,
  DensityGrid,
  DensityGridOptions,
  DensityPaintOptions
} from './grid.js'
export { createDensityOverview } from './layer.js'
export type {
  DensityOverview,
  DensityOverviewOptions,
  DensityOverviewState
} from './layer.js'
export { createHeatLayer } from './heat.js'
export type { HeatLayerOptions } from './heat.js'
