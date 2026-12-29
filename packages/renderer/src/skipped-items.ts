import type { GraphPickFilter } from './contract.js'

export interface SkippedItems {
  /** Skips these items as well as the ones of another filter. */
  and(skip?: GraphPickFilter): GraphPickFilter
  /** The graph without them. The same graph gives the same result. */
  leaveOut<Graph extends object>(graph: Graph): Graph
}

/**
 * Items that pointer and keyboard pass over, by engine. Only
 * `attachDisabledItems` fills it, so its code is not in the first download.
 */
export const skippedItems = new WeakMap<object, SkippedItems>()
