import type { Point } from '@graphspotlight/core'
import type { ViewportPartial, ViewportState } from '@graphspotlight/renderer'
import { setViewport as updateViewport } from '@graphspotlight/renderer/internal'

import {
  createAnimationController,
  defaultAnimationScheduler,
  ease,
  prefersReducedMotion,
  type GraphAnimationHandle,
  type GraphAnimationOptions
} from './animation.js'
import { awaitsHostSize, constrainCamera } from './engine-camera.js'
import { currentLayoutArtifacts } from './engine-layout-artifacts.js'
import type { GraphEngineLayoutOptions } from './engine-options.js'
import { invalidateRegion } from './engine-position-work.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { EngineState } from './engine-state.js'
import { groupViewNodeId } from './grouped-view.js'

const DEFAULT_DURATION_MS = 500
/** A wave needs longer, because each node only moves for a part of the time. */
const WAVE_DURATION_MS = 700
/** Nodes and edges in view. Larger graphs show the new layout at once. */
const MAX_MOVING_ITEMS = 20_000
/** Drawing one step may take this long before the movement counts as jerky. */
const SMOOTH_FRAME_MS = 50
/** The movement ends early after this much time in slow steps in a row. */
const SLOW_FRAMES_MS = 100

type Camera = Pick<ViewportState, 'center' | 'zoom'>
type Route = readonly Point[]

/** What the screen showed last. */
interface Picture {
  readonly places: ReadonlyMap<string, Point>
  readonly routes: ReadonlyMap<string, Route>
  readonly camera: ViewportState
}

/**
 * Moves the drawing to a layout that the engine has already applied. Only the
 * drawing lags behind, so whatever ends it early leaves the finished layout.
 */
export interface LayoutTransition {
  /** Where the camera is going, or null once something else moved it. */
  readonly camera: ViewportState | null
  /** Sends the camera somewhere else, in step with the nodes. */
  aimCamera(camera: ViewportState): void
  /** Leaves the camera where it is, for example because a person took it. */
  releaseCamera(): void
  /** Reads the finished picture instead of the moving one. */
  readFinal<Value>(read: () => Value): Value
}

export interface PreparedLayoutTransition {
  start(): GraphAnimationHandle | undefined
}

/** The animation options, or null when this layout should appear at once. */
function transitionOptions<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  animate: GraphEngineLayoutOptions['animate']
): GraphAnimationOptions | null {
  if (!animate) return null
  const options = animate === true ? {} : animate
  const { nodes, edges } = runtime.engine.viewSnapshot()
  return options.durationMs === 0 ||
    (options.reducedMotion ?? prefersReducedMotion()) ||
    !runtime.mounted ||
    nodes.length + edges.length > MAX_MOVING_ITEMS ||
    awaitsHostSize(runtime)
    ? null
    : options
}

function readPicture<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): Picture | null {
  const { lastDrawn, heldPlaces } = runtime
  if (lastDrawn === null) return null
  const places = new Map<string, Point>()
  for (const { key, position, needsLayout } of lastDrawn.nodes)
    if (!needsLayout || heldPlaces?.has(key)) places.set(key, position)
  if (places.size === 0) return null
  const routes = new Map<string, Route>()
  for (const { key, route } of lastDrawn.edges)
    if (route) routes.set(key, route)
  return { places, routes, camera: lastDrawn.viewport }
}

/**
 * Keeps nodes that lost their positions where they were drawn, until the
 * animated layout is ready. They would wait at the origin otherwise.
 */
export function holdPicture<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  animate: GraphEngineLayoutOptions['animate']
): boolean {
  if (!transitionOptions(runtime, animate)) return false
  if (runtime.engine.viewSnapshot().nodes.every(({ position }) => position))
    return true
  const picture = readPicture(runtime)
  if (!picture) return false
  runtime.heldPlaces = picture.places
  runtime.renderSnapshotCache = null
  return true
}

