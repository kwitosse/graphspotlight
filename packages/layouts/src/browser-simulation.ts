import type { GraphSnapshot } from '@graphora/core'
import type { BrowserWorkerLike } from './browser-worker.js'
import {
  createForceSimulation,
  resolveForceSimulationBudgets,
  type ForceSimulationOptions
} from './force-simulation.js'
import type {
  SimulationSource,
  SimulationFrame,
  SimulationSession,
  SimulationContext,
  SimulationStep
} from './simulation.js'
import type { LayoutInput } from './types.js'

export interface BrowserWorkerForceSimulationOptions extends ForceSimulationOptions {
  readonly workerFactory?: (url: URL) => SimulationWorkerLike
  /** Each init/step has a finite deadline, default 10 seconds, maximum 60 seconds. */
  readonly timeoutMs?: number
}
export interface SimulationWorkerLike extends BrowserWorkerLike {
  removeEventListener(
    type: 'message' | 'error' | 'messageerror',
    listener: EventListener
  ): void
}
export type ForceSimulationWorkerRequest =
  | {
      readonly type: 'init'
      readonly sequence: 0
      readonly snapshot: GraphSnapshot
      readonly context: Omit<SimulationContext, 'signal'>
      readonly options: ForceSimulationOptions
    }
  | {
      readonly type: 'step'
      readonly sequence: number
      readonly request: SimulationStep
    }
export type ForceSimulationWorkerResponse =
  | {
      readonly type: 'frame'
      readonly sequence: number
      readonly frame: SimulationFrame
    }
  | {
      readonly type: 'error'
      readonly sequence: number
      readonly message: string
    }

/** One persistent owned Worker per session, never shared with the one-shot adapter. */
export function createBrowserWorkerForceSimulation<N = unknown, E = unknown>(
  options: BrowserWorkerForceSimulationOptions = {}
): SimulationSource<N, E> {
  const { workerFactory, timeoutMs = 10000, ...numericalOptions } = options
  createForceSimulation(numericalOptions) // Preflight scalar options before allocating a Worker.
  const budgets = resolveForceSimulationBudgets(numericalOptions)
  const transportOptions = Object.freeze({
    ...numericalOptions,
    center: Object.freeze({ ...(numericalOptions.center ?? { x: 0, y: 0 }) })
  })
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60000)
    throw new RangeError(
      'Simulation Worker timeout must be within (0, 60000] ms.'
    )
  return Object.freeze({
    name: 'force-simulation-worker',
    async createSession(input: LayoutInput<N, E>, context: SimulationContext) {
      if (context.signal?.aborted)
        throw new Error('Simulation initialization aborted.')
      if (
        input.nodes.length > budgets.maxNodes ||
        input.edges.length > budgets.maxEdges
      )
        throw new RangeError('Force simulation exceeds its node/edge budget.')
      const worker: SimulationWorkerLike = workerFactory
        ? workerFactory(new URL('./simulation-worker.js', import.meta.url))
        : new Worker(new URL('./simulation-worker.js', import.meta.url), {
            type: 'module',
            name: 'graphora-force-simulation'
          })
      let disposed = false
      let rejectFailure!: (error: unknown) => void
      const failure = new Promise<never>((_, reject) => {
        rejectFailure = reject
      })
      // Init failures also reject createSession; no returned owner exists yet.
      void failure.catch(() => {})
      let pending: {
        sequence: number
        timer: ReturnType<typeof setTimeout>
        resolve(frame: SimulationFrame): void
        reject(error: unknown): void
      } | null = null
      const dispose = (): void => {
        if (disposed) return
        disposed = true
        const owned = pending
        pending = null
        if (owned) {
          clearTimeout(owned.timer)
          owned.reject(new Error('Simulation Worker disposed.'))
        }
        const errors: unknown[] = []
        for (const cleanup of [
          () => context.signal?.removeEventListener('abort', onAbort),
          () =>
            worker.removeEventListener('message', onMessage as EventListener),
          () => worker.removeEventListener('error', onError as EventListener),
          () => worker.removeEventListener('messageerror', onMessageError),
          () => worker.terminate()
        ]) {
          try {
            cleanup()
          } catch (error) {
            errors.push(error)
          }
        }
        if (errors.length)
          throw new AggregateError(errors, 'Simulation Worker cleanup failed.')
      }
      const fail = (error: unknown): void => {
        if (disposed) return
        rejectFailure(error)
        const owned = pending
        pending = null
        if (owned) {
          clearTimeout(owned.timer)
          owned.reject(error)
        }
        // DOM event callbacks must not leak exceptions after their promise/health
        // channel has already reported the failure. Cleanup attempts every owner.
        try {
          dispose()
        } catch {
          /* failure already reported */
        }
      }
      const send = (
        message: ForceSimulationWorkerRequest
      ): Promise<SimulationFrame> => {
        if (disposed || pending)
          return Promise.reject(
            new Error('Simulation Worker is disposed or busy.')
          )
        return new Promise((resolve, reject) => {
          pending = {
            sequence: message.sequence,
            resolve,
            reject,
            timer: setTimeout(
              () => fail(new Error('Simulation Worker request timed out.')),
              timeoutMs
            )
          }
          try {
            worker.postMessage(message)
          } catch (error) {
            fail(error)
          }
        })
      }
      const onMessage = (event: MessageEvent<unknown>): void => {
        if (disposed) return
        const response = event.data as ForceSimulationWorkerResponse | null
        if (
          !response ||
          typeof response !== 'object' ||
          !pending ||
          response.sequence !== pending.sequence ||
          (response.type !== 'frame' && response.type !== 'error')
        ) {
          fail(new Error('Invalid simulation Worker response or sequence.'))
          return
        }
        if (response.type === 'error') {
          fail(new Error(response.message))
          return
        }
        const owned = pending
        pending = null
        clearTimeout(owned.timer)
        owned.resolve(response.frame)
      }
      const onError = (event: ErrorEvent): void =>
        fail(new Error(event.message || 'Simulation Worker failed.'))
      const onMessageError = (): void =>
        fail(new Error('Simulation Worker returned an unreadable message.'))
      const onAbort = (): void => {
        try {
          dispose()
        } catch (error) {
          rejectFailure(error)
        }
      }
      try {
        worker.addEventListener('message', onMessage)
        worker.addEventListener('error', onError)
        worker.addEventListener('messageerror', onMessageError)
        context.signal?.addEventListener('abort', onAbort, { once: true })
        if (context.signal?.aborted)
          throw new Error('Simulation initialization aborted.')
        // Strip application-owned data/attributes before structured cloning.
        const snapshot: GraphSnapshot = {
          version: input.version,
          nodes: input.nodes.map((node) => ({
            ...node,
            data: undefined,
            attributes: {}
          })),
          edges: input.edges.map((edge) => ({
            ...edge,
            data: undefined,
            attributes: {}
          })),
          bounds: input.bounds
        }
        const initialFrame = await send({
          type: 'init',
          sequence: 0,
          snapshot,
          context: {
            geometry: context.geometry,
            fixedNodes: context.fixedNodes
          },
          options: transportOptions
        })
        const session: SimulationSession = Object.freeze({
          initialFrame,
          failure,
          step: (request: SimulationStep) =>
            send({ type: 'step', sequence: request.sequence, request }),
          dispose
        })
        return session
      } catch (error) {
        dispose()
        throw error
      }
    }
  })
}
