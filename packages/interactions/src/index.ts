import { corePackageName, type PackageInfo } from '@graphspotlight/core'
import { rendererPackageName } from '@graphspotlight/renderer'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const interactionsPackageName = '@graphspotlight/interactions'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const interactionsPackageInfo: PackageInfo = {
  name: interactionsPackageName,
  area: 'interactions'
}

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const interactionsPackageDependencies = [
  corePackageName,
  rendererPackageName
] as const

export {
  isClickWithinDragThreshold,
  clickEventFromPick,
  contextMenuEventFromPick,
  tooltipEventFromPick
} from './pointer-events.js'
export type {
  GraphClickEvent,
  GraphContextMenuEvent,
  GraphTooltipEvent,
  ContextMenuTrigger,
  TooltipTrigger,
  ClickEventBase,
  ContextMenuOptions,
  ContextMenuEventBase,
  TooltipOptions,
  TooltipEventBase,
  NodeClickEvent,
  EdgeClickEvent,
  CanvasClickEvent,
  NodeContextMenuEvent,
  EdgeContextMenuEvent,
  CanvasContextMenuEvent,
  NodeTooltipEvent,
  EdgeTooltipEvent,
  CanvasTooltipEvent
} from './pointer-events.js'

export {
  DEFAULT_NODE_DRAG_STATE,
  startNodeDrag,
  updateNodeDrag,
  endNodeDrag,
  cancelNodeDrag,
  applyNodeDragPosition,
  dragToInteractionRenderState
} from './node-drag.js'
export type {
  DragPointerId,
  NodeDragState,
  NodeDragStartInput,
  NodeDragUpdateInput,
  NodeDragEndInput,
  NodeDragStateUpdate
} from './node-drag.js'

export {
  DEFAULT_HOVER_STATE,
  createHoverState,
  hoverTargetFromPick,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  updateHover,
  updateHoverFromPick,
  clearHover
} from './hover.js'
export type { HoverState, HoverTarget, HoverStateUpdate } from './hover.js'

export {
  createHighlightState,
  replaceHighlight,
  clearHighlight,
  highlightExplicitTargets,
  highlightNeighborhood,
  highlightToInteractionRenderState
} from './highlight.js'
export type {
  HighlightSource,
  HighlightState,
  HighlightStateInput,
  NeighborhoodHighlightMode,
  NeighborhoodHighlightInput
} from './highlight.js'

export {
  DEFAULT_LASSO_STATE,
  startLasso,
  updateLasso,
  endLasso,
  cancelLasso,
  nodeIdsInLasso,
  applyLassoSelection
} from './lasso.js'
export type {
  LassoPointerId,
  LassoMode,
  LassoSelectionMode,
  LassoState,
  LassoStartInput,
  LassoUpdateInput,
  LassoEndInput,
  LassoStateUpdate,
  LassoSelectableNode,
  LassoSelectionOptions
} from './lasso.js'

export {
  DEFAULT_SELECTION_STATE,
  createSelectionState,
  selectItem,
  deselectItem,
  toggleSelection,
  replaceSelection,
  clearSelection,
  selectionToInteractionRenderState
} from './selection.js'
export type {
  SelectionState,
  SelectionStateInput,
  SelectionTarget,
  SelectionStateUpdate
} from './selection.js'

export {
  DEFAULT_PAN_STATE,
  startPan,
  updatePan,
  endPan,
  cancelPan,
  zoomViewportByWheel,
  fitViewportToBounds,
  fitViewportToNode,
  focusViewportOnNode,
  focusViewportOnNodes
} from './pan-zoom.js'
export type {
  PanPointerId,
  PanState,
  PanStartInput,
  PanUpdateInput,
  PanEndInput,
  PanStateUpdate,
  ViewportControlUpdate,
  WheelZoomInput,
  FitNodeInput
} from './pan-zoom.js'

