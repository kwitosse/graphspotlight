import {
  createGridLayout,
  createLayoutInputFromWorkerDto,
  serveLayoutWorker,
  type LayoutWorkerHandler,
  type LayoutWorkerScope
} from '@graphspotlight/layouts'

const worker = self as unknown as LayoutWorkerScope
const handler: LayoutWorkerHandler = async (message, control) => {
  const { snapshot, options, geometry, output } = message
  const { layoutName, signal } = control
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
    createLayoutInputFromWorkerDto(snapshot)
  )
}
serveLayoutWorker(worker, handler)
