/**
 * Density overview for zoomed-out dense graphs.
 *
 * @packageDocumentation
 * @experimental
 */
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const layerDensityPackageName = '@graphspotlight/layer-density'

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