/** Call this before the layout is applied, and `start` right after it. */
export function prepareLayoutTransition<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  animate: GraphEngineLayoutOptions['animate']
): PreparedLayoutTransition | null {
  const options = transitionOptions(runtime, animate)
  const picture = options && readPicture(runtime)
  if (!picture) return null
  // A movement that is already under way goes on without a pause.
  const easing =
    options.easing ?? (runtime.animation ? 'ease-out' : 'ease-in-out')
  return {
    start: () =>
      startTransition(runtime, picture, {
        ...options,
        easing,
        reducedMotion: false
      })
  }
}

function startTransition<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  picture: Picture,
  options: GraphAnimationOptions & { readonly easing: Easing }
): GraphAnimationHandle | undefined {
  // An observer of the applied layout may already have started something else.
  if (!runtime.mounted || runtime.animation || runtime.simulation) return
  const view = runtime.engine.viewSnapshot()
  const starts = startPlaces(view, picture.places)
  const moves: Move[] = []
  let moved = false
  for (const { key, position } of view.nodes) {
    if (!position) continue
    const from = starts.get(key) ?? position
    moves.push({ key, from, to: position })
    moved ||= from.x !== position.x || from.y !== position.y
  }
  const target = runtime.viewport
  const { center, zoom } = picture.camera
  let cameraFrom: Camera | null = sameCamera(picture.camera, target)
    ? null
    : { center, zoom }
  const bends = bentEdges(runtime, picture.routes, starts)
  const bent = bends.some(({ from, to }) =>
    from.some(({ x, y }, index) => x !== to[index].x || y !== to[index].y)
  )
  if (!moved && !bent && !cameraFrom) return
  const { easing } = options
  const path = choosePath(moves, easing)
  const { width, height } = target
  /** The share of the view that the nodes take up, seen from its middle. */
  const usedShare = (points: Iterable<Point>, { center, zoom }: Camera) => {
    let used = 0
    for (const { x, y } of points)
      used = Math.max(
        used,
        (Math.abs(x - center.x) * zoom * 2) / width,
        (Math.abs(y - center.y) * zoom * 2) / height
      )
    return used
  }
  // A path that is not straight can lead out of a view that shows everything.
  let mayUse = path
    ? Math.max(
        usedShare(
          moves.map(({ from }) => from),
          picture.camera
        ),
        usedShare(
          moves.map(({ to }) => to),
          target
        )
      )
    : Infinity

  let camera: ViewportState | null = target
  /** The share of the movement that was over when the camera got its aim. */
  let aimedAt = 0
  let time = 0
  let progress = 0
  let slowMs = 0
  let releaseMotion: (() => void) | undefined
  const clock = options.scheduler ?? defaultAnimationScheduler

  const moveCamera = (): void => {
    if (!camera || !cameraFrom) return
    const share = aimedAt === 1 ? 1 : (progress - aimedAt) / (1 - aimedAt)
    const next = { ...cameraBetween(cameraFrom, camera, share) }
    if (mayUse <= 1 && runtime.animationPositions)
      next.zoom *= Math.min(
        1,
        mayUse / usedShare(runtime.animationPositions.values(), next)
      )
    runtime.viewport = constrainCamera(
      runtime,
      updateViewport(runtime.viewport, {
        ...next,
        minZoom: Math.min(camera.minZoom, next.zoom),
        maxZoom: Math.max(camera.maxZoom, next.zoom)
      })
    )
  }
  const place = (): void => {
    runtime.animationPositions = new Map(
      moves.map(({ key, from, to }) => [
        key,
        Object.freeze(
          path ? path.at(from, to, time) : pointBetween(from, to, progress)
        )
      ])
    )
    runtime.animationRoutes = new Map(
      bends.map(({ key, from, to, sourceKey, targetKey }) => {
        const points = from.map((point, index) =>
          Object.freeze(
            path
              ? path.at(point, to[index], time)
              : pointBetween(point, to[index], progress)
          )
        )
        // Rounding must not detach an edge from its nodes.
        points[0] = runtime.animationPositions!.get(sourceKey) ?? points[0]
        points[points.length - 1] =
          runtime.animationPositions!.get(targetKey) ?? points.at(-1)!
        return [key, Object.freeze(points)]
      })
    )
    moveCamera()
    runtime.renderSnapshotCache = null
  }
  const finish = (): void => {
    if (runtime.layoutTransition !== transition) return
    if (camera && cameraFrom) {
      const { center, zoom, minZoom, maxZoom } = camera
      runtime.viewport = constrainCamera(
        runtime,
        updateViewport(runtime.viewport, { center, zoom, minZoom, maxZoom })
      )
    }
    runtime.animation = null
    runtime.layoutTransition = null
    runtime.animationPositions = null
    runtime.animationRoutes = null
    runtime.renderSnapshotCache = null
    const release = releaseMotion
    releaseMotion = undefined
    release?.()
    invalidateRegion(runtime, 'positions-changed')
  }
  const timing: GraphAnimationOptions = {
    durationMs: path?.isWave ? WAVE_DURATION_MS : DEFAULT_DURATION_MS,
    ...options,
    easing: 'linear'
  }
  const controller = createAnimationController(timing, {
    frame(share, final) {
      // The layout itself has already asked for the first picture.
      if (share === 0 || final) return
      time = share
      progress = ease(easing, time)
      releaseMotion ??= runtime.engine.acquireMotion('layout-animation')
      if (runtime.layoutTransition !== transition) return
      place()
      invalidateRegion(runtime, 'position-frame')
      if (runtime.layoutTransition !== transition) return
      const before = clock.now()
      runtime.engine.render()
      const spent = clock.now() - before
      slowMs = spent > SMOOTH_FRAME_MS ? slowMs + spent : 0
      // A few jerky pictures look worse than none, and they block the page.
      if (slowMs > SLOW_FRAMES_MS) controller.cancel()
    },
    complete(seal) {
      seal()
      finish()
      if (!runtime.destroyed && runtime.mounted) runtime.engine.render()
    },
    cancel() {
      finish()
      if (!runtime.destroyed) scheduleRenderIfMounted(runtime, 'layout')
    }
  })
  const transition: LayoutTransition = {
    get camera() {
      return camera
    },
    aimCamera(next) {
      const { center, zoom } = runtime.viewport
      cameraFrom = { center, zoom }
      camera = next
      aimedAt = progress
      // The new target may leave nodes out on purpose.
      mayUse = Infinity
      moveCamera()
    },
    releaseCamera() {
      if (camera && cameraFrom) {
        // The way may have needed wider zoom limits than the person has.
        const { minZoom, maxZoom } = camera
        runtime.viewport = updateViewport(runtime.viewport, {
          minZoom,
          maxZoom
        })
      }
      camera = null
    },
    readFinal(read) {
      const { animationPositions, animationRoutes } = runtime
      runtime.animationPositions = null
      runtime.animationRoutes = null
      runtime.renderSnapshotCache = null
      try {
        return read()
      } finally {
        runtime.animationPositions = animationPositions
        runtime.animationRoutes = animationRoutes
        runtime.renderSnapshotCache = null
      }
    }
  }
  runtime.animation = controller
  runtime.layoutTransition = transition
  place()
  controller.start()
  return Object.freeze({
    finished: controller.finished,
    cancel: controller.cancel
  })
}

