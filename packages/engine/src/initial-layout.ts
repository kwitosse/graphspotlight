import type { GraphLayout } from '@graphspotlight/layouts'

import type { GraphStructure } from './arranged-nodes.js'
import { groupViewNodeId } from './grouped-view.js'
import {
  awaitsHostSize,
  FIT_MAX_ZOOM,
  FIT_PADDING,
  hasRoomFor,
  resolveLayoutFit
} from './engine-camera.js'
import { measureContainer } from './container-size.js'
import type {
  GraphEngineLayoutHandle,
  GraphEngineLayoutOptions,
  GraphEngineLayoutRun,
  GraphEngineScopedLayoutOptions
} from './engine-options.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { GraphEngine } from './graph-engine.js'
import type { EngineState } from './engine-state.js'
import { holdPicture } from './layout-transition.js'
import { MANY_NODES, nextTask } from './next-task.js'
import { openOverview } from './overview.js'

// The boxes and names of open groups reach past their nodes.
const GROUP_FIT_PADDING = 80

// Kept after loading, because a repeated import() finishes a task later. A host
// that rebuilds its engine on every render would then restart without end.
let kernel: typeof import('./initial-layout-kernel.js') | undefined

/** The new groups end this run, and the next one arranges them. */
const untilEnded = (signal: AbortSignal | undefined): Promise<never> =>
  new Promise((_, reject) => {
    const end = () => {
      const reason: unknown = signal?.reason
      reject(reason instanceof Error ? reason : new Error('New groups came.'))
    }
    if (signal?.aborted) end()
    else signal?.addEventListener('abort', end, { once: true })
  })

/** Controls the automatic first layout, including its restarts. */
export interface GraphInitialLayoutHandle {
  /**
   * Resolves with `null` when the application placed the nodes in the meantime,
   * for example with its own layout.
   */
  readonly finished: Promise<GraphEngineLayoutRun | null>
  cancel(): void
}

/**
 * Starts `createInitialLayout` from the layouts package when nothing has placed
 * the nodes yet. It is deterministic and does not block the page for long.
 * Without positions, every node is drawn at the origin and the graph looks
 * like a single node.
 *
 * Returns `undefined` when any node has a position, when the graph has fewer
 * than two nodes, or when a layout or simulation is already running. The
 * result is framed unless `fitToView` is set or the host is too small. A host
 * without a size, for example in a hidden tab, is framed once it has one. The
 * framework bindings use this when the application supplies no layout.
 *
 * Pinned nodes keep their place and do not count as placed.
 *
 * With `rearrange`, it also starts when some nodes are already placed, for
 * example after a filter revealed more of them. Placed nodes are its starting
 * point and can move.
 *
 * After `engine.loadGraph()` replaced a graph that this layout had arranged, the
 * nodes stay close to where they were, so that people recognize the picture.
 *
 * With `nodeIds` and `rearrange`, it arranges only these nodes.
 *
 * It starts again when the graph, its filters or measured node sizes change
 * before it has finished.
 */
