import {
  createGridLayout,
  createHierarchicalLayout,
  createIncrementalLayout,
  type HierarchicalLayoutOptions,
  type IncrementalLayoutOptions,
  createLayoutInputFromWorkerDto,
  serveLayoutWorker,
  type LayoutWorkerHandler,
  type LayoutWorkerScope
} from '@graphspotlight/layouts'

const host = self as unknown as LayoutWorkerScope
const worker: LayoutWorkerScope = {
  addEventListener: (type, listener) => host.addEventListener(type, listener),
  postMessage: (message) => host.postMessage(message),
  removeEventListener: (type, listener) =>
    host.removeEventListener?.(type, listener)
}
const handler: LayoutWorkerHandler = async (message, control) => {
  const { snapshot, options, geometry, output } = message
  const { layoutName, signal, runId } = control
  if (runId < 1)
    throw new Error('This application uses positive request identifiers.')
  const graph = createLayoutInputFromWorkerDto(snapshot)
  if (layoutName === 'incrementally add audit') {
    const incremental = createIncrementalLayout(
      (options ?? {}) as IncrementalLayoutOptions
    )
    try {
      return await incremental.run(graph, { signal, geometry, output })
    } finally {
      incremental.dispose()
    }
  }
  if (layoutName === 'hierarchy')
    return createHierarchicalLayout(options as HierarchicalLayoutOptions).run(
      graph,
      { geometry, output }
    )
  if (layoutName === 'retire')
    await new Promise<void>((resolve) => setTimeout(resolve, 75))
  signal.throwIfAborted()
  const cellWidth =
    options &&
    typeof options === 'object' &&
    'cellWidth' in options &&
    typeof options.cellWidth === 'number'
      ? options.cellWidth
      : 90
  if (
    output?.edgeRoutes === 'required' ||
    output?.labelPlacements === 'required'
  )
    throw new Error('This grid Worker does not compute artifacts.')
  const minimum =
    geometry?.nodes.reduce(
      (width, node) =>
        Math.max(
          width,
          node.size.width + node.padding.left + node.padding.right
        ),
      0
    ) ?? 0
  return createGridLayout({ cellWidth: Math.max(cellWidth, minimum) }).run(
    graph
  )
}
serveLayoutWorker(worker, handler)
