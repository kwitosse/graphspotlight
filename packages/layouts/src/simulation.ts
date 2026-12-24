import type { InternalGraphId } from '@graphspotlight/core'
import type {
  LayoutInput,
  LayoutNodePosition,
  LayoutRunContext,
  LayoutResult
} from './types.js'

/** Complete positions in stable input order; every reply echoes its request. */
export interface SimulationFrame extends LayoutResult {
  readonly sequence: number
  readonly tick: number
  readonly alpha: number
  readonly settled: boolean
}
export interface SimulationStep {
  readonly sequence: number
  readonly ticks: number
  readonly pins: readonly LayoutNodePosition[]
  readonly positionUpdates: readonly LayoutNodePosition[]
  readonly alpha?: number
}
export interface SimulationContext extends LayoutRunContext {
  readonly fixedNodes: readonly LayoutNodePosition[]
  /** Sources must release initialization resources immediately on abort. */
  readonly signal?: AbortSignal
}
export interface SimulationSession {
  readonly initialFrame: SimulationFrame
  /** Optional transport health signal, including errors while paused/idle. */
  readonly failure?: Promise<never>
  step(request: SimulationStep): SimulationFrame | Promise<SimulationFrame>
  /** Synchronous, idempotent cleanup, including pending transport promises. */
  dispose(): void
}
export interface SimulationSource<N = unknown, E = unknown> {
  readonly name: string
  createSession(
    input: LayoutInput<N, E>,
    context: SimulationContext
  ): SimulationSession | Promise<SimulationSession>
}

/**
 * Shared finite allocation/numerical guard, including untrusted Worker replies.
 *
 * @internal
 */
export function validateSimulationFrame(
  frame: SimulationFrame,
  expected: ReadonlyMap<InternalGraphId, LayoutNodePosition['id']>,
  sequence: number,
  previousTick: number,
  maximumTick: number
): void {
  if (
    !frame ||
    frame.sequence !== sequence ||
    !Number.isSafeInteger(frame.tick) ||
    frame.tick < previousTick ||
    frame.tick > maximumTick ||
    !Number.isFinite(frame.alpha) ||
    frame.alpha < 0 ||
    frame.alpha > 1 ||
    typeof frame.settled !== 'boolean' ||
    !Array.isArray(frame.positions) ||
    frame.positions.length !== expected.size
  )
    throw new Error(
      'Invalid simulation frame metadata or incomplete positions.'
    )
  const keys = new Set<InternalGraphId>()
  for (const node of frame.positions) {
    if (
      !node ||
      !expected.has(node.key) ||
      expected.get(node.key) !== node.id ||
      keys.has(node.key) ||
      !node.position ||
      !Number.isFinite(node.position.x) ||
      !Number.isFinite(node.position.y) ||
      Math.abs(node.position.x) > 1e9 ||
      Math.abs(node.position.y) > 1e9
    )
      throw new Error('Invalid, duplicate or unbounded simulation position.')
    keys.add(node.key)
  }
}
