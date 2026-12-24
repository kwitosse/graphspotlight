import type { EngineState } from './engine-state.js'
import { GraphStyleEvaluationError } from './style-rules.js'
import { assertActive } from './engine-lifecycle-events.js'
import {
  invalidateMotionDetail,
  scheduleRenderIfMounted,
  resizeRenderer
} from './engine-rendering.js'
import {
  type DisplayDetailOptions,
  type ViewportPartial,
  type ViewportState,
  setViewport as updateViewport,
  type ViewportConstraints,
  createViewportConstraints,
  constrainViewportToBounds,
  type WorldRectangle,
  type FitBoundsOptions,
  fitWorldRectangle,
  fitBounds,
  type ViewportSize,
  type RenderLabel
} from '@graphspotlight/renderer'
import {
  normalizeDisplayDetailOptions,
  type SceneExtentItem,
  fitSceneExtents
} from '@graphspotlight/renderer/internal'
import { measureContainer } from './engine-lifecycle.js'
import { invalidateRegion } from './engine-position-work.js'
import type {
  GraphEngineFitOptions,
  GraphEngineLayoutOptions
} from './engine-options.js'
import type { LayoutResult } from '@graphspotlight/layouts'
import {
  createPresentationSnapshot,
  createRenderSnapshot
} from './engine-render-snapshot.js'

export function acquireMotion<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: string
): () => void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style callbacks cannot acquire motion.'
    )
  if (typeof reason !== 'string' || reason.trim().length === 0)
    throw new TypeError('Motion reason must be a nonempty string.')
  const owner = {}
  const wasMoving = runtime.motionOwners.size > 0
  runtime.motionOwners.add(owner)
  try {
    if (!wasMoving) invalidateMotionDetail(runtime)
  } catch (error) {
    // The scheduler can throw before the caller receives its release handle.
    // Roll back only this acquisition: scheduler callbacks can acquire others.
    runtime.motionOwners.delete(owner)
    runtime.renderSnapshotCache = null
    throw error
  }
  return () => {
    if (!runtime.motionOwners.delete(owner) || runtime.destroyed) return
    if (runtime.motionOwners.size === 0) invalidateMotionDetail(runtime)
  }
}

export function setDisplayDetail<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: DisplayDetailOptions
): void {
  assertActive(runtime)
  const config = normalizeDisplayDetailOptions(options)
  runtime.displayDetail = config
  runtime.displayDecision = undefined
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
}

export function setViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportPartial,
  zoomIntent = false
): ViewportState {
  assertActive(runtime)
  const current = runtime.viewport
  const takeover = runtime.layoutCameraTakeover
  let camera: ViewportState | undefined
  if (
    takeover !== null &&
    (zoomIntent ||
      (viewport.zoom !== undefined && viewport.zoom !== current.zoom)) &&
    (viewport.width ?? current.width) === current.width &&
    (viewport.height ?? current.height) === current.height &&
    (viewport.minZoom ?? current.minZoom) === current.minZoom &&
    (viewport.maxZoom ?? current.maxZoom) === current.maxZoom
  ) {
    camera = constrainCamera(runtime, updateViewport(current, viewport))
    takeover(++runtime.viewportGeneration)
  } else {
    runtime.viewportGeneration++
    runtime.animation?.cancel()
  }

  // A camera that the app sets replaces the fit of a layout.
  if (viewport.center !== undefined || viewport.zoom !== undefined)
    runtime.fitWhenSized = null
  const previousViewport = runtime.viewport
  runtime.viewport =
    camera ??
    constrainCamera(runtime, updateViewport(previousViewport, viewport))
  // Return this publication, not a successor installed by external callbacks.
  const publishedViewport = runtime.viewport
  if (!sameRegionViewport(previousViewport, runtime.viewport))
    invalidateRegion(runtime, 'camera-changed')

  if (
    previousViewport.width !== runtime.viewport.width ||
    previousViewport.height !== runtime.viewport.height
  ) {
    runtime.renderer?.resize({
      width: runtime.viewport.width,
      height: runtime.viewport.height
    })
  }

  scheduleRenderIfMounted(runtime, 'viewport')

  return publishedViewport
}

export function setViewportConstraints<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  value: ViewportConstraints | undefined
): ViewportState {
  assertActive(runtime)
  const next =
    value === undefined ? undefined : createViewportConstraints(value)
  const viewport = next
    ? constrainViewportToBounds(runtime.viewport, next.panExtent)
    : runtime.viewport
  const owner = ++runtime.viewportGeneration
  runtime.animation?.cancel()
  assertActive(runtime)
  if (owner !== runtime.viewportGeneration)
    throw new Error('Viewport policy replacement was superseded reentrantly.')
  const previousViewport = runtime.viewport
  runtime.viewportConstraints = next
  runtime.viewport = viewport
  if (!sameRegionViewport(previousViewport, runtime.viewport))
    invalidateRegion(runtime, 'camera-changed')
  scheduleRenderIfMounted(runtime, 'viewport')
  return runtime.viewport
}

