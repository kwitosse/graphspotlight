import type { RawGraphInput } from '@graphspotlight/core'

import type { EngineState } from './engine-state.js'

/** Graphs are uniform, so a few items are enough and cost nothing. */
const CHECKED_ITEMS = 20
const KNOWN_FIELDS =
  /^(id|data|label|attributes|position|source|target|directed)$/
/** Long enough for a page that is still loading its styles. */
const HOST_CHECK_DELAY_MS = 1500

/** Correct apps never need the texts, so these load on demand. */
export function warn(
  print: (texts: typeof import('./setup-warning-texts.js')) => void
): void {
  // Without the texts, for example offline, the graph works all the same.
  import('./setup-warning-texts.js').then(print, () => {})
}

/**
 * Warns once per field about a node or edge field that has no effect here, but
 * that people know from other libraries. The graph would look wrong for no
 * visible reason.
 */
export function warnIgnoredFields(graph: RawGraphInput): void {
  const items: unknown[] = [graph.nodes, graph.edges].flatMap((list) =>
    // The store reports anything that is no list of objects.
    Array.isArray(list) ? list.slice(0, CHECKED_ITEMS) : []
  )
  if (
    'links' in graph ||
    items.some((item) =>
      Object.keys(item ?? {}).some((field) => !KNOWN_FIELDS.test(field))
    )
  )
    warn((texts) => texts.warnIgnoredFields(graph, CHECKED_ITEMS))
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
  setTimeout(() => {
    if (runtime.mountOwner === owner && isFlat())
      warn((texts) => texts.warnFlatHost())
  }, HOST_CHECK_DELAY_MS)
}
