import { createLayoutAbortError, isLayoutAbortError } from './abort-error.js'
import type {
  GraphLayout,
  LayoutCapabilities,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'

export interface WorkerLayoutRequest<NodeData = unknown, EdgeData = unknown> {
  readonly runId: number
  readonly layoutName: string
  readonly snapshot: LayoutInput<NodeData, EdgeData>
  readonly context?: LayoutRunContext
}

export interface WorkerLayoutTransport<NodeData = unknown, EdgeData = unknown> {
  run(request: WorkerLayoutRequest<NodeData, EdgeData>): Promise<LayoutResult>
  cancel?(runId: number): void
  dispose?(): void
}

export interface WorkerLayoutOptions<NodeData = unknown, EdgeData = unknown> {
  readonly name?: string
  readonly transport: WorkerLayoutTransport<NodeData, EdgeData>
  readonly timeoutMs?: number
  readonly capabilities?: LayoutCapabilities
}

export class WorkerLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name: string
  readonly capabilities?: LayoutCapabilities

  private readonly transport: WorkerLayoutTransport<NodeData, EdgeData>
  private readonly timeoutMs?: number
  private nextRunId = 0
  private activeRunId: number | null = null

  constructor(options: WorkerLayoutOptions<NodeData, EdgeData>) {
    this.name = validateWorkerLayoutName(options.name)
    this.transport = validateWorkerLayoutTransport(options.transport)
    this.timeoutMs = validateWorkerLayoutTimeout(options.timeoutMs)
    this.capabilities = options.capabilities
  }

  async run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    const runId = this.nextRunId + 1
    this.nextRunId = runId
    this.cancel()
    this.activeRunId = runId

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null

    try {
      const result = await Promise.race([
        this.transport.run({
          runId,
          layoutName: this.name,
          snapshot,
          ...(context === undefined ? {} : { context })
        }),
        new Promise<never>((_, reject) => {
          if (this.timeoutMs === undefined) {
            return
          }

          timeoutHandle = setTimeout(() => {
            reject(
              new Error(
                `Worker layout run timed out after ${this.timeoutMs}ms.`
              )
            )
          }, this.timeoutMs)
        })
      ])

      if (this.activeRunId !== runId) {
        throw createLayoutAbortError(
          'Worker layout run was superseded.',
          this.activeRunId === null ? 'cancelled' : 'superseded'
        )
      }

      return result
    } catch (error) {
      if (this.activeRunId === runId) {
        this.cancel()
      } else if (
        this.activeRunId !== null &&
        isLayoutAbortError(error) &&
        error.reason === 'cancelled'
      ) {
        // The transport only sees a cancel, not the newer run behind it.
        throw createLayoutAbortError(error.message, 'superseded')
      }

      throw error
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle)
      }

      if (this.activeRunId === runId) {
        this.activeRunId = null
      }
    }
  }

  cancel(): void {
    if (this.activeRunId === null) {
      return
    }

    const runId = this.activeRunId
    this.activeRunId = null
    this.transport.cancel?.(runId)
  }

  dispose(): void {
    this.cancel()
    this.transport.dispose?.()
  }
}

/**
 * Creates a layout that runs through your own Worker transport. For ready-made
 * Workers, use `@graphspotlight/layouts/browser`.
 */
export function createWorkerLayout<NodeData = unknown, EdgeData = unknown>(
  options: WorkerLayoutOptions<NodeData, EdgeData>
): WorkerLayout<NodeData, EdgeData> {
  return new WorkerLayout(options)
}

function validateWorkerLayoutName(name: string | undefined): string {
  if (name === undefined) {
    return 'worker'
  }

  if (name.trim().length === 0) {
    throw new TypeError('Worker layout name must not be empty.')
  }

  return name
}

function validateWorkerLayoutTransport<NodeData, EdgeData>(
  transport: WorkerLayoutTransport<NodeData, EdgeData>
): WorkerLayoutTransport<NodeData, EdgeData> {
  if (!transport || typeof transport.run !== 'function') {
    throw new TypeError('Worker layout transport must provide a run method.')
  }

  return transport
}

function validateWorkerLayoutTimeout(
  timeoutMs: number | undefined
): number | undefined {
  if (timeoutMs === undefined) {
    return undefined
  }

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('Worker layout timeout must be a positive number.')
  }

  return timeoutMs
}
