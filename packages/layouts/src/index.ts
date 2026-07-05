import { corePackageName, type PackageInfo } from '@graphora/core'

export const layoutsPackageName = '@graphora/layouts'

export const layoutsPackageInfo: PackageInfo = {
  name: layoutsPackageName,
  area: 'layouts'
}

export const layoutsPackageDependencies = [corePackageName] as const

export {
  CircularLayout,
  DEFAULT_CIRCULAR_LAYOUT_RADIUS,
  createCircularLayout
} from './circular.js'

export type {
  CircularLayoutDirection,
  CircularLayoutOptions
} from './circular.js'

export {
  DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH,
  DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH,
  DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS,
  DEFAULT_FORCE_LAYOUT_ITERATIONS,
  DEFAULT_FORCE_LAYOUT_LINK_DISTANCE,
  DEFAULT_FORCE_LAYOUT_SEED,
  ForceLayout,
  createForceLayout
} from './force.js'

export type { ForceLayoutOptions } from './force.js'

export type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
