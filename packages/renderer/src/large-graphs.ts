type LargeGraphTools = typeof import('./large-graph-tools.js')

/** With fewer items, looking at every one of them is as fast. */
export const LARGE_GRAPH_ITEMS = 256

/** Below this many items, resolving them again costs less than a millisecond. */
export const MIN_REUSED_ITEMS = 1_000

export const MIN_VIEWPORT_RASTER_ITEMS = 50_000
/**
 * From here on, a moving camera shows a picture with a margin around the page.
 * Painting that picture takes long in graphs that also reach the limit above.
 */
export const MIN_PICTURE_ITEMS = 10_000
/** Names cost more than nodes. */
export const MIN_PICTURE_LABELS = 2_000
/** One drawing of an app costs as much as many built-in items. */
export const MIN_VIEWPORT_RASTER_DRAWINGS = 1_000

/** The layer that holds the elements an app draws instead of nodes. */
export const CARD_LAYER = 'graphspotlight-node-content'
/** With fewer items beside cards, painting all of them is as fast. */
export const MIN_CARD_ITEMS = 100
/** With more edges between cards, the moving picture is made of pixels. */
export const MAX_VECTOR_EDGES = 5_000

let tools: LargeGraphTools | undefined
let loading: Promise<void> | undefined

/**
 * The shortcuts for large graphs, or undefined until they are loaded. They
 * change no picture on the page, so drawing and picking go on without them
 * meanwhile. Files show cards as boxes only with them.
 */
export function largeGraphTools(): LargeGraphTools | undefined {
  if (!tools) void loadLargeGraphTools()
  return tools
}

export function loadLargeGraphTools(): Promise<void> {
  return (loading ??= import('./large-graph-tools.js').then(
    (loaded) => {
      tools = loaded
    },
    () => {
      // Tried again with the next frame.
      loading = undefined
    }
  ))
}

const checked = new WeakSet<object>()

/** Tells that a graph is valid, so that nobody has to check it again. */
export function markCheckedGraph(graph: object): void {
  checked.add(graph)
}

export function isCheckedGraph(graph: object): boolean {
  return checked.has(graph)
}
