/**
 * Helpers that the framework bindings and the DOM input share. They can change in any
 * release and are not part of the public API.
 *
 * @packageDocumentation
 * @internal
 */

export {
  handleGraphPointerDown,
  handleGraphWheel,
  isGraphWheelTarget
} from './dom.js'
export {
  createGraphSourceUpdates,
  type GraphSourceUpdateHost,
  type GraphSourceUpdateOptions,
  type GraphSourceUpdateResult,
  type GraphSourceUpdates
} from './graph-source-updates.js'
export {
  createGraphHoverEffects,
  loadGraphHoverDetails,
  type GraphHoverEffectHost,
  type GraphHoverEffectHooks,
  type GraphHoverEffectOptions,
  type GraphHoverEffects,
  type GraphTooltipLook
} from './hover-effects.js'
export { updateHover } from './hover.js'
export { isGraphKeyTarget } from './input-target.js'
export {
  attachSharedScroll,
  graphTouchAction,
  loadSharedScroll
} from './shared-scroll.js'
export { sameLabelHit } from './label-hit.js'

// Also in the root entry. The packages that every graph loads take them from
// here: esbuild and the Angular CLI put each module that the first chunk can
// reach into it, and the root entry reaches the modules that load on demand.
export {
  clickEventFromPick,
  contextMenuEventFromPick
} from './pointer-events.js'
export {
  createHoverState,
  hoverTargetFromPick,
  updateHoverFromPick
} from './hover.js'
export {
  createHighlightState,
  highlightToInteractionRenderState
} from './highlight.js'
export {
  createSelectionState,
  clearSelection,
  selectionToInteractionRenderState
} from './selection.js'
export {
  attachGraphInput,
  isGraphInputTarget,
  isGraphGestureEscape
} from './dom.js'
export { attachGraphResultList } from './result-list.js'
export {
  createGraphInputController,
  DEFAULT_INPUT_POLICY,
  loadRegionGesture,
  prepareInput
} from './pointer-controller.js'
export {
  createLongPressEvent,
  createGraphInputEvents,
  resolveGraphInputPolicy
} from './input-events.js'
export { createGraphExploration } from './companion-source.js'
export { attachGraphCompanion } from './companion.js'
export { attachGraphItemList } from './item-list.js'
