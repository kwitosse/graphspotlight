import type { RawGraphInput } from '@graphspotlight/core'
import { warnOnce } from '@graphspotlight/renderer/internal'

import type { EngineState } from './engine-state.js'

/** What a node or an edge can have. */
const KNOWN_FIELD =
  /^(id|data|label|position|attributes|source|target|directed)$/
/** Graphs are uniform, so a few items are enough and cost nothing. */
const CHECKED_ITEMS = 20

/**
 * Warns once per field about a node or edge field that has no effect here, but
 * that people know from other libraries. The graph would look wrong for no
 * visible reason. Only an app with unknown fields downloads the texts.
 */
export function warnIgnoredFields(graph: RawGraphInput): void {
  if (
    'links' in graph ||
    [graph.nodes, graph.edges].some(
      (items: unknown) =>
        // The store reports anything that is no list of objects.
        Array.isArray(items) &&
        items
          .slice(0, CHECKED_ITEMS)
          .some((item: unknown) =>
            Object.keys(item ?? {}).some((field) => !KNOWN_FIELD.test(field))
          )
    )
  )
    advise((advice) => advice.warnIgnoredFields(warnOnce, graph))
}

/** An app often mounts the graph while its data is still loading. */
export const warnMissingGraph = (): void =>
  advise((advice) => warnOnce(advice.MISSING_GRAPH))

function advise(use: (advice: typeof import('./setup-advice.js')) => void) {
  void import('./setup-advice.js').then(use, () => {})
}

/**
 * Warns when the host has a width, but no height, some time after mounting.
 * A hidden host has neither, and stays silent.
 */
export function warnFlatHost<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  container: HTMLElement
): void {
  // The empty Canvas can keep a host without a height one pixel tall.
  const isFlat = () => container.clientWidth > 1 && container.clientHeight <= 1
  if (typeof document === 'undefined' || !isFlat()) return
  const owner = runtime.mountOwner
  advise((advice) =>
    advice.warnFlatHost(
      warnOnce,
      () => runtime.mountOwner === owner && isFlat()
    )
  )
}
