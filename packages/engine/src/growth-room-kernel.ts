import type {
  GraphNode,
  Point,
  RawGraphInput,
  RawNode
} from '@graphspotlight/core'
import type { LayoutEdgeRoute } from '@graphspotlight/layouts'

import { applyLayoutResult } from './engine-layout-artifacts.js'
import type { EngineState } from './engine-state.js'
import {
  centerShift,
  growInPlace,
  type GrowingNode,
  type NewSize
} from './grow-in-place.js'
import type { GrowthRoom } from './growth-room.js'
import { asideNodes, knownSize } from './held-pins.js'
import { prepareLayoutTransition } from './layout-transition.js'
import { stretchRoute } from './route-ends.js'

interface Size {
  readonly width: number
  readonly height: number
}

const isSame = (a: Point | null | undefined, b: Point | null | undefined) =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y)

export function createGrowthRoom<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GrowthRoom {
  /** The sizes that the picture had room for before anything grew. */
  const usual = new Map<string, Size>()
  /** The sizes in the last picture. */
  const last = new Map<string, Size>()
  /** Where nodes were before they moved aside. */
  const homes = new Map<string, Point>()
  /** Where all nodes were after the last move. Empty while nothing has moved. */
  const placed = new Map<string, Point>()
  /** Nodes that a person or the app placed since then. They stay. */
  const settled = new Set<string>()
  /** The nodes that existed when the first one moved. */
  let known: ReadonlySet<string> = new Set()
  let homeRoutes: readonly LayoutEdgeRoute[] | null = null
  let ownRoutes: readonly LayoutEdgeRoute[] | null = null
  let lastLayers: 'x' | 'y' | null = null
  let isQueued = false
  let isDelayed = false
  let isMoving = false
  let isStopped = false

  const rest = () => {
    homes.clear()
    placed.clear()
    settled.clear()
    homeRoutes = ownRoutes = null
  }

  /** Also remembers the size of nodes that did not have one yet. */
  const sizeOf = (node: Pick<GraphNode, 'key' | 'attributes'>) => {
    // Cards of a new graph can wait for their size.
    const size = knownSize(runtime, node) ?? last.get(node.key)
    if (size && !usual.has(node.key)) usual.set(node.key, size)
    return size
  }

  const readSizes = () => {
    usual.clear()
    last.clear()
    const state = runtime.viewRuntime.getState()
    if (state.status === 'stale') return
    for (const node of state.snapshot.nodes) {
      const size = sizeOf(node)
      if (size) last.set(node.key, size)
    }
  }

  // The browser calls this before it paints, so the new sizes and the first
  // step of the move are in the same picture.
  const request = () => {
    if (isQueued) return
    isQueued = true
    queueMicrotask(() => {
      isQueued = false
      if (!isStopped && !runtime.destroyed) settle()
    })
  }

  const settle = () => {
    const state = runtime.viewRuntime.getState()
    // These place the nodes themselves, with the new sizes.
    if (
      state.status === 'stale' ||
      runtime.simulation ||
      runtime.activeLayoutRuns.size > 0
    )
      return
    if (runtime.cameraAnimationActive && runtime.animation) {
      void runtime.animation.finished.then(request, request)
      return
    }
    const view = state.snapshot
    if (view.nodes.some(({ position }) => position === null)) return
    // Nothing moves under the pointer of a drag.
    isDelayed = runtime.interaction.draggingNodeId !== null
    if (isDelayed) return
    const isActive = placed.size > 0
    const keepsPlace = (key: string) => runtime.pins.has(key)

    const sizes = new Map<string, NewSize>()
    for (const node of view.nodes) {
      const size = sizeOf(node)
      const before = usual.get(node.key)
      if (
        size &&
        before &&
        (size.width !== before.width || size.height !== before.height)
      )
        sizes.set(node.key, { ...size, centered: keepsPlace(node.key) })
    }
    if (sizes.size === 0 && !isActive) return
    if (!isActive)
      known = new Set(
        runtime.engine.store.snapshot().nodes.map(({ key }) => key)
      )

    if (isActive)
      for (const { key, position } of view.nodes) {
        const place = placed.get(key)
        if (isSame(place, position)) continue
        homes.delete(key)
        // A node that was hidden is still at its place from before.
        if (place || !known.has(key)) settled.add(key)
      }
    const places = new Map(
      view.nodes.map(({ key, position }) => {
        const home = homes.get(key)
        if (home && !keepsPlace(key)) return [key, home]
        const before = usual.get(key)
        const size = last.get(key)
        if (!settled.has(key) || !before || !size || keepsPlace(key))
          return [key, position!]
        const shift = centerShift(
          before,
          { ...size, centered: false },
          lastLayers
        )
        return [key, { x: position!.x - shift.x, y: position!.y - shift.y }]
      })
    )
    const bodies: GrowingNode[] = asideNodes(runtime, view, places).map(
      (node) => ({
        ...node,
        ...usual.get(node.key),
        fixed: keepsPlace(node.key) || settled.has(node.key)
      })
    )

    const { edgeRoutes } = runtime.layoutArtifacts
    if (!isActive || edgeRoutes !== ownRoutes) homeRoutes = edgeRoutes
    const routes = homeRoutes?.map((route) => ({
      ...route,
      points: route.points.map(({ x, y }) => ({ x, y }))
    }))
    lastLayers = growInPlace(
      bodies,
      sizes,
      routes?.map(({ points }) => points) ?? [],
      view.edges
    )

    const jumps = new Map<string, Point>()
    for (const node of view.nodes) {
      const before = last.get(node.key)
      const size = sizeOf(node)
      if (!size) continue
      last.set(node.key, size)
      if (before && !keepsPlace(node.key))
        jumps.set(
          node.key,
          centerShift(before, { ...size, centered: false }, lastLayers)
        )
    }
    move(view, bodies, places, routes, jumps)
    if (sizes.size === 0) rest()
  }

  const move = (
    view: ReturnType<typeof runtime.engine.viewSnapshot>,
    bodies: readonly GrowingNode[],
    places: ReadonlyMap<string, Point>,
    routes: readonly LayoutEdgeRoute[] | undefined,
    jumps: ReadonlyMap<string, Point>
  ) => {
    const targets = new Map(bodies.map(({ key, x, y }) => [key, { x, y }]))
    const positions = view.nodes.flatMap(({ id, key, position }) => {
      const target = targets.get(key)
      return !target || isSame(target, position)
        ? []
        : { ...runtime.arranged.get(key), id, key, position: target }
    })
    homes.clear()
    placed.clear()
    for (const { key } of view.nodes) {
      const target = targets.get(key)!
      placed.set(key, target)
      const home = places.get(key)!
      if (!isSame(home, target)) homes.set(key, home)
    }
    if (positions.length === 0) return
    const edges = new Map(view.edges.map((edge) => [edge.key, edge]))
    const nextRoutes =
      routes &&
      Object.freeze(
        routes.map((route, index) => {
          const edge = edges.get(route.key)
          const source = edge && targets.get(edge.sourceKey)
          const target = edge && targets.get(edge.targetKey)
          // Hidden edges wait for their nodes, and loops follow them.
          if (!source || !target || edge.sourceKey === edge.targetKey)
            return homeRoutes![index]
          return Object.freeze({
            ...route,
            points: Object.freeze(
              stretchRoute(stretchRoute(route.points, source), target, true)
            )
          })
        })
      )
    const transition = prepareLayoutTransition(runtime, true, jumps)
    isMoving = true
    try {
      applyLayoutResult(runtime, { positions, bounds: null })
    } finally {
      isMoving = false
    }
    if (nextRoutes) {
      runtime.keepsUnmovedRoutes = true
      runtime.layoutArtifacts = Object.freeze({
        provenance: null,
        labelPlacements: null,
        edgeRoutes: nextRoutes
      })
      ownRoutes = nextRoutes
      runtime.reroutes = null
      runtime.routedFor = {
        nodes: runtime.engine.viewSnapshot().nodes,
        geometry: runtime.layoutGeometry
      }
      runtime.renderSnapshotCache = null
    }
    transition?.start()
    if (runtime.mounted && !runtime.rendering) runtime.engine.render()
  }

  readSizes()
  const stops = [
    runtime.engine.on('graph:changed', ({ reason }) => {
      if (reason !== 'position:update') request()
    }),
    runtime.engine.onLifecycle('view:changed', ({ reason }) => {
      if (reason !== 'source') request()
    }),
    runtime.engine.onLifecycle('nodes:moved', () => {
      if (isDelayed) request()
    })
  ]

  return {
    sizesChanged: request,
    arranged() {
      if (isMoving) return
      rest()
      readSizes()
    },
    withMoves(graph: RawGraphInput<never, never>) {
      if (homes.size === 0 || !Array.isArray(graph?.nodes)) return graph
      let changed = false
      const nodes = graph.nodes.map((node: RawNode<never>) => {
        const key = String(node?.id)
        const home = node?.position && homes.get(key)
        if (!home || !isSame(home, node.position)) return node
        changed = true
        return { ...node, position: placed.get(key)! }
      })
      return changed ? { ...graph, nodes } : graph
    },
    stop() {
      isStopped = true
      for (const stop of stops) stop()
    }
  } as GrowthRoom
}
