import type { Point } from '@graphspotlight/core'
import { boundsOfPoints } from './view.js'
import { fitClearOfCovers } from './covered-areas.js'
import type { EngineState } from './engine-state.js'
import type { GraphEngine } from './graph-engine.js'
import { GraphStyleEvaluationError } from './style-rules.js'
import { assertActive } from './engine-lifecycle-events.js'
import { isHeadingFor } from './layout-transition.js'
import {
  invalidateMotionDetail,
  scheduleRenderIfMounted,
  resizeRenderer
} from './engine-rendering.js'
import type {
  DisplayDetailOptions,
  ViewportPartial,
  ViewportState,
  ViewportConstraints,
  WorldRectangle,
  FitBoundsOptions,
  ViewportSize,
  RenderSnapshot,
  GraphLayerBounds
} from '@graphspotlight/renderer'
import {
  setViewport as updateViewport,
  createViewportConstraints,
  constrainViewportToBounds,
  fitWorldRectangle,
  fitBounds,
  normalizeDisplayDetailOptions,
  type SceneExtentItem,
  fitSceneExtents,
  selfLoopExtents,
  isOutside
} from '@graphspotlight/renderer/internal'
import type { GraphId } from '@graphspotlight/core'
import { measureContainer } from './container-size.js'
import { invalidateRegion } from './region-changes.js'
import {
  estimateNodeLabelBlock,
  outsideLabelExtent
} from './node-label-block.js'
import type {
  GraphEngineFitOptions,
  GraphEngineLayoutOptions
} from './engine-options.js'
import type { LayoutResult } from '@graphspotlight/layouts'
import {
  createPresentationSnapshot,
  createRenderSnapshot,
  outsideLabel
} from './engine-render-snapshot.js'

/** Keeps a few small nodes from filling the view. */
export const FIT_MAX_ZOOM = 1.25
/** The limit when an app sets up the fit after a layout without `maxZoom`. */
const CUSTOM_FIT_MAX_ZOOM = 2
/** The rendered fit needs room for this padding on both sides. */
export const FIT_PADDING = 24

/** Fits whole nodes and their names, with a margin where the host has room. */
export function resolveLayoutFit(
  fitToView: true | GraphEngineFitOptions,
  side: number
): GraphEngineFitOptions {
  return fitToView === true
    ? {
        ...(side > 2 * FIT_PADDING && { padding: FIT_PADDING }),
        extent: 'rendered',
        maxZoom: FIT_MAX_ZOOM
      }
    : {
        ...fitToView,
        maxZoom:
          fitToView.maxZoom ??
          (fitToView.nodeIds ? FIT_MAX_ZOOM : CUSTOM_FIT_MAX_ZOOM)
      }
}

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
  const transition = runtime.layoutTransition
  // An app that stores the camera hands back what the layout just reported.
  if (transition && isHeadingFor(transition, viewport)) return current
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
    // The nodes still find their places when somebody takes the camera.
    if (transition) transition.releaseCamera()
    else runtime.animation?.cancel()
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
  if (runtime.layoutTransition) runtime.animation?.cancel()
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
  options = resolveLayoutFit(
    true,
    Math.min(runtime.viewport.width, runtime.viewport.height)
  )
): ViewportState {
  assertActive(runtime)
  validateFitOptions(options)
  const target = readFinal(runtime, () =>
    fitClearOfCovers(
      runtime,
      aboveInset(runtime, runtime.viewport, options),
      null,
      (fit) => fitViewport(runtime, runtime.viewport, null, fit)
    )
  )
  if (options.nodeIds)
    return target === runtime.viewport ? target : showCamera(runtime, target)
  const viewport = showCamera(runtime, target)
  runtime.wholeGraphViewport = viewport
  runtime.lastFit = { viewport, options, ofLayout: false }
  return viewport
}

/** Fits frame where the nodes are going while a layout moves them there. */
function readFinal<NodeData, EdgeData, Value>(
  runtime: EngineState<NodeData, EdgeData>,
  read: () => Value
): Value {
  return runtime.layoutTransition
    ? runtime.layoutTransition.readFinal(read)
    : read()
}

