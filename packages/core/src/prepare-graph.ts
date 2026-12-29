import {
  matchesRawGraph,
  normalizeInSteps,
  type GraphStoreState
} from './normalize.js'
import type { RawGraphInput } from './types.js'

/** How long the work may keep the page busy before it lets others go first. */
const WORK_SLICE_MS = 8

const prepared = new WeakMap<object, GraphStoreState>()

/**
 * Checks and reads a large graph in short steps, so that the page stays
 * responsive. Whoever loads the same object next, for example the `Graph`
 * component, takes over the result instead of reading the graph in one go.
 *
 * Resolves with the graph itself and rejects with a `GraphError` if it is
 * invalid. The result is used once. A graph that was changed in the meantime is
 * read again.
 */
export async function prepareGraph<Graph extends RawGraphInput>(
  graph: Graph
): Promise<Graph> {
  const work = normalizeInSteps(graph)
  for (;;) {
    const end = performance.now() + WORK_SLICE_MS
    do {
      const step = work.next()
      if (step.done) {
        prepared.set(graph, step.value)
        return graph
      }
    } while (performance.now() < end)
    await nextTask()
  }
}

/** Only one store may own the state and patch its indexes. */
export function takePreparedState<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
): GraphStoreState<NodeData, EdgeData> | undefined {
  const state = prepared.get(graph) as
    GraphStoreState<NodeData, EdgeData> | undefined
  if (!state) return undefined
  prepared.delete(graph)
  return matchesRawGraph(state, graph) ? state : undefined
}

/** Browsers slow timers down in background tabs, but not messages. */
const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => resolve(port1.close())
    port2.postMessage(null)
  })