export function zoomToRectangle<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  rectangle: WorldRectangle,
  options: FitBoundsOptions = {}
): ViewportState {
  assertActive(runtime)
  return runtime.engine.setZoomViewport(
    fitWorldRectangle(runtime.viewport, rectangle, options)
  )
}

export function fitToView<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphEngineFitOptions = {}
): ViewportState {
  assertActive(runtime)
  validateFitOptions(options)
  const viewport = runtime.engine.setZoomViewport(
    fitViewport(
      runtime,
      runtime.viewport,
      null,
      aboveInset(runtime, runtime.viewport, options)
    )
  )
  runtime.lastFit = { viewport, options, ofLayout: false }
  return viewport
}

/** Keeps the fitted graph clear of a bar at the bottom, if there is room. */
function aboveInset<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  options: GraphEngineFitOptions
): GraphEngineFitOptions {
  if (runtime.bottomInset === 0) return options
  const { padding = 0 } = options
  const sides =
    typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : padding
  const bottom = (sides.bottom ?? 0) + runtime.bottomInset
  return bottom + (sides.top ?? 0) < viewport.height * 0.75
    ? { ...options, padding: { ...sides, bottom } }
    : options
}

/** A layout frames the items of all times. The timeline takes over again. */
function showItemsOfAllTimes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.viewRuntime.hasTimeFilters) runtime.suspendTimeline?.()
}

/** Reserves space at the bottom, and moves a graph that was fitted before. */
export function setBottomInset<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  inset: number
): void {
  if (runtime.destroyed || runtime.bottomInset === inset) return
  runtime.bottomInset = inset
  const { lastFit, viewport } = runtime
  if (!lastFit || !sameRegionViewport(lastFit.viewport, viewport)) return
  if (lastFit.ofLayout) showItemsOfAllTimes(runtime)
  fitToView(runtime, lastFit.options)
  runtime.lastFit = { ...runtime.lastFit!, ofLayout: lastFit.ofLayout }
}

export function getFitViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphEngineFitOptions = {}
): ViewportState {
  assertActive(runtime)
  validateFitOptions(options)
  const fit = {
    ...aboveInset(runtime, runtime.viewport, options),
    extent: options.extent ?? ('rendered' as const)
  }
  const renderer = runtime.renderer
  const measured =
    fit.extent === 'rendered' && renderer?.getRenderedFitViewport
      ? renderer.getRenderedFitViewport(
          createPresentationSnapshot(runtime),
          fit,
          runtime.viewportConstraints?.panExtent
        )
      : undefined
  const target = constrainCamera(
    runtime,
    measured ?? fitViewport(runtime, runtime.viewport, null, fit)
  )
  runtime.fitViewportTargets.add(target)
  return target
}

export function fitViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  result: LayoutResult | null,
  options: GraphEngineFitOptions
): ViewportState {
  if (options.extent !== 'rendered')
    return fitBounds(
      viewport,
      result ? result.bounds : runtime.engine.viewSnapshot().bounds,
      options
    )
  const positions = new Map(
    result?.positions.map((item) => [item.key, item.position])
  )
  const render = createRenderSnapshot(runtime)
  const labels = new Map(
    render.labels
      .filter(
        (label) =>
          label.ownerType === 'node' && label.layoutCenter === undefined
      )
      .map((label) => [label.ownerKey, label])
  )
  const items: SceneExtentItem[] = []
  for (const node of render.nodes) {
    if (!node.style.visible) continue
    const label = labels.get(node.key)
    items.push({
      center: positions.get(node.key) ?? node.position,
      halfWidth: node.size.width / 2,
      halfHeight: node.size.height / 2,
      ...(label
        ? {
            labelBelow: estimateNodeLabelBlock(label, node.style.strokeWidth)
          }
        : {})
    })
  }
  if (items.length === 0 && result !== null)
    return fitBounds(viewport, result.bounds, options)
  return fitSceneExtents(viewport, items, options)
}