/** Moves the camera for a component, in step with an animated layout. */
export function moveGraphCamera<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  viewport: ViewportPartial
): ViewportState {
  const state = engine['state']
  return state.layoutTransition
    ? showCamera(state, viewport)
    : engine.setViewport(viewport)
}

/** Moves the camera, together with the nodes while a layout moves them. */
export function showCamera<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportPartial
): ViewportState {
  const transition = runtime.layoutTransition
  if (!transition) return runtime.engine.setZoomViewport(viewport)
  const target = constrainCamera(
    runtime,
    updateViewport(transition.camera ?? runtime.viewport, viewport)
  )
  runtime.viewportGeneration++
  runtime.fitWhenSized = null
  transition.aimCamera(target)
  return target
}

/** Keeps the fitted graph clear of a bar at the bottom, if there is room. */
export function aboveInset<NodeData, EdgeData>(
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

/** A layout frames every item. The controls hide theirs again afterwards. */
function showHiddenItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  for (const [control, suspend] of runtime.suspendFilters)
    // A neighborhood also takes the camera back when it only fades the rest.
    if (control === 'neighborhood' || runtime.viewRuntime.hasFiltersOf(control))
      suspend()
}

/** Reserves space at the bottom, and moves a graph that was fitted before. */
export function setBottomInset<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  inset: number
): void {
  if (runtime.destroyed || runtime.bottomInset === inset) return
  runtime.bottomInset = inset
  repeatLastFit(runtime)
}

/** Fits again after the free space changed, unless the camera moved since. */
export function repeatLastFit<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const { lastFit } = runtime
  if (!lastFit || isViewMoved(runtime) || lastFit.when?.() === false) return
  if (lastFit.ofLayout) showHiddenItems(runtime)
  fitToView(runtime, lastFit.options)
  runtime.lastFit = {
    ...lastFit,
    viewport: runtime.lastFit?.viewport ?? lastFit.viewport
  }
}

export function getFitViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphEngineFitOptions = {}
): ViewportState {
  assertActive(runtime)
  validateFitOptions(options)
  const target = readFinal(runtime, () =>
    constrainCamera(
      runtime,
      fitClearOfCovers(
        runtime,
        {
          ...aboveInset(runtime, runtime.viewport, options),
          extent: options.extent ?? ('rendered' as const),
          ...(options.nodeIds && { maxZoom: options.maxZoom ?? FIT_MAX_ZOOM })
        },
        null,
        (fit) => measureFit(runtime, fit)
      )
    )
  )
  runtime.fitViewportTargets.add(target)
  return target
}

function measureFit<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { nodeIds, ...fit }: GraphEngineFitOptions
): ViewportState {
  const renderer = runtime.renderer
  let measured: ViewportState | undefined
  if (fit.extent === 'rendered' && renderer?.getRenderedFitViewport) {
    let scene = createPresentationSnapshot(runtime)
    if (nodeIds) {
      const keys = visibleNodeKeys(runtime, nodeIds)
      const nodes = scene.nodes.filter(
        ({ key, needsLayout, style }) =>
          keys.has(key) && !needsLayout && style.visible
      )
      if (nodes.length === 0) return runtime.viewport
      const labels = scene.labels.filter(
        ({ ownerType, ownerKey }) => ownerType === 'node' && keys.has(ownerKey)
      )
      scene = { ...scene, nodes, labels, edges: [] }
    }
    measured = renderer.getRenderedFitViewport(
      scene,
      nodeIds ? { ...fit, layers: 'none' } : fit,
      runtime.viewportConstraints?.panExtent
    )
  }
  return (
    measured ??
    fitViewport(
      runtime,
      runtime.viewport,
      null,
      nodeIds ? { ...fit, nodeIds } : fit
    )
  )
}

/**
 * The nodes on screen that stand for these ids. A closed group stands for its
 * members. Unknown and hidden nodes are left out.
 */
