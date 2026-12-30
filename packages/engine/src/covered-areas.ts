import type { LayoutResult } from '@graphspotlight/layouts'
import type { ViewportState } from '@graphspotlight/renderer'
import {
  PANEL_ATTRIBUTE,
  type SceneExtentItem
} from '@graphspotlight/renderer/internal'

import {
  boxItem,
  layerBoxes,
  repeatLastFit,
  sceneExtentItems,
  visibleNodeKeys
} from './engine-camera.js'
import type { GraphEngineFitOptions } from './engine-options.js'
import { createRenderSnapshot } from './engine-render-snapshot.js'
import type { EngineState } from './engine-state.js'
import type { GraphEngine } from './graph-engine.js'
import { arrangePanelsAround, stackPanel } from './panel-stack.js'

/** An area in CSS pixels from the top left corner of the graph. */
interface Area {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** Room between a covering element and the nearest node. */
const GAP = 8
/** Fits leave at least this share of each side for the graph. */
const MIN_FREE_SHARE = 0.25
/** The graph gets at most this much smaller to make room for all elements. */
const MIN_ZOOM_SHARE = 0.6
/** A panel that appears later, such as details, leaves the camera alone. */
const START_MS = 1_000

/**
 * Keeps nodes out from under an element above the drawing, such as a minimap,
 * whenever the engine fits the graph. A graph that was fitted before moves once
 * if the element covers a node when it first appears. `getElement` can return
 * null while there is nothing to see. Returns a function that ends it and leaves the camera alone.
 *
 * @internal
 */
export function keepFitsClearOf<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  getElement: () => HTMLElement | null
): () => void {
  const runtime = engine['state']
  if (runtime.destroyed) return () => {}
  runtime.covers.add(getElement)
  /** Layers create their elements while a frame is drawn. */
  let stopWaiting: (() => void) | undefined
  const appear = (): boolean => {
    const element = getElement()
    if (element) {
      element.setAttribute(PANEL_ATTRIBUTE, '')
      arrangePanelsAround(element)
    }
    if (!shownArea(runtime, getElement)) return false
    stopWaiting?.()
    repeatLastFit(runtime)
    return true
  }
  if (!appear())
    stopWaiting = engine.onLifecycle('render:after', () => void appear())
  return () => {
    stopWaiting?.()
    runtime.covers.delete(getElement)
  }
}

/** Graphs that move once for all panels that have just appeared. */
const waiting = new WeakSet<object>()

/**
 * Puts a panel in its corner, below others, and keeps nodes out from under it.
 * `getEdge` returns null while the panel is not in a corner. Returns a function
 * that takes the panel out.
 *
 * @internal
 */
export function placePanel<NodeData, EdgeData>(
  panel: HTMLElement,
  getEdge: () => 'top' | 'bottom' | null,
  engine: GraphEngine<NodeData, EdgeData> | null | undefined
): () => void {
  const leave = stackPanel(panel, getEdge)
  const runtime = engine?.['state']
  if (!engine || !runtime || runtime.destroyed) return leave
  const getElement = () => (getEdge() ? panel : null)
  runtime.covers.add(getElement)
  const start = Date.now()
  const stopWaiting = engine.onLifecycle('render:after', () => {
    const isLate = Date.now() - start > START_MS
    const isShown = shownArea(runtime, getElement) !== undefined
    if (!isShown && !isLate) return
    stopWaiting()
    if (isLate || waiting.has(runtime)) return
    waiting.add(runtime)
    queueMicrotask(() => {
      waiting.delete(runtime)
      if (runtime.destroyed) return
      arrangePanelsAround(panel)
      repeatLastFit(runtime)
    })
  })
  // A graph at rest draws nothing by itself. By the next frame, the panel has its content.
  engine.invalidateRender()
  return () => {
    stopWaiting()
    runtime.covers.delete(getElement)
    leave()
  }
}

/**
 * Runs a fit. When an element would cover a node afterwards, it fits again with
 * room for the element, at the side that lets the graph stay largest.
 */
