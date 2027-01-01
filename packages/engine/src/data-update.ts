import {
  getSourceNodeSize,
  type GraphAttributes,
  type GraphNode,
  type Point,
  type RawEdge,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import { readItemAttributes } from '@graphspotlight/core/internal'

import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import { hasNoPlaces } from './binding-props.js'
import { isViewMoved } from './engine-camera.js'
import type { GraphEngine } from './graph-engine.js'

/** What a component does with a new graph object. */
export type GraphUpdatePolicy = 'auto' | 'relayout' | 'preserve'

/** Objects inside of `data` below this depth count as equal only if they are the same. */
const MAX_DEPTH = 4

/** The props of a component that decide about places and camera after new data. */
interface DataUpdateProps {
  readonly graphUpdatePolicy?: GraphUpdatePolicy
  readonly viewport?: unknown
  readonly defaultViewport?: unknown
  readonly fitToViewOnLayout?: unknown
  readonly layoutOptions?: { readonly fitToView?: unknown }
}

/**
 * Decides what a new graph object changes. Call it before the engine gets the
 * graph, and only if the layout is the same as before.
 *
 * - `places`: nothing moves, the nodes keep their places.
 * - `view`: a layout runs, and what a person looks at stays where it is.
 * - `nothing`: a layout runs and can frame the graph again.
 */
export function startDataUpdate<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>,
  props: DataUpdateProps,
  hasOwnLayout: boolean
): 'places' | 'view' | 'nothing' {
  const policy = props.graphUpdatePolicy ?? 'auto'
  if (
    policy === 'preserve' ||
    (policy === 'auto' && connectsSameNodes(engine, graph, hasOwnLayout))
  )
    return 'places'
  holdView(engine, props, graph)
  return engine['state'].viewAfterUpdate instanceof Map ? 'view' : 'nothing'
}

/**
 * Call it before a component arranges new data. If a person moved the camera,
 * the next layout keeps what they look at in its place on the screen. Otherwise,
 * or when most of what is in view is gone, it frames the graph again. Nothing of
 * this applies when the app decides about the camera itself.
 */
export function holdView<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  props: DataUpdateProps,
  graph?: RawGraphInput<NodeData, EdgeData>
): void {
  const state = engine['state']
  const waiting = state.viewAfterUpdate
  state.viewAfterUpdate = null
  if (
    !state.lastFit ||
    (props.graphUpdatePolicy ?? 'auto') !== 'auto' ||
    props.viewport !== undefined ||
    props.defaultViewport !== undefined ||
    props.fitToViewOnLayout !== undefined ||
    props.layoutOptions?.fitToView !== undefined
  )
    return
  if (!isViewMoved(state)) {
    state.viewAfterUpdate = 'fit'
    return
  }
  let places: ReadonlyMap<string, Point> = placesInView(engine)
  // The nodes have no places while a layout for earlier data still runs.
  if (places.size === 0 && waiting instanceof Map) places = waiting
  if (!graph) {
    state.viewAfterUpdate = places
    return
  }
  if (!Array.isArray(graph.nodes)) return
  const keys = new Set(graph.nodes.map((node) => String(node?.id)))
  const kept = new Map(
    [...places].filter(
      // Closed groups only exist in the view.
      ([key]) => keys.has(key) || engine.store.getNode(key) === undefined
    )
  )
  if (kept.size > 0 && kept.size * 2 >= places.size) {
    state.viewAfterUpdate = kept
    return
  }
  // It is another graph, so the old view says nothing about it.
  const { viewport, options, ofLayout } = state.lastFit
  state.lastFit = { viewport, options, ofLayout }
  state.viewAfterUpdate = 'fit'
}

/** The next layout decides about the camera as if no new data had come. */
export function releaseView<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): void {
  engine['state'].viewAfterUpdate = null
}

/**
 * Whether a graph connects the same nodes as before, for example because an app
 * creates the object again in each render.
 *
 * A layout of the app can read everything in the graph, so then its data has to
 * be equal too.
 */
function connectsSameNodes<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>,
  hasOwnLayout: boolean
): boolean {
  if (!Array.isArray(graph?.nodes)) return false
  const { store } = engine
  const { nodes, edges } = store.snapshot()
  const incoming: readonly RawEdge<EdgeData>[] = graph.edges ?? []
  return (
    // Places in the data are an instruction, which a layout may change again.
    hasNoPlaces(graph) &&
    Array.isArray(incoming) &&
    graph.nodes.length === nodes.length &&
    incoming.length === edges.length &&
    graph.nodes.every((node, index) => {
      const before = hasOwnLayout
        ? nodes[index]
        : node && store.getNode(node.id)
      return (
        before !== undefined &&
        before !== null &&
        before.key === String(node?.id) &&
        isSameSize(before, node) &&
        (!hasOwnLayout || isSameContent(before, node))
      )
    }) &&
    incoming.every((edge, index) => {
      const before =
        hasOwnLayout || edge?.id === undefined
          ? edges[index]
          : store.getEdge(edge.id)
      return (
        before !== undefined &&
        before !== null &&
        before.sourceKey === String(edge?.source) &&
        before.targetKey === String(edge.target) &&
        before.directed === (edge.directed ?? true) &&
        (!hasOwnLayout || isSameContent(before, edge))
      )
    })
  )
}

function placesInView<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): Map<string, Point> {
  const { center, zoom, width, height } = engine.getViewport()
  const places = new Map<string, Point>()
  for (const { key, position } of engine.viewSnapshot().nodes)
    if (
      position &&
      Math.abs(position.x - center.x) * zoom <= width / 2 &&
      Math.abs(position.y - center.y) * zoom <= height / 2
    )
      places.set(key, position)
  return places
}

function isSameSize(before: GraphNode, node: RawNode): boolean {
  const attributes = readItemAttributes(node) ?? {}
  if (before.attributes === attributes) return true
  const was = getSourceNodeSize(before.attributes)
  const is = getSourceNodeSize(attributes)
  return (
    was?.width === is?.width &&
    was?.height === is?.height &&
    radiusIn(before.attributes) === radiusIn(attributes)
  )
}

function radiusIn(attributes: Readonly<GraphAttributes>): unknown {
  const style = attributes[GRAPHORA_STYLE_ATTRIBUTE]
  return isObject(style) ? style.radius : undefined
}

function isSameContent(
  before: Pick<GraphNode, 'label' | 'data' | 'attributes'>,
  item: RawNode | RawEdge
): boolean {
  return (
    before.label === item.label &&
    isSameValue(before.data, item.data) &&
    isSameValue(before.attributes, readItemAttributes(item) ?? {})
  )
}

function isSameValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true
  if (!isObject(a) || !isObject(b) || depth > MAX_DEPTH) return false
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b))
    return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) => Object.hasOwn(b, key) && isSameValue(a[key], b[key], depth + 1)
    )
  )
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Other objects, such as a Map, can hold more than their fields show. */
function isPlain(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value)
  return (
    prototype === null ||
    prototype === Object.prototype ||
    prototype === Array.prototype
  )
}