export function visibleNodeKeys<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  nodeIds: Iterable<GraphId>
): ReadonlySet<string> {
  const wanted = new Set(Array.from(nodeIds, String))
  return new Set(
    runtime.engine
      .viewSnapshot()
      .provenance.nodes.filter(
        ({ kind, visibleKey, sourceNodeKeys }) =>
          wanted.has(visibleKey) ||
          (kind === 'group' && sourceNodeKeys.some((key) => wanted.has(key)))
      )
      .map(({ visibleKey }) => visibleKey)
  )
}

export function fitViewport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  result: LayoutResult | null,
  { nodeIds, ...options }: GraphEngineFitOptions
): ViewportState {
  if (nodeIds) {
    const fit = { ...options, maxZoom: options.maxZoom ?? FIT_MAX_ZOOM }
    const scene = createRenderSnapshot(runtime)
    const keys = visibleNodeKeys(runtime, nodeIds)
    const items = sceneExtentItems(runtime, keys, result, scene)
    if (items.length === 0) return viewport
    return fitSceneExtents(
      viewport,
      options.extent === 'positions'
        ? items.flatMap(({ center, margin }) =>
            margin ? [] : [{ center, halfWidth: 0, halfHeight: 0 }]
          )
        : [...items, ...loopExtentItems(scene, items)],
      fit
    )
  }
  if (options.extent !== 'rendered')
    return fitBounds(
      viewport,
      result ? result.bounds : runtime.engine.viewSnapshot().bounds,
      options
    )
  const scene = createRenderSnapshot(runtime)
  const bodies = sceneExtentItems(runtime, undefined, result, scene)
  const items: SceneExtentItem[] = [
    ...bodies,
    ...loopExtentItems(scene, bodies)
  ]
  // Bent edges can lead around the outer nodes.
  const points = result
    ? result.edgeRoutes?.mode === 'replace'
      ? result.edgeRoutes.items.flatMap(({ points }) => points)
      : []
    : scene.edges.flatMap(({ route }) => route ?? [])
  // The scene does not have the sizes from this layout yet.
  if (result?.bounds && result.positions[0]?.nodeSize) {
    const { minX, minY, maxX, maxY } = result.bounds
    points.push({ x: minX, y: minY }, { x: maxX, y: maxY })
  }
  const bounds = boundsOfPoints(points)
  if (bounds) items.push(boxItem({ ...bounds, x: bounds.minX, y: bounds.minY }))
  items.push(...layerBoxes(runtime, scene, result).map(boxItem))
  if (items.length === 0 && result !== null)
    return fitBounds(viewport, result.bounds, options)
  const fit = fitSceneExtents(viewport, items, options)
  // Names slide along the edge of the view, so they need no room beside a node.
  const tight = fitSceneExtents(
    viewport,
    items.map((item) => ({
      ...item,
      labelBelow: { width: 0, height: item.labelBelow?.height ?? 0 }
    })),
    options
  )
  return fit.zoom < tight.zoom * 0.75 ? tight : fit
}

/** The areas that layers draw, such as the frames of open groups. */
export function layerBoxes<NodeData, EdgeData>(
  { renderer }: EngineState<NodeData, EdgeData>,
  scene: RenderSnapshot<NodeData, EdgeData>,
  result: LayoutResult | null
): readonly GraphLayerBounds[] {
  if (!renderer?.getLayerBounds) return []
  const places = new Map(
    result?.positions.map(({ key, position }) => [key, position])
  )
  // Layers read the places that the layout is about to give the nodes.
  const nodes = scene.nodes.map((node) => ({
    ...node,
    position: places.get(node.key) ?? node.position
  }))
  return renderer.getLayerBounds({ ...scene, nodes })
}

export const boxItem = ({
  x,
  y,
  width,
  height,
  margin
}: GraphLayerBounds): SceneExtentItem => ({
  center: { x: x + width / 2, y: y + height / 2 },
  halfWidth: width / 2,
  halfHeight: height / 2,
  margin
})