interface Move {
  readonly key: string
  readonly from: Point
  readonly to: Point
}
type Easing = NonNullable<GraphAnimationOptions['easing']>
interface Path {
  /** Where a point is after this share of the time. */
  at(from: Point, to: Point, time: number): Point
  readonly isWave: boolean
}

/** How alike two pictures must be to count as turned or mirrored. */
const ALIKE = 0.8
/** The share of the time by which the last nodes of a wave start later. */
const WAVE_DELAY = 0.5

/**
 * On straight ways, a picture that turns shrinks to a point halfway, and one
 * that is mirrored, for example when a tree changes its direction, to a line.
 * So a turned picture turns, and a mirrored one changes in a wave from one end
 * to the other. Returns undefined when straight ways are fine.
 */
function choosePath(moves: readonly Move[], easing: Easing): Path | undefined {
  if (moves.length < 3) return undefined
  const start = middle(moves.map(({ from }) => from))
  const end = middle(moves.map(({ to }) => to))
  let [cos, sin, mirrorCos, mirrorSin, before, after] = [0, 0, 0, 0, 0, 0]
  for (const { from, to } of moves) {
    const [ax, ay] = [from.x - start.x, from.y - start.y]
    const [bx, by] = [to.x - end.x, to.y - end.y]
    cos += ax * bx + ay * by
    sin += ax * by - ay * bx
    mirrorCos += ax * bx - ay * by
    mirrorSin += ax * by + ay * bx
    before += ax * ax + ay * ay
    after += bx * bx + by * by
  }
  const size = Math.sqrt(before * after)
  const turned = Math.hypot(cos, sin)
  const mirrored = Math.hypot(mirrorCos, mirrorSin)
  if (Math.max(turned, mirrored) < ALIKE * size || size === 0) return undefined
  if (turned >= mirrored) {
    const angle = Math.atan2(sin, cos)
    if (Math.abs(angle) < Math.PI / 4) return undefined
    return {
      isWave: false,
      at: (from, to, time) => {
        const share = ease(easing, time)
        const center = pointBetween(start, end, share)
        const local = turn(
          pointBetween(
            { x: from.x - start.x, y: from.y - start.y },
            turn({ x: to.x - end.x, y: to.y - end.y }, -angle),
            share
          ),
          angle * share
        )
        return { x: center.x + local.x, y: center.y + local.y }
      }
    }
  }
  // Only the distance along the mirror tells when it is a node's turn.
  const axis = Math.atan2(mirrorSin, mirrorCos) / 2
  const along = ({ x, y }: Point) =>
    (x - start.x) * Math.cos(axis) + (y - start.y) * Math.sin(axis)
  const places = moves.map(({ from }) => along(from))
  const first = Math.min(...places)
  const length = Math.max(...places) - first
  if (length === 0) return undefined
  return {
    isWave: true,
    at: (from, to, time) => {
      const order = Math.min(1, Math.max(0, (along(from) - first) / length))
      const own = (time - order * WAVE_DELAY) / (1 - WAVE_DELAY)
      return pointBetween(from, to, ease(easing, Math.min(1, Math.max(0, own))))
    }
  }
}

