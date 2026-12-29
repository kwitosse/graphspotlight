import {
  matchesRawGraph,
  normalizeInSteps,
  type GraphStoreState
} from './normalize.js'
import type { RawGraphInput } from './types.js'

const prepared = new WeakMap<object, GraphStoreState>()

/**
 * Checks and reads a large graph in steps of 8 ms, so that the page stays
 * responsive. The `Graph` component, engine or store that gets the same object
 * next takes over the result, once, unless the graph has changed.
 *
 * Resolves with the graph and rejects with a `GraphError` if it is invalid.
 */
export async function prepareGraph<Graph extends RawGraphInput>(
  graph: Graph
): Promise<Graph> {
  const work = normalizeInSteps(graph)
  for (;;) {
    const end = performance.now() + 8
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
