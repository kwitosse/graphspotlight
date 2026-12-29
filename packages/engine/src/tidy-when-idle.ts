import type { TidyLayout, TidyPartsLayout } from '@graphspotlight/layouts'
import { isLayoutAbortError } from '@graphspotlight/layouts/runtime'

import type { GraphAnimationOptions } from './animation.js'
import type { GraphEngineLayoutHandle } from './engine-options.js'
import type { GraphEngine } from './graph-engine.js'
import type { GraphEngineRenderReason } from './lifecycle.js'

export interface TidyWhenIdleOptions<NodeData = unknown, EdgeData = unknown> {
  /**
   * From `createTidyLayout` or `createTidyPartsLayout`, with the layout that the
   * graph uses.
   */
  readonly layout:
    TidyLayout<NodeData, EdgeData> | TidyPartsLayout<NodeData, EdgeData>
  /** How long nobody has used the graph before each step. Defaults to 3000. */
  readonly idleMs?: number
  /** Defaults to true. `false` moves the nodes at once. */
  readonly animate?: boolean | GraphAnimationOptions
  /**
   * Receives an error of the layout, after which tidying up ends. Without it,
   * the error becomes an unhandled rejection.
   */
  readonly onError?: (error: unknown) => void
}

/** What a person or the app does, apart from layouts and their movements. */
const IN_USE: ReadonlySet<GraphEngineRenderReason> = new Set([
  'graph',
  'viewport',
  'interaction',
  'view',
  'manual'
] as const)

/**
 * Improves the picture in small steps while nobody uses the graph. Every change
 * of the data, the camera, the selection or the hovered item starts the waiting
 * time again and stops a step that is still being computed. It pauses when no
 * step helps any more, until the graph changes. Returns a function that ends it.
 */
export function tidyWhenIdle<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  {
    layout,
    idleMs = 3000,
    animate = true,
    onError
  }: TidyWhenIdleOptions<NodeData, EdgeData>
): () => void {
  if (typeof layout?.run !== 'function' || !('report' in layout))
    throw new TypeError(
      'tidyWhenIdle needs a layout from createTidyLayout() or createTidyPartsLayout().'
    )
  if (!Number.isFinite(idleMs) || idleMs < 0)
    throw new RangeError('idleMs must be a nonnegative finite number.')
  const state = engine['state']
  let active = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let search: GraphEngineLayoutHandle | undefined
  /** Set while the nodes move to the result of a step. */
  let isMoving = false
  /** The picture that no step improves, as far as this can tell. */
  let finished: string | undefined
  let isFinished = false
  let lowest = Infinity

  const describe = (): string => {
    const { sourceVersion, nodes, edges } = engine.viewSnapshot()
    return `${sourceVersion} ${nodes.length} ${edges.length}`
  }
  const wait = (): void => {
    clearTimeout(timer)
    if (active) timer = setTimeout(() => void step(), idleMs)
  }
  const isBusy = (): boolean =>
    // Nobody would see the movement, and it would only run on the way back.
    globalThis.document?.hidden ||
    state.motionOwners.size > 0 ||
    state.activeLayoutRuns.size > 0 ||
    state.simulation !== null
  const stop = (): void => {
    active = false
    clearTimeout(timer)
    search?.cancel()
    for (const unsubscribe of subscriptions) unsubscribe()
  }

  async function step(): Promise<void> {
    if (isBusy()) return wait()
    const { nodes } = engine.viewSnapshot()
    // Another layout made this picture, or nobody did.
    if (!state.arrangedTogether.pictureBefore(layout.name, nodes)?.length)
      return
    const picture = describe()
    if (isFinished) {
      isFinished = false
      finished = picture
    }
    if (picture === finished) return
    // New data still follows this picture, as if the automatic layout made it.
    const { arrangedTogether } = state
    const automatic = arrangedTogether['automatic']
    try {
      search = engine.startLayout(layout, { animate })
      const run = await search.finished
      search = undefined
      if (automatic) arrangedTogether['automatic'] = automatic
      const report = layout.report!
      const [before, after] =
        'costBefore' in report
          ? [report.costBefore, report.costAfter]
          : [report.crossingsBefore, report.crossingsAfter]
      // Pins and other rules of the engine can undo what a step has gained.
      isFinished = after >= before || before >= lowest
      lowest = isFinished ? Infinity : before
      isMoving = true
      await run.animation?.finished
    } catch (error) {
      if (!isLayoutAbortError(error)) {
        stop()
        if (onError) onError(error)
        else throw error
      }
    } finally {
      search = undefined
      isMoving = false
    }
    wait()
  }

  const noticeUse = (): void => {
    if (isMoving || state.publishingLayoutRun !== null) return
    lowest = Infinity
    search?.cancel()
    wait()
  }
  const subscriptions = [
    // Without a host, no render tells about new data.
    engine.on('graph:changed', noticeUse),
    engine.onAnyLifecycle((event) => {
      if (event.type === 'engine:destroyed') stop()
      else if (event.type === 'view:changed') noticeUse()
      else if (event.type === 'render:scheduled') {
        if (IN_USE.has(event.reason)) noticeUse()
      } else if (event.type === 'layout:completed') {
        if (event.runId === search?.runId) isMoving = true
        else if (!isMoving) wait()
      }
    })
  ]
  wait()
  return stop
}