const turn = ({ x, y }: Point, angle: number): Point => ({
  x: x * Math.cos(angle) - y * Math.sin(angle),
  y: x * Math.sin(angle) + y * Math.cos(angle)
})

/** True when a camera request names the place where the camera is going. */
export function isHeadingFor(
  { camera }: LayoutTransition,
  { center, zoom, minZoom, maxZoom }: ViewportPartial
): boolean {
  return (
    camera !== null &&
    (zoom === undefined || zoom === camera.zoom) &&
    (center === undefined ||
      (center.x === camera.center.x && center.y === camera.center.y)) &&
    (minZoom === undefined || minZoom === camera.minZoom) &&
    (maxZoom === undefined || maxZoom === camera.maxZoom)
  )
}

/**
 * New nodes grow out of what was there before: an opened group, the members of
 * a closed one, or else the nearest connected node.
 */
function startPlaces<NodeData, EdgeData>(
  view: ReturnType<EngineState<NodeData, EdgeData>['engine']['viewSnapshot']>,
  drawn: ReadonlyMap<string, Point>
): ReadonlyMap<string, Point> {
  const missing = new Set(
    view.nodes.flatMap(({ key }) => (drawn.has(key) ? [] : key))
  )
  if (missing.size === 0) return drawn
  const starts = new Map(drawn)
  const found: string[] = []
  const place = (key: string, point: Point): void => {
    if (!missing.delete(key)) return
    starts.set(key, point)
    found.push(key)
  }
  // Inner groups come later in the list than the groups around them.
  for (const group of [...(view.groups ?? [])].reverse()) {
    const key = groupViewNodeId(group.id)
    if (group.collapsed) {
      const members = group.sourceNodeKeys.flatMap(
        (member) => drawn.get(member) ?? []
      )
      if (members.length > 0) place(key, middle(members))
    } else {
      const closed = drawn.get(key)
      if (closed)
        for (const member of group.visibleNodeKeys) place(member, closed)
    }
  }
  const neighbors = new Map<string, string[]>()
  for (const { sourceKey, targetKey } of view.edges) {
    if (missing.has(targetKey)) append(neighbors, sourceKey, targetKey)
    if (missing.has(sourceKey)) append(neighbors, targetKey, sourceKey)
  }
  const queue = [...neighbors.keys()].filter((key) => starts.has(key))
  for (let index = 0; index < queue.length; index++)
    for (const key of neighbors.get(queue[index]) ?? []) {
      if (!missing.has(key)) continue
      place(key, starts.get(queue[index])!)
      queue.push(key)
    }
  return starts
}