/** The loops of edges that start and end at one of these nodes. */
function loopExtentItems<NodeData, EdgeData>(
  scene: RenderSnapshot<NodeData, EdgeData>,
  bodies: readonly (SceneExtentItem & { readonly key: string })[]
): SceneExtentItem[] {
  const loops = new Map<string, number>()
  for (const edge of scene.edges)
    if (
      edge.sourceKey === edge.targetKey &&
      edge.style.visible &&
      !edge.route &&
      !edge.sourceAnchor &&
      !edge.targetAnchor
    )
      loops.set(edge.sourceKey, (loops.get(edge.sourceKey) ?? 0) + 1)
  if (loops.size === 0) return []
  const places = new Map(bodies.map(({ key, center }) => [key, center]))
  return scene.nodes.flatMap((node) => {
    const count = loops.get(node.key)
    const place = places.get(node.key)
    return count && place ? selfLoopExtents(node, place, count) : []
  })
}

/** The bodies and labels of all drawn nodes, or of the placed ones with these keys. */
export function sceneExtentItems<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  keys?: ReadonlySet<string>,
  /** A layout that is about to apply. */
  result?: LayoutResult | null,
  render = createRenderSnapshot(runtime)
): (SceneExtentItem & { readonly key: string })[] {
  const placed = new Map(result?.positions.map((node) => [node.key, node]))
  const labels = new Map(
    render.labels
      .filter(
        (label) =>
          label.ownerType === 'node' &&
          label.layoutCenter === undefined &&
          !label.scalesWithZoom
      )
      .map((label) => [label.ownerKey, label])
  )
  const items: (SceneExtentItem & { readonly key: string })[] = []
  for (const node of render.nodes) {
    if (
      !node.style.visible ||
      (keys &&
        (!keys.has(node.key) || (node.needsLayout && !placed.has(node.key))))
    )
      continue
    const own = placed.get(node.key)
    const center = own?.position ?? node.position
    let label = labels.get(node.key)
    if (label?.style.placement === 'outside') {
      if (own) label = outsideLabel(label, own, runtime.viewport.width)
      if (isOutside(label)) {
        items.push({
          key: node.key,
          ...outsideLabelExtent(label, node, center)
        })
        label = undefined
      }
    }
    items.push({
      key: node.key,
      center,
      halfWidth: node.size.width / 2,
      halfHeight: node.size.height / 2,
      ...(label
        ? {
            labelBelow: estimateNodeLabelBlock(label, node.style.strokeWidth)
          }
        : {})
    })
  }
  return items
}

export function fitViewportAfterLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  result: LayoutResult,
  options: GraphEngineLayoutOptions
): ViewportState {
  if (result.positions.length === 0) return viewport
  const held = runtime.viewAfterUpdate
  runtime.viewAfterUpdate = null
  const when = runtime.lastFit?.when
  const fitToView =
    options.fitToView ??
    (held === 'fit' && (!when || reachesOut(viewport, result.bounds)))
  if (options.fitToView === false) return viewport
  if (held && held !== 'fit')
    return followPlaces(runtime, viewport, held, result)
  if (fitToView === false) return viewport
  if (fitToView !== true) validateFitOptions(fitToView)
  const waiting = awaitsHostSize(runtime)
  const fit = resolveLayoutFit(
    fitToView,
    waiting ? Infinity : Math.min(viewport.width, viewport.height)
  )
  if (waiting || !hasRoomFor(viewport, fit)) {
    runtime.fitWhenSized = fit
    return viewport
  }
  runtime.fitWhenSized = null
  return fitAndRemember(runtime, viewport, result, fit)
}

/**
 * Keeps nodes where they are on the screen while a layout moves the graph. They
 * rarely all move alike, so those near the middle of the view count most.
 */
function followPlaces<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  viewport: ViewportState,
  places: ReadonlyMap<string, Point>,
  result: LayoutResult
): ViewportState {
  const { center, zoom } = viewport
  const moves = result.positions.flatMap(({ key, position }) => {
    const before = places.get(key)
    if (!before) return []
    const distance = Math.hypot(before.x - center.x, before.y - center.y) * zoom
    return {
      x: position.x - before.x,
      y: position.y - before.y,
      weight: 1 / (NEAR_MIDDLE ** 2 + distance ** 2)
    }
  })
  const half = moves.reduce((sum, { weight }) => sum + weight, 0) / 2
  const median = (axis: 'x' | 'y') => {
    let sum = 0
    return (
      moves
        .sort((a, b) => a[axis] - b[axis])
        .find(({ weight }) => (sum += weight) >= half)?.[axis] ?? 0
    )
  }
  return constrainCamera(
    runtime,
    updateViewport(viewport, {
      center: { x: center.x + median('x'), y: center.y + median('y') }
    })
  )
}

