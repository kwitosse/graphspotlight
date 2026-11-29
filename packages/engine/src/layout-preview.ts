import type { LayoutNodePosition } from '@graphspotlight/layouts'
import type { GraphViewIdentity } from './view.js'
import type { GraphEngineLayoutRun } from './index.js'

export type GraphLayoutPreviewStatus =
  | 'computing'
  | 'preview'
  | 'applying'
  | 'applied'
  | 'discarded'
  | 'stale'
  | 'error'
  | 'restored'

/** Presentation scope is explicit: source serialization remains canonical. */
export interface GraphLayoutPreviewState {
  readonly runId: number
  readonly status: GraphLayoutPreviewStatus
  readonly sourceVersion: number | null
  readonly reason: string | null
  readonly positions: readonly LayoutNodePosition[]
  readonly view?: GraphViewIdentity
  readonly presentation: 'position-overlay'
}

export interface GraphLayoutPreviewHandle {
  readonly runId: number
  readonly ready: Promise<void>
  readonly finished: Promise<GraphEngineLayoutRun>
  getState(): GraphLayoutPreviewState
  /** Shares finished; revalidates ownership at the actual commit boundary. */
  apply(): Promise<GraphEngineLayoutRun>
  discard(): void
  /** Layout-only, one-shot restore; throws with a reason for incompatible bases. */
  restore(): void
}

/** Internal gate; all graph ownership and publications stay in GraphEngine. */
export function createLayoutPreviewGate() {
  let resolveReady!: () => void
  let rejectReady!: (error: unknown) => void
  let resolveApply!: () => void
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  const decision = new Promise<void>((resolve) => {
    resolveApply = resolve
  })
  void ready.catch(() => undefined)
  let status: GraphLayoutPreviewStatus = 'computing'
  let sourceVersion: number | null = null
  let reason: string | null = null
  let restore: (() => void) | null = null
  let positions: readonly LayoutNodePosition[] = Object.freeze([])
  let view: GraphViewIdentity | undefined
  return {
    ready,
    decision,
    present(
      version: number,
      candidate: readonly LayoutNodePosition[],
      identity?: GraphViewIdentity
    ) {
      if (status !== 'computing') return
      positions = Object.freeze(
        candidate.map((p) =>
          Object.freeze({ ...p, position: Object.freeze({ ...p.position }) })
        )
      )
      view = identity
      sourceVersion = version
      status = 'preview'
      resolveReady()
    },
    terminate(next: 'discarded' | 'stale' | 'error', message: string) {
      if (
        status !== 'computing' &&
        status !== 'preview' &&
        status !== 'applying'
      )
        return
      status = next
      reason = message
      rejectReady(new Error(message))
    },
    applied(action: () => void) {
      status = 'applied'
      restore = action
    },
    handle(
      runId: number,
      finished: Promise<GraphEngineLayoutRun>,
      cancel: () => void
    ): GraphLayoutPreviewHandle {
      return Object.freeze({
        runId,
        ready,
        finished,
        getState: () =>
          Object.freeze({
            runId,
            status,
            sourceVersion,
            reason,
            positions,
            ...(view ? { view } : {}),
            presentation: 'position-overlay' as const
          }),
        apply() {
          if (status === 'preview') {
            status = 'applying'
            resolveApply()
          } else if (status !== 'applying' && status !== 'applied') {
            const failed = Promise.reject<GraphEngineLayoutRun>(
              new Error(reason ?? 'Layout preview is not ready to apply.')
            )
            void failed.catch(() => undefined)
            return failed
          }
          return finished
        },
        discard() {
          if (
            status === 'computing' ||
            status === 'preview' ||
            status === 'applying'
          ) {
            status = 'discarded'
            reason = 'Layout preview was discarded.'
            rejectReady(new Error(reason))
            cancel()
          }
        },
        restore() {
          if (status !== 'applied' || restore === null)
            throw new Error(
              'No applied layout preview is available to restore.'
            )
          restore()
          restore = null
          status = 'restored'
        }
      })
    }
  }
}
export type LayoutPreviewGate = ReturnType<typeof createLayoutPreviewGate>
