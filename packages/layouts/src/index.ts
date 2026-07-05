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

export type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