/** Pixels from the middle of the view within which nodes count about the same. */
const NEAR_MIDDLE = 40

function reachesOut(
  { center, zoom, width, height }: ViewportState,
  bounds: LayoutResult['bounds']
): boolean {
  return (
    bounds !== null &&
    (Math.max(center.x - bounds.minX, bounds.maxX - center.x) * zoom >
      width / 2 ||
      Math.max(center.y - bounds.minY, bounds.maxY - center.y) * zoom >
        height / 2)
  )
}

/** Whether something else moved the camera since it last showed the whole graph. */
export function isViewMoved<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  return (
    !!runtime.lastFit &&
    !sameRegionViewport(
      runtime.lastFit.viewport,
      runtime.layoutTransition?.camera ?? runtime.viewport
    )
  )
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
    fitClearOfCovers(
      runtime,
      aboveInset(runtime, viewport, options),
      result,
      (fit) => fitViewport(runtime, viewport, result, fit)
    )
  )
  runtime.lastFit = { viewport: fitted, options, ofLayout: true }
  return fitted
}

/** Reports a camera that a layout moved away from `before`. */
export function reportLayoutFit<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  before: ViewportState,
  viewport = runtime.viewport
): void {
  if (
    viewport.zoom !== before.zoom ||
    viewport.center.x !== before.center.x ||
    viewport.center.y !== before.center.y
  )
    runtime.onLayoutFit?.(viewport)
}

/** The room that a fit leaves, or nothing while the host has no size. */
export function visibleSize<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): ViewportSize | undefined {
  if (awaitsHostSize(runtime)) return undefined
  const width = runtime.viewport.width - 2 * FIT_PADDING
  const height = runtime.viewport.height - 2 * FIT_PADDING
  return width > 0 && height > 0 ? { width, height } : undefined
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

/** Whether anything is left of the viewport inside the padding of a fit. */
export function hasRoomFor(
  { width, height }: ViewportSize,
  { padding = 0 }: GraphEngineFitOptions
): boolean {
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0
  } = typeof padding === 'number'
    ? { top: padding, right: padding, bottom: padding, left: padding }
    : padding
  return !(width <= left + right || height <= top + bottom)
}

/** Makes up for the fit of a layout that finished while the host had no room. */
function fitOnceSized<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const fit = runtime.fitWhenSized
  if (fit === null) return
  // A host that opens with an animation can still be too small.
  if (!hasRoomFor(runtime.viewport, fit)) return
  runtime.fitWhenSized = null
  const { when, ...options } = fit
  if (when?.() === false) return
  if (runtime.layoutTransition) runtime.animation?.cancel()
  showHiddenItems(runtime)
  runtime.viewport = fitAndRemember(runtime, runtime.viewport, null, options)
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

  const fitted = isViewMoved(runtime) ? null : runtime.lastFit
  runtime.viewportGeneration++
  if (!runtime.layoutTransition) runtime.animation?.cancel()

  resizeRenderer(runtime, size)
  const resized = runtime.viewport
  fitOnceSized(runtime)
  // Nobody moved the camera, so the whole graph stays in view.
  if (fitted && runtime.lastFit === fitted && !runtime.layoutTransition) {
    runtime.lastFit = { ...fitted, viewport: resized }
    if (hasRoomFor(resized, fitted.options)) repeatLastFit(runtime)
  }
  scheduleRenderIfMounted(runtime, 'resize')
  reportLayoutFit(runtime, resized)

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
  if (options.nodeIds !== undefined && !Array.isArray(options.nodeIds))
    throw new TypeError('Fit nodeIds must be an array of node ids.')
}
