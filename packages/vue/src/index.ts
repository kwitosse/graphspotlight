/**
 * Vue 3 graph component and composables.
 *
 * @packageDocumentation
 * @experimental
 */
import { corePackageName, type PackageInfo } from '@graphspotlight/core'
import { enginePackageName } from '@graphspotlight/engine'
import { interactionsPackageName } from '@graphspotlight/interactions'
import { layoutsPackageName } from '@graphspotlight/layouts/runtime'
import { rendererPackageName } from '@graphspotlight/renderer'

export {
  Graph,
  resolveInteractionOptions,
  type GraphCanvasClickEvent,
  type GraphCenterOptions,
  type GraphContextMenuEvent,
  type GraphEdgeClickEvent,
  type GraphExpose,
  type GraphHoverTarget,
  type GraphInstance,
  type GraphInteractionOptions,
  type GraphLongPressEvent,
  type GraphNodeClickEvent,
  type GraphNodeDoubleClickEvent,
  type GraphNodeDragEvent,
  type GraphPointerEventBase,
  type GraphRendererFactory,
  type GraphSelectionInput,
  type GraphSelectionState,
  type GraphUpdatePolicy
} from './graph.js'
export {
  useGraphExtension,
  useGraphSelector,
  type GraphExtensionOptions,
  type GraphSelectorOptions
} from './composables.js'
// Types that the props use, so that an app needs no second import.
export type { GraphId, RawGraph, RawGraphInput } from '@graphspotlight/core'
export type {
  GraphEngineFitOptions,
  GraphEngineLayoutOptions,
  GraphStyleRules,
  GraphViewFilter,
  GraphViewGroup
} from '@graphspotlight/engine'
export type {
  GraphTooltipContent,
  GraphTooltipItem,
  HighlightNeighborsTrigger,
  HighlightStateInput,
  NeighborhoodHighlightMode,
  SelectionState
} from '@graphspotlight/interactions'
export type {
  GraphImageExport,
  GraphImageExportOptions,
  RenderThemeInput
} from '@graphspotlight/renderer'
export {
  GraphControls,
  GraphMinimap,
  GraphPanel,
  GraphTimeline
} from './controls.js'
export type { GraphPanelPosition, GraphTimelineExpose } from './controls.js'
export {
  GraphContextMenu,
  GraphDetails,
  GraphFilter,
  GraphSearch
} from './explore.js'
export type { GraphFilterExpose, GraphSearchExpose } from './explore.js'
export type {
  GraphFilterFacet,
  GraphFilterHidden,
  GraphItem,
  GraphMenuEntry,
  GraphMenuItem,
  GraphMenuTarget
} from '@graphspotlight/engine'
export type {
  GraphItemTime,
  GraphTime,
  GraphTimeSpan
} from '@graphspotlight/engine'
export { useGraphView } from './view.js'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const vuePackageName = '@graphspotlight/vue'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const vuePackageInfo: PackageInfo = {
  name: vuePackageName,
  area: 'vue'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const vuePackageDependencies = [
  corePackageName,
  enginePackageName,
  rendererPackageName,
  layoutsPackageName,
  interactionsPackageName
] as const
