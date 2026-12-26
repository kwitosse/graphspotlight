import type { FitBoundsOptions } from '@graphspotlight/renderer'

import type { GraphEngine } from './graph-engine.js'

/** How the camera follows new nodes. */
export interface GraphFollowNewNodesOptions {
  /** Room around the new nodes in pixels. Defaults to 40. */
  readonly padding?: FitBoundsOptions['padding']
  /** About how long a move takes. Defaults to 400. 0 jumps. */
  readonly durationMs?: number
  /** A move also zooms out to this zoom when the camera is closer. */
  readonly maxZoom?: number
}

/**
 * Who moved the camera: a person, the app through a prop or method, or a layout
 * that fits the graph or keeps a node in its place.
 */
export type GraphViewportChangeSource = 'user' | 'app' | 'layout'

export interface GraphNewNodeFollower {
  /** `false` turns it off. Turning it on again also ends a pause. */
  update(options: boolean | GraphFollowNewNodesOptions | undefined): void
  /** Call it when a person has moved the camera. It pauses the following. */
  pause(): void
  /** Continues after a pause. `engine.fitToView()` does the same. */
  resume(): void
  dispose(): void
}

// Kept after loading, so that later graphs start without a delay.
let kernel: typeof import('./follow-new-nodes-kernel.js') | undefined

/**
 * Keeps nodes that data updates add in view. The camera moves only when they
 * are not visible yet, as little as needed, and never closer. It starts off,
 * and the framework components use it for their `followNewNodes` prop.
 */
export function createNewNodeFollower<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>
): GraphNewNodeFollower {
  const state = {
    options: {} as GraphFollowNewNodesOptions,
    paused: false
  }
  let stop: (() => void) | undefined
  const turnOff = () => {
    stop?.()
    stop = undefined
  }
  return {
    update(options) {
      if (!options) return turnOff()
      state.options = options === true ? {} : options
      if (stop) return
      state.paused = false
      const before = engine.snapshot()
      const start = () => (stop = kernel!.followNewNodes(engine, state, before))
      if (kernel) {
        start()
        return
      }
      const loading = (stop = () => undefined)
      void import('./follow-new-nodes-kernel.js').then((loaded) => {
        kernel = loaded
        if (stop === loading && !engine['state'].destroyed) start()
      })
    },
    pause: () => void (state.paused = true),
    resume: () => void (state.paused = false),
    dispose: turnOff
  }
}
