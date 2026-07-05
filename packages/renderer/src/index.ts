import { corePackageName, type PackageInfo } from '@graphora/core'

export const rendererPackageName = '@graphora/renderer'

export const rendererPackageInfo: PackageInfo = {
  name: rendererPackageName,
  area: 'renderer'
}

export const rendererPackageDependencies = [corePackageName] as const

export {
  DEFAULT_VIEWPORT_PADDING,
  DEFAULT_VIEWPORT_STATE,
  clampViewportZoom,
  clampZoom,
  createViewport,
  fitBounds,
  panBy,
  screenToWorld,
  setViewport,
  worldToScreen,
  zoomAt
} from './viewport.js'

export type {
  FitBoundsOptions,
  ScreenPoint,
  ViewportChangeReason,
  ViewportChangedEvent,
  ViewportEvent,
  ViewportEventBase,
  ViewportFitEvent,
  ViewportPadding,
  ViewportPaddingInput,
  ViewportPannedEvent,
  ViewportPartial,
  ViewportSize,
  ViewportState,
  ViewportZoomedEvent,
  WorldPoint
} from './viewport.js'
