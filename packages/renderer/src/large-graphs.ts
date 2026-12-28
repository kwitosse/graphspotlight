type LargeGraphTools = typeof import('./large-graph-tools.js')

/** With fewer items, looking at every one of them is as fast. */
export const LARGE_GRAPH_ITEMS = 256

/** Below this many edges, resolving them again costs less than a millisecond. */
export const MIN_REUSED_EDGES = 1_000

export const MIN_VIEWPORT_RASTER_ITEMS = 50_000
/** One drawing of an app costs as much as many built-in items. */
export const MIN_VIEWPORT_RASTER_DRAWINGS = 1_000

let tools: LargeGraphTools | undefined
let loading: Promise<void> | undefined

/**
 * The shortcuts for large graphs, or undefined until they are loaded. They
 * change no result, so drawing and picking go on without them meanwhile.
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