export function startInitialLayout<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  {
    rearrange = false,
    ...options
  }: GraphEngineScopedLayoutOptions & { readonly rearrange?: boolean } = {}
): GraphInitialLayoutHandle | undefined {
  const state = engine['state']
  const layout: GraphLayout<NodeData, EdgeData> & {
    structure?: GraphStructure
  } = {
    name: 'force',
    capabilities: {
      abortSignal: true,
      nodeGeometry: 'optional',
      // Measuring every text of a large graph would keep the page waiting.
      get labelRoom() {
        return engine.snapshot().nodes.length <= 100
      }
    },
    async run(input, context) {
      if (
        !rearrange &&
        !options.nodeIds &&
        (await openOverview(state, context?.signal))
      )
        await untilEnded(context?.signal)
      if (context?.fixedNodes && !rearrange) {
        // Pinned nodes alone are no picture to start from.
        const nodes = input.nodes.map((node) => ({ ...node, position: null }))
        input = { ...input, nodes }
      }
      kernel ??= await import('./initial-layout-kernel.js')
      // What starts the layout, such as opening a group, takes its time already.
      if (input.nodes.length > MANY_NODES) await nextTask()
      const groups = kernel.groupsWithin(input, engine.viewSnapshot().groups)
      layout.structure = kernel.describeStructure(input, context, groups)
      return kernel
        .createFirstLayout<NodeData, EdgeData>(
          groups,
          options.nodeIds ? undefined : state.arrangedTogether.previous,
          layout.structure,
          {
            arrangedTogether: state.arrangedTogether,
            get groupPlaces() {
              return state.viewRuntime['syntheticPositions']
            },
            nodePlace: (key) => engine.store.getNode(key)?.position,
            groupKey: groupViewNodeId
          },
          // A part need not have the shape of the view.
          options.nodeIds ? undefined : context?.viewSize,
          options.compactness
        )
        .run(input, context)
    }
  }
  state.arrangedTogether.automaticLayout = layout
  const start = (
    startOptions: GraphEngineScopedLayoutOptions
  ): GraphEngineLayoutHandle | undefined => {
    const { nodes } = engine.snapshot()
    const isPinned = (node: (typeof nodes)[number]) =>
      node.position !== null && state.pins.has(node.key)
    if (
      nodes.length < 2 ||
      nodes.every(isPinned) ||
      (!rearrange &&
        nodes.some((node) => node.position !== null && !isPinned(node)))
    )
      return undefined
    const { activeLayouts, simulation } = engine.getDiagnostics().runtime
    if (activeLayouts > 0 || simulation !== null) return undefined
    if (state.animation !== null && !state.layoutTransition) return undefined
    const { width, height } = engine.getViewport()
    const wanted = engine
      .viewSnapshot()
      .groups?.some((group) => !group.collapsed)
      ? GROUP_FIT_PADDING
      : FIT_PADDING
    // Without a size, the engine fits as soon as the host gets one.
    const side = awaitsHostSize(state) ? Infinity : Math.min(width, height)
    const padding = side > 4 * wanted ? wanted : FIT_PADDING
    const fits = side > 2 * padding
    return engine.startLayout(state.chosenLayout ?? layout, {
      ...startOptions,
      fitToView:
        options.fitToView ??
        (fits &&
          !options.nodeIds && {
            padding,
            extent: 'rendered',
            maxZoom: FIT_MAX_ZOOM
          })
    })
  }

  // Runs that something else ended, as opposed to runs that failed.
  const interrupted = new Set<number>()
  const stopListening = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'layout:stale' ||
      (event.type === 'layout:cancelled' && event.reason !== 'destroyed')
    )
      interrupted.add(event.runId)
  })
  let job: GraphEngineLayoutHandle | undefined
  try {
    job = start(options)
  } finally {
    if (job === undefined) stopListening()
  }
  if (job === undefined) return undefined
  // An animated layout starts from the picture that is on screen.
  const reveal =
    options.nodeIds || holdPicture(state, options.animate)
      ? () => {}
      : concealGraph(state)
  let cancelled = false
  const finish = async (): Promise<GraphEngineLayoutRun | null> => {
    try {
      while (job !== undefined) {
        try {
          return await job.finished
        } catch (error) {
          if (cancelled || !interrupted.has(job.runId)) throw error
          // The position revision only described the first start.
          job = start({ ...options, expectedPositionRevision: undefined })
        }
      }
      return null
    } finally {
      stopListening()
      reveal()
    }
  }
  const finished = finish()
  void finished.catch(() => undefined)
  return Object.freeze({
    finished,
    cancel() {
      cancelled = true
      job?.cancel()
    }
  })
}

/**
 * Brings a graph with its own positions into view when it is first shown.
 * Call it once, right after mounting, when the application has not set a
 * camera. A layout frames its own result, so this stands back while one runs.
 *
 * It frames the whole graph, unless `fitToView` is `false`. While the graph is empty, filtered out, not placed yet or its host has
 * no room, it waits. It moves the camera at most once, and never after
 * something else has moved it.
 *
 * With `afterLayout`, it waits for the first layout that the application runs.
 * It then frames the result if a node would be cut off. A layout with its own
 * `fitToView` needs no help. A host without a size is framed once it has one.
 */
