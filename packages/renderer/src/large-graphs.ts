type LargeGraphTools = typeof import('./large-graph-tools.js')

/** With fewer items, looking at every one of them is as fast. */
export const LARGE_GRAPH_ITEMS = 256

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
