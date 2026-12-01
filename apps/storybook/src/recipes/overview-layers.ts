import {
  createGraphEngine,
  installGraphExtension,
  type GraphExtensionHandle
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  computeDensityGrid,
  createDensityOverview,
  paintDensityGrid,
  type DensityCellBounds,
  type DensityGridOptions,
  type DensityOverviewOptions,
  type DensityPaintOptions
} from '@graphspotlight/layer-density'
import {
  createMinimapModel,
  createMinimapPlugin,
  minimapToWorld,
  worldToMinimap,
  type MinimapAppearance,
  type MinimapNode,
  type MinimapNodeShape,
  type MinimapNodeStyle,
  type MinimapNodeVisual,
  type MinimapPalette,
  type MinimapPlugin,
  type ResolvedMinimapModel,
  type MinimapLayerRegistrar,
  type MinimapModel,
  type MinimapModelOptions,
  type MinimapPluginOptions,
  type MinimapRectangle
} from '@graphspotlight/layer-minimap'

const graph = {
  nodes: [
    { id: 'a', position: { x: 5, y: 5 } },
    { id: 'b', position: { x: 8, y: 10 } },
    { id: 'c', position: { x: 16, y: 13 } },
    { id: 'd', position: { x: 128, y: 96 } }
  ],
  edges: [{ source: 'a', target: 'd' }]
}

class ReportingRenderer extends CanvasGraphRenderer {
  capturedStoryFrame?: RenderSnapshot
  override render(snapshot: RenderSnapshot) {
    this.capturedStoryFrame = snapshot
    super.render(snapshot)
  }
}

function engineFor(renderer: CanvasGraphRenderer) {
  return createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ width: 500, height: 300, zoom: 0.5 })
  })
}

function cellBounds({ minX, minY, maxX, maxY }: DensityCellBounds) {
  return { minX, minY, maxX, maxY }
}

export function mountDensity(
  container: HTMLElement,
  output: HTMLCanvasElement,
  zoom: number,
  minNodes: number,
  onReport: (text: string) => void
) {
  const gridOptions: DensityGridOptions = {
    cellSize: 16,
    maxCells: 2,
    weight: (node) => (node.id === 'd' ? 10 : 1)
  }
  const paintOptions: DensityPaintOptions = {
    opacity: 0.65,
    ramp: [
      [189, 224, 218],
      [19, 122, 103]
    ]
  }
  const overviewOptions: DensityOverviewOptions = {
    ...gridOptions,
    ...paintOptions,
    id: 'service-density',
    maxZoom: 0.75,
    minNodes,
    onChange(state) {
      const context = output.getContext('2d')
      context?.clearRect(0, 0, output.width, output.height)
      const frame = renderer.capturedStoryFrame
      if (!context || !frame || !state.active) {
        onReport(state.description)
        return
      }
      const grid = computeDensityGrid(frame, gridOptions)
      const previewViewport = {
        ...frame.viewport,
        width: output.width,
        height: output.height
      }
      const painted = paintDensityGrid(
        context,
        grid,
        previewViewport,
        paintOptions
      )
      onReport(
        JSON.stringify(
          {
            description: state.description,
            painted,
            layer: overview.layer.id,
            cells: grid.cells.map((cell) => ({
              bounds: cellBounds(cell.bounds),
              weight: cell.value
            }))
          },
          null,
          2
        )
      )
    }
  }
  const renderer = new ReportingRenderer()
  const overview = createDensityOverview(overviewOptions)
  const engine = engineFor(renderer)
  const handle = renderer.addLayer(overview.layer)
  try {
    engine.mount(container)
    engine.setViewport({ zoom })
    engine.render()
    if (!overview.getState().active) onReport(overview.getState().description)
  } catch (error) {
    handle.dispose()
    engine.destroy()
    throw error
  }
  return () => {
    handle.dispose()
    engine.destroy()
  }
}

function readMinimapNode({
  id,
  key,
  x,
  y,
  width,
  height,
  shape,
  fill,
  opacity
}: MinimapNode) {
  const resolved: MinimapNodeShape = shape
  return { id, key, x, y, width, height, shape: resolved, fill, opacity }
}

function firstPoint(model: MinimapModel) {
  const first = model.nodes[0]
  return first ? minimapToWorld(model, first) : null
}

export type MinimapMode = 'dots' | 'graph' | 'custom'