const append = (
  lists: Map<string, string[]>,
  key: string,
  value: string
): void => {
  const list = lists.get(key)
  if (list) list.push(value)
  else lists.set(key, [value])
}

const middle = (points: readonly Point[]): Point => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length
})

/** Edges with bends before or after, each with as many points on both sides. */
function bentEdges<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  before: ReadonlyMap<string, Route>,
  starts: ReadonlyMap<string, Point>
) {
  const after = new Map(
    currentLayoutArtifacts(runtime).edgeRoutes?.map(({ key, points }) => [
      key,
      points
    ])
  )
  if (before.size === 0 && after.size === 0) return []
  const { nodes, edges } = runtime.engine.viewSnapshot()
  const ends = new Map(nodes.map(({ key, position }) => [key, position]))
  return edges.flatMap(({ key, sourceKey, targetKey }) => {
    const old = before.get(key)
    const next = after.get(key)
    const source = ends.get(sourceKey)
    const target = ends.get(targetKey)
    // A loop has no straight form that a bent one could grow out of.
    if ((!old && !next) || !source || !target || sourceKey === targetKey)
      return []
    const straight = [
      starts.get(sourceKey) ?? source,
      starts.get(targetKey) ?? target
    ]
    const [from, to] = matchPoints(old ?? straight, next ?? [source, target])
    return [{ key, sourceKey, targetKey, from, to }]
  })
}

/** Adds points to both lines, without changing their shape, until they pair up. */
function matchPoints(first: Route, second: Route): readonly [Route, Route] {
  if (first.length === second.length) return [first, second]
  const [a, b] = [lineShares(first), lineShares(second)]
  const shares = [...new Set([...a, ...b])].sort((x, y) => x - y)
  return [
    shares.map((share) => pointOnLine(first, a, share)),
    shares.map((share) => pointOnLine(second, b, share))
  ]
}

/** How far along the line each point is, from 0 to 1. */
function lineShares(line: Route): readonly number[] {
  let length = 0
  const lengths = line.map(({ x, y }, index) => {
    if (index > 0)
      length += Math.hypot(x - line[index - 1].x, y - line[index - 1].y)
    return length
  })
  return lengths.map((value, index) =>
    index === line.length - 1
      ? 1
      : length === 0
        ? index / (line.length - 1)
        : value / length
  )
}

function pointOnLine(
  line: Route,
  shares: readonly number[],
  share: number
): Point {
  const next = Math.max(
    1,
    shares.findIndex((value) => value >= share)
  )
  const span = shares[next] - shares[next - 1]
  return span === 0
    ? line[next]
    : pointBetween(
        line[next - 1],
        line[next],
        (share - shares[next - 1]) / span
      )
}

export const between = (from: number, to: number, share: number): number =>
  from === to ? from : from * (1 - share) + to * share

const pointBetween = (from: Point, to: Point, share: number): Point => ({
  x: between(from.x, to.x, share),
  y: between(from.y, to.y, share)
})

/**
 * Moves the visible area in a straight line, as the nodes do. A node that is in
 * view before and after then stays in view all the way. An even change of the
 * zoom level would cut nodes off in between.
 */
export const cameraBetween = (
  from: Camera,
  to: Camera,
  share: number
): Camera => ({
  center: pointBetween(from.center, to.center, share),
  zoom:
    from.zoom === to.zoom
      ? to.zoom
      : 1 / between(1 / from.zoom, 1 / to.zoom, share)
})

const sameCamera = (a: Camera, b: Camera): boolean =>
  a.zoom === b.zoom && a.center.x === b.center.x && a.center.y === b.center.y
