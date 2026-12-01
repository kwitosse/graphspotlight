import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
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
  type MinimapLayerRegistrar,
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
    container: panel,
    label: 'Service overview',
    renderer: { addLayer: (layer) => registrar.addLayer(layer) }
  }
  const engine = engineFor(renderer)
  const extension = installGraphExtension(engine, createMinimapPlugin(options))
  function dispose() {
    extension.dispose()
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
    read() {
      engine.render()
      const frame = renderer.capturedStoryFrame
      if (!frame) return null
      const model = createMinimapModel(frame, modelOptions)
      return {
        height: model.height,
        selection: inspectRect(model.viewportRect),
        center: frame.viewport.center
      }
    }
  }
}