const accessiblePalette: MinimapPalette = {
  panelBackground: '#f7f6ff',
  panelText: '#27334c',
  panelBorder: '#5d728d',
  buttonBackground: '#dde7fa',
  buttonText: '#203252',
  buttonBorder: '#455d7a',
  background: '#dcebf4',
  nodeFill: '#236d64',
  edgeStroke: '#4d6077',
  viewportFill: '#223de020',
  viewportStroke: '#203da5'
}

function inspectRect(rectangle: MinimapRectangle | null) {
  if (!rectangle) return null
  const { x, y, width, height } = rectangle
  return { x, y, width, height }
}

export function mountMinimap(
  host: HTMLElement,
  panel: HTMLElement | undefined
) {
  const modelOptions: MinimapModelOptions = {
    width: 180,
    height: 112,
    padding: 18,
    bounds: { minX: 0, minY: 0, maxX: 160, maxY: 120, width: 160, height: 120 }
  }
  const renderer = new ReportingRenderer()
  const registrar: MinimapLayerRegistrar = {
    addLayer(layer) {
      return renderer.addLayer(layer)
    }
  }
  const options: MinimapPluginOptions = {
    ...modelOptions,
    id: 'service-overview',
    corner: 'top-left',
    margin: 12,
    container: panel,
    label: 'Service overview',
    renderer: { addLayer: (layer) => registrar.addLayer(layer) },
    appearance: { palette: accessiblePalette }
  }
  const engine = engineFor(renderer)
  const plugin: MinimapPlugin = createMinimapPlugin(options)
  const extension: GraphExtensionHandle = installGraphExtension(engine, plugin)
  const resource = createCanvasImageCache()
  const localImage = host.ownerDocument.createElement('canvas')
  localImage.width = 24
  localImage.height = 24
  const icon = localImage.getContext('2d')
  if (!icon) throw new Error('The overview icon needs Canvas 2D.')
  icon.fillStyle = '#e3ad43'
  icon.fillRect(0, 0, 24, 24)
  icon.fillStyle = '#172d42'
  icon.fillRect(6, 6, 12, 12)
  const asset = resource.acquire(localImage.toDataURL('image/png'))
  const mapImage: MinimapNodeVisual = createCanvasImageVisual(asset, {
    width: 24,
    height: 24
  })
  let theme: MinimapMode = 'dots'
  let alert = false
  let visualCalls = 0
  const resolver = (id: string | number): MinimapNodeStyle | null =>
    id === 'd'
      ? { fill: alert ? '#a04031' : '#125564', shape: 'diamond' }
      : null
  function dispose() {
    extension.dispose()
    resource.dispose()
    engine.destroy()
  }
  try {
    engine.mount(host)
    engine.render()
  } catch (error) {
    dispose()
    throw error
  }
  return {
    dispose,
    setAppearance(mode: MinimapMode) {
      theme = mode
      const appearance: MinimapAppearance = {
        palette: accessiblePalette,
        nodeMode: mode === 'dots' ? 'dots' : 'graph',
        minNodeSize: 5,
        nodeStyle: mode === 'dots' ? undefined : (node) => resolver(node.id),
        nodeVisual:
          mode === 'custom'
            ? (node) => {
                visualCalls++
                return node.id === 'a' ? mapImage : null
              }
            : undefined,
        minCustomNodeSize: 8,
        imageAssets: mode === 'custom' ? [asset] : []
      }
      plugin.setAppearance(appearance)
    },
    toggleAlert() {
      alert = !alert
      plugin.invalidate()
    },
    read() {
      engine.render()
      const frame = renderer.capturedStoryFrame
      if (!frame) return null
      const model: ResolvedMinimapModel = createMinimapModel(
        frame,
        modelOptions
      )
      const worldPoint = firstPoint(model)
      const roundTrip = worldPoint && worldToMinimap(model, worldPoint)
      return {
        height: model.height,
        extensionId: extension.id,
        theme,
        alert,
        visualCalls,
        indicator: inspectRect(model.viewportIndicator),
        viewportOutside: model.viewportOutside,
        nodes: model.nodes.map(readMinimapNode),
        edges: model.edges.map(({ id, key }) => ({ id, key })),
        roundTrip,
        selection: inspectRect(model.viewportRect),
        center: frame.viewport.center
      }
    }
  }
}
