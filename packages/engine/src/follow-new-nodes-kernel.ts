import type { GraphSnapshot } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'

import { defaultAnimationScheduler, prefersReducedMotion } from './animation.js'
import { cameraToShow, type Camera } from './camera-to-show.js'
import { sceneExtentItems, visibleNodeKeys } from './engine-camera.js'
import type { GraphFollowNewNodesOptions } from './follow-new-nodes.js'
import type { GraphEngine } from './graph-engine.js'

const samePlace = (a: Camera, b: Camera) =>
  a.zoom === b.zoom && a.center.x === b.center.x && a.center.y === b.center.y

/**
 * The part of `createNewNodeFollower` that runs while it is on. `before` is the
 * graph from the moment it was turned on. Returns a function that ends it.
 */
export function followNewNodes<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  state: { readonly options: GraphFollowNewNodesOptions; paused: boolean },
  before: GraphSnapshot
): () => void {
  const runtime = engine['state']
  const { now, requestFrame, cancelFrame } = defaultAnimationScheduler
  let frame: { readonly handle: unknown } | undefined
  /** All nodes that were there at the last look. Unset before the first layout. */
  let known: ReadonlySet<string> | undefined
  /** New nodes that the camera has not reached. */
  const waiting = new Set<string>()
  /** The camera as the follower last saw or set it. */
  let seen: Camera = engine.getViewport()
  /** The data changed since the last look. */
  let changed = true
  let hadGraph = false
  let move: ReturnType<typeof createMove> | undefined
  let releaseMotion: (() => void) | undefined
  /** What the current move was planned for. */
  let planned: readonly unknown[] = []

  const endMove = () => {
    move = undefined
    planned = []
    const release = releaseMotion
    releaseMotion = undefined
    release?.()
  }
  const forget = () => {
    waiting.clear()
    endMove()
  }

  /** Adds the nodes that came with the last data updates to `waiting`. */
  const look = (graph: GraphSnapshot) => {
    if (graph.nodes.length > 0 && !graph.nodes.some((node) => node.position))
      return
    const keys = new Set(graph.nodes.map(({ key }) => key))
    if (known && graph.nodes.some(({ key }) => known!.has(key))) {
      for (const key of keys) if (!known.has(key)) waiting.add(key)
    } else {
      // The first graph, or another one. The layout decides what it shows.
      forget()
      if (hadGraph) state.paused = false
    }
    changed = false
    hadGraph = true
    known = keys.size > 0 ? keys : undefined
  }

  /** Decides where the camera has to go. */
  const plan = (viewport: ViewportState) => {
    const visible = visibleNodeKeys(runtime, waiting)
    const drawn = sceneExtentItems(runtime, visible)
    const { padding = 40, maxZoom = Infinity } = state.options
    const { items, camera } = cameraToShow(runtime, viewport, drawn, {
      padding,
      maxZoom
    })
    // Nodes that a layout has not placed yet stay in the list, too.
    waiting.clear()
    for (const key of visible) waiting.add(key)
    for (const { key } of drawn) waiting.delete(key)
    for (const { key } of items) waiting.add(key)
    if (!camera) return endMove()
    move ??= createMove(viewport, now())
    move.target = camera
  }

  const step = () => {
    frame = undefined
    const { animation, simulation, activeLayoutRuns } = runtime
    const viewport = engine.getViewport()
    if (!samePlace(seen, viewport)) {
      // A person, the app or the fit of a layout moved the camera. That wins.
      if (changed && activeLayoutRuns.size === 0) look(engine.snapshot())
      seen = viewport
      forget()
      return
    }
    const busy =
      animation !== null ||
      simulation !== null ||
      activeLayoutRuns.size > 0 ||
      engine.getInteractionState().draggingNodeId !== null
    if (!busy && changed) look(engine.snapshot())
    if (state.paused || viewport.width < 2 || viewport.height < 2) {
      if (state.paused) forget()
      return
    }
    if (!busy && waiting.size > 0) {
      const { width, height } = viewport
      const inputs = [engine.viewSnapshot(), state.options, width, height]
      if (inputs.some((input, i) => input !== planned[i])) {
        plan(viewport)
        planned = inputs
      }
    }
    if (move && animation === null) {
      const { durationMs = 400 } = state.options
      const { camera, done } = move.advance(
        now(),
        prefersReducedMotion() ? 0 : durationMs
      )
      if (!done) releaseMotion ??= engine.acquireMotion('follow-new-nodes')
      seen = engine.setViewport(camera)
      if (done) forget()
    }
    if (busy || move) request()
  }
  const request = () => {
    frame ??= { handle: requestFrame(step) }
  }

  const stops = [
    engine.onAny(() => {
      // Only a camera that moves after the new data counts as its answer.
      if (!changed && !move) seen = engine.getViewport()
      changed = true
    }),
    engine.onLifecycle('render:after', () => {
      if (engine.getViewport() === runtime.wholeGraphViewport)
        state.paused = false
      if (move || waiting.size > 0 || changed) request()
      else seen = engine.getViewport()
    }),
    engine.onLifecycle('engine:destroyed', () => stop())
  ]
  const stop = () => {
    for (const end of stops) end()
    if (frame) cancelFrame(frame.handle)
    frame = undefined
    forget()
  }
  look(before)
  if (engine.store.getVersion() !== before.version) changed = true
  request()
  return stop
}

/**
 * A camera move that keeps its speed when the target changes, so that a stream
 * of new nodes gives one smooth move. It slows down before the target and never
 * goes past it.
 */
function createMove({ center, zoom }: Camera, start: number) {
  let last = start
  const values = [center.x, center.y, Math.log(zoom)]
  const speeds = [0, 0, 0]
  const move = {
    target: { center, zoom } as Camera,
    advance(
      time: number,
      durationMs: number
    ): { camera: Camera; done: boolean } {
      const { target } = move
      const goals = [target.center.x, target.center.y, Math.log(target.zoom)]
      // A tab in the background gets no frames. It must not jump later.
      const passed = Math.min(100, Math.max(0, time - last))
      last = time
      // A critically damped spring has one percent of the way left here.
      const rate = durationMs > 0 ? 6.6 / durationMs : Infinity
      const decay = rate === Infinity ? 0 : Math.exp(-rate * passed)
      goals.forEach((goal, i) => {
        const distance = values[i] - goal
        let pull = decay === 0 ? 0 : speeds[i] + rate * distance
        if (pull * distance <= 0) pull = 0
        const left = (distance + pull * passed) * decay
        values[i] = goal + left
        speeds[i] = decay === 0 ? 0 : pull * decay - rate * left
      })
      // Rounding must not look like a new zoom.
      const pixels = values[2] === goals[2] ? target.zoom : Math.exp(values[2])
      const isThere = [pixels, pixels, 300].every(
        (scale, i) =>
          Math.abs(values[i] - goals[i]) * scale < 0.3 &&
          Math.abs(speeds[i]) * scale < 0.02
      )
      return isThere
        ? { camera: target, done: true }
        : {
            camera: { center: { x: values[0], y: values[1] }, zoom: pixels },
            done: false
          }
    }
  }
  return move
}