export function fitViewportAfterLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  result: LayoutResult,
  options: GraphEngineLayoutOptions
): ViewportState {
  if (result.positions.length === 0) return viewport
  if (options.fitToView === undefined || options.fitToView === false)
    return viewport
  const fit = options.fitToView === true ? {} : options.fitToView
  validateFitOptions(fit)
  if (awaitsHostSize(runtime)) {
    runtime.fitWhenSized = fit
    return viewport
  }
  runtime.fitWhenSized = null
  return fitAndRemember(runtime, viewport, result, fit)
}

/** Remembers the fit, so that a new inset can repeat it. */
function fitAndRemember<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  result: LayoutResult | null,
  options: GraphEngineFitOptions
): ViewportState {
  const fitted = constrainCamera(
    runtime,
    fitViewport(
      runtime,
      viewport,
      result,
      aboveInset(runtime, viewport, options)
    )
  )
  runtime.lastFit = { viewport: fitted, options, ofLayout: true }
  return fitted
}

/** Whether the host never had a size, for example inside a hidden tab. */
export function awaitsHostSize<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  const { width, height } = runtime.viewport
  // A viewport without a size measures one pixel.
  return (
    runtime.mountOwner !== null &&
    width === 1 &&
    height === 1 &&
    measureContainer(runtime.mountOwner.container) === null
  )
}

/** Makes up for the fit of a layout that finished while the host had no size. */
function fitOnceSized<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const fit = runtime.fitWhenSized
  if (fit === null) return
  const { padding = 0 } = fit
  const { width, height } = runtime.viewport
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0
  } = typeof padding === 'number'
    ? { top: padding, right: padding, bottom: padding, left: padding }
    : padding
  // A host that opens with an animation can still be too small.
  if (width <= left + right || height <= top + bottom) return
  runtime.fitWhenSized = null
  showItemsOfAllTimes(runtime)
  runtime.viewport = fitAndRemember(runtime, runtime.viewport, null, fit)
}

export function constrainCamera<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState
): ViewportState {
  return runtime.viewportConstraints
    ? constrainViewportToBounds(viewport, runtime.viewportConstraints.panExtent)
    : viewport
}

export function resize<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  size: ViewportSize
): ViewportState {
  assertActive(runtime)
  // ResizeObserver first reports the current size even when it did not change.
  if (
    size.width === runtime.viewport.width &&
    size.height === runtime.viewport.height
  )
    return runtime.viewport

  runtime.viewportGeneration++
  runtime.animation?.cancel()

  resizeRenderer(runtime, size)
  fitOnceSized(runtime)
  scheduleRenderIfMounted(runtime, 'resize')

  return runtime.viewport
}

export /** Region coordinates belong to one exact CSS viewport. */
function sameRegionViewport(a: ViewportState, b: ViewportState): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y
  )
}

export function validateFitOptions(options: GraphEngineFitOptions): void {
  if (
    options.extent !== undefined &&
    options.extent !== 'positions' &&
    options.extent !== 'rendered'
  )
    throw new TypeError('Fit extent must be "positions" or "rendered".')
}

/** Conservative screen-pixel block of a node label hung below its node. */
function estimateNodeLabelBlock(
  label: RenderLabel,
  nodeStrokeWidth: number
): {
  width: number
  height: number
} {
  const style = label.style
  const lineHeight = style.lineHeight ?? style.fontSize * 1.25
  // Engine has no text metrics; 0.6em per character covers common UI fonts.
  const natural = Array.from(label.text).length * style.fontSize * 0.6
  const lines =
    style.maxWidth !== undefined && natural > style.maxWidth
      ? Math.min(
          Math.ceil(natural / style.maxWidth),
          style.maxLines ?? Infinity
        )
      : 1
  const width = Math.min(natural, style.maxWidth ?? natural)
  const padding = style.backgroundPadding ?? 0
  const insets = style.backgroundInsets
  const horizontal = (insets?.left ?? padding) + (insets?.right ?? padding)
  const vertical = (insets?.top ?? padding) + (insets?.bottom ?? padding)
  const offsetY = Math.max(0, label.screenOffset?.y ?? 0)
  // Gap below the body covers the Canvas label anchor before and after VIS-04
  // (#354): half the node outline plus max(5, 0.4em), which is never smaller
  // than the earlier max(4, 0.25em). The halo uses VIS-04's default width,
  // max(3, fontSize / 3). A larger renderer `nodeGap` is not visible here.
  const gap =
    Math.max(0, nodeStrokeWidth) / 2 + Math.max(5, style.fontSize * 0.4)
  const halo = Math.max(3, style.fontSize / 3)
  return {
    width: width + horizontal + halo + 2 * Math.abs(label.screenOffset?.x ?? 0),
    height: gap + lines * lineHeight + vertical + halo + offsetY
  }
}