export {
  attachGraphInput,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  handleGraphPointerDown,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  handleGraphWheel
} from './dom.js'
export type { GraphDomInputHandle, GraphDomInputOptions } from './dom.js'
export {
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  createGraphHoverEffects,
  defaultGraphTooltip,
  placeGraphTooltip,
  styleGraphTooltip
} from './hover-effects.js'
export type {
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphHoverEffectHost,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphHoverEffectHooks,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphHoverEffectOptions,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphHoverEffects,
  GraphTooltipContent,
  GraphTooltipItem,
  HighlightNeighborsTrigger
} from './hover-effects.js'
export {
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  createGraphSourceUpdates
} from './graph-source-updates.js'
export type {
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphSourceUpdateHost,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphSourceUpdateOptions,
  GraphSourceUpdatePolicy,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphSourceUpdateResult,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  GraphSourceUpdates
} from './graph-source-updates.js'
export { attachGraphResultList } from './result-list.js'
export type {
  GraphResultListRow,
  GraphResultListState,
  GraphResultListOptions,
  GraphResultListHandle
} from './result-list.js'
export {
  isGraphInputTarget,
  isGraphWheelTarget,
  isGraphGestureEscape
} from './dom.js'
export {
  resolveRegionSelectionPolicy,
  queryRegionSelection,
  applyRegionSelection,
  RegionSelectionError
} from './region-selection.js'
export { createGraphRegionOverlay } from './region-overlay.js'
export type { GraphRegionOverlay } from './region-overlay.js'
export type {
  RegionSelectionPolicy,
  RegionNodeMatch,
  ResolvedRegionSelectionPolicy,
  RegionSelectionOperation,
  RegionSelectionHits,
  GraphRegionEvent
} from './region-selection.js'
export { createGraphInputController } from './pointer-controller.js'
export type {
  GraphInputPolicy,
  GraphPointerInput,
  GraphInputController,
  GraphInputControllerOptions,
  GraphInputDragEvent,
  GraphInputDragLifecycleEvent,
  GraphInputPanLifecycleEvent,
  GraphInputDoubleClickZoomEvent,
  GraphNodeDoubleClickEvent
} from './pointer-controller.js'
export type { GraphInputHost } from './dom.js'
export {
  createGraphInputEvents,
  resolveGraphInputPolicy
} from './input-events.js'
export type {
  GraphCanvasClickEvent,
  GraphContextMenuRequest,
  GraphEdgeClickEvent,
  GraphInputEventListeners,
  GraphNodeClickEvent,
  GraphNodeDragEvent,
  GraphPointerEventBase
} from './input-events.js'

export {
  createFocusState,
  clearFocus,
  reconcileFocus,
  moveFocus,
  focusToInteractionRenderState,
  matchKeyboardShortcut,
  DEFAULT_GRAPH_SHORTCUTS
} from './keyboard.js'
export type {
  FocusTarget,
  GraphKeyboardCommand,
  KeyboardInput,
  KeyboardShortcut,
  KeyboardMatchOptions
} from './keyboard.js'

export { searchGraph } from './exploration.js'
export { createGraphExploration } from './companion-source.js'
export type {
  ExplorationTarget,
  GraphSearchOptions,
  GraphSearchResult,
  ExplorationHost,
  ExplorationItem,
  ExplorationState,
  GraphExplorationOptions,
  GraphExploration
} from './exploration.js'
export { attachGraphCompanion } from './companion.js'
export { attachGraphAnnotationEditor } from './annotation-editor.js'
export type { GraphAnnotationEditorOptions } from './annotation-editor.js'
export {
  attachGraphItemList,
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  isGraphKeyTarget
} from './item-list.js'
export type {
  GraphItemListBindings,
  GraphItemListHandle,
  GraphItemListHost,
  GraphItemListOptions,
  GraphListItem
} from './item-list.js'
export {
  /** @deprecated Moved to `@graphspotlight/interactions/internal`. */
  sameLabelHit
} from './label-hit.js'