export function frameInitialGraph<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  {
    fitToView,
    afterLayout = false
  }: Pick<GraphEngineLayoutOptions, 'fitToView'> & {
    readonly afterLayout?: boolean
  } = {}
): { readonly pending: boolean } {
  const { center, zoom } = engine.getViewport()
  const cameraMoved = () => {
    const now = engine.getViewport()
    return (
      now.zoom !== zoom ||
      now.center.x !== center.x ||
      now.center.y !== center.y
    )
  }
  const fit = resolveLayoutFit(fitToView || true, Infinity)
  const padding = (side: 'top' | 'right' | 'bottom' | 'left') =>
    typeof fit.padding === 'number' ? fit.padding : (fit.padding?.[side] ?? 0)

  /** Returns true once there is nothing left to do. */
  const settle = (): boolean => {
    if (cameraMoved()) return true
    const { activeLayouts, simulation } = engine.getDiagnostics().runtime
    if (activeLayouts > 0 || simulation !== null) return true
    const { width, height } = engine.getViewport()
    const container = engine['state'].mountOwner?.container
    if (
      !container ||
      measureContainer(container) === null ||
      width <= padding('left') + padding('right') ||
      height <= padding('top') + padding('bottom')
    )
      return false
    const placed = engine
      .viewSnapshot()
      .nodes.flatMap(({ position }) => position ?? [])
    if (placed.length === 0) return false
    engine.fitToView(fit)
    return true
  }

  if (afterLayout) {
    let waiting = fitToView === undefined
    if (waiting) {
      const stop = engine.onAnyLifecycle(({ type }) => {
        if (type === 'layout:completed') {
          waiting = false
          stop()
          if (cameraMoved()) return
          const state = engine['state']
          // In a hidden tab, that shows once the host gets its size.
          if (!hasRoomFor(state.viewport, fit))
            state.fitWhenSized = { ...fit, when: () => isCutOff(engine) }
          else if (isCutOff(engine)) engine.fitToView(fit)
          // As good as framed, until it gets larger or the view smaller.
          else
            state.lastFit ??= {
              viewport: state.viewport,
              options: fit,
              ofLayout: true,
              when: () => isCutOff(engine)
            }
        } else if (type === 'layout:error') {
          waiting = false
          stop()
        }
      })
    }
    return {
      get pending() {
        return (
          (waiting || !!engine['state'].fitWhenSized?.when) && !cameraMoved()
        )
      }
    }
  }

  let settled = fitToView === false || settle()
  if (!settled) {
    const stop = engine.onLifecycle('render:after', () => {
      if (settled) return
      // A fit renders again, so close the door before it can come back here.
      settled = true
      settled = settle()
      if (settled) stop()
    })
  }
  return {
    get pending() {
      return !settled && !cameraMoved()
    }
  }
}

/** Whether a placed node reaches out of a view that has a size. */
function isCutOff<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): boolean {
  const { center, zoom, width, height } = engine.getViewport()
  if (Math.min(width, height) <= 2 * FIT_PADDING) return false
  const { nodes } =
    engine['state'].layoutGeometry ?? engine.createLayoutGeometry()
  const sizes = new Map(nodes.map(({ key, size }) => [key, size]))
  return engine.viewSnapshot().nodes.some(({ key, position }) => {
    const size = sizes.get(key) ?? { width: 0, height: 0 }
    return (
      position !== null &&
      (Math.abs(position.x - center.x) + size.width / 2 > width / 2 / zoom ||
        Math.abs(position.y - center.y) + size.height / 2 > height / 2 / zoom)
    )
  })
}

/** The elements a renderer draws on, without those of the application. */
export const drawingsIn = (host: Element | undefined): HTMLElement[] =>
  Array.from(host?.children ?? []).filter(
    (child): child is HTMLElement =>
      child.tagName === 'CANVAS' || child.hasAttribute('data-graphora-renderer')
  )

/**
 * Hides the drawing while the layout loads, because every node still sits at
 * the origin. Elements the application added to the host stay visible.
 */
function concealGraph<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): () => void {
  const drawing = drawingsIn(runtime.mountOwner?.container)
  const owner = (runtime.concealment = {
    skipped: runtime.concealment?.skipped === true
  })
  for (const element of drawing) element.style.visibility = 'hidden'
  return () => {
    // A newer initial layout keeps the drawing hidden until it settles.
    if (runtime.concealment !== owner) return
    runtime.concealment = null
    for (const element of drawing) element.style.visibility = ''
    if (owner.skipped) scheduleRenderIfMounted(runtime, 'layout')
  }
}