export function fitClearOfCovers<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphEngineFitOptions,
  result: LayoutResult | null,
  fit: (options: GraphEngineFitOptions) => ViewportState
): ViewportState {
  const first = fit(options)
  let best = first
  const areas = coveredAreas(runtime)
  if (areas.length === 0) return best
  const { nodeIds } = options
  const scene = createRenderSnapshot(runtime)
  const items: SceneExtentItem[] = sceneExtentItems(
    runtime,
    nodeIds && visibleNodeKeys(runtime, nodeIds),
    result,
    scene
  )
  // An open group has its title and its button along the top.
  if (!nodeIds)
    for (const box of layerBoxes(runtime, scene, result))
      items.push(boxItem({ ...box, height: 0 }))
  const { width, height } = runtime.viewport
  let reserved = options
  const covering = (viewport: ViewportState) =>
    areas.filter((area) => coversItem(area, items, viewport))
  const unsolved = new Set<Area>()
  // Room for one element can push nodes under another one.
  for (let step = 0; step < 2 * areas.length; step++) {
    const area = covering(best).find((other) => !unsolved.has(other))
    if (!area) break
    const sides = paddingSides(reserved)
    const choices = (
      [
        ['left', area.right],
        ['right', width - area.left],
        ['top', area.bottom],
        ['bottom', height - area.top]
      ] as const
    ).flatMap(([side, room]) => {
      const padding = { ...sides, [side]: Math.max(sides[side], room + GAP) }
      if (
        width - padding.left - padding.right < width * MIN_FREE_SHARE ||
        height - padding.top - padding.bottom < height * MIN_FREE_SHARE
      )
        return []
      const next = { ...reserved, padding }
      return { next, viewport: fit(next) }
    })
    const [free, ...others] = choices.filter(
      ({ viewport }) =>
        viewport.zoom >= first.zoom * MIN_ZOOM_SHARE &&
        !coversItem(area, items, viewport)
    )
    if (!free) {
      unsolved.add(area)
      continue
    }
    const choice = others.reduce(
      (a, b) => (b.viewport.zoom > a.viewport.zoom ? b : a),
      free
    )
    reserved = choice.next
    best = choice.viewport
  }
  return best
}

function paddingSides({ padding = 0 }: GraphEngineFitOptions) {
  return typeof padding === 'number'
    ? { top: padding, right: padding, bottom: padding, left: padding }
    : { top: 0, right: 0, bottom: 0, left: 0, ...padding }
}

/** Where the elements lie on the graph now. */
function coveredAreas<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly Area[] {
  return [...runtime.covers].flatMap(
    (getElement) => shownArea(runtime, getElement) ?? []
  )
}

function shownArea<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  getElement: () => HTMLElement | null
): Area | undefined {
  const frame = runtime.mountOwner?.container.getBoundingClientRect()
  const rect = getElement()?.getBoundingClientRect()
  if (!frame?.width || !frame.height || !rect?.width || !rect.height)
    return undefined
  const { width, height } = runtime.viewport
  // A transform can show the graph at another size.
  const scaleX = width / frame.width
  const scaleY = height / frame.height
  const area = {
    left: (rect.left - frame.left) * scaleX,
    right: (rect.right - frame.left) * scaleX,
    top: (rect.top - frame.top) * scaleY,
    bottom: (rect.bottom - frame.top) * scaleY
  }
  const isInside =
    area.right > 0 && area.bottom > 0 && area.left < width && area.top < height
  return isInside ? area : undefined
}

function coversItem(
  area: Area,
  items: readonly SceneExtentItem[],
  { center, zoom, width, height }: ViewportState
): boolean {
  return items.some((item) => {
    const label = item.labelBelow ?? { width: 0, height: 0 }
    const { left = 0, right = 0, top = 0, bottom = 0 } = item.margin ?? {}
    const x = (item.center.x - center.x) * zoom + width / 2
    const y = (item.center.y - center.y) * zoom + height / 2
    const halfWidth = Math.max(item.halfWidth * zoom, label.width / 2)
    const halfHeight = item.halfHeight * zoom
    return (
      x + halfWidth + right > area.left &&
      x - halfWidth - left < area.right &&
      y + halfHeight + label.height + bottom > area.top &&
      y - halfHeight - top < area.bottom
    )
  })
}
