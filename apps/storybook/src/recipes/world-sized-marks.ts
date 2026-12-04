import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  estimateLabelTextMetrics,
  resolveRenderLabelLayouts,
  type GraphRenderFrame,
  type RenderLabelLayoutOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export function mountWorldSizedMarks(surface: HTMLElement, worldSized = true) {
  const labels: RenderLabelLayoutOptions = {
    mode: 'all',
    pickable: true,
    ...(worldSized
      ? {
          worldSize: {
            minPixels: 8,
            maxPixels: 44,
            minBackgroundStrokePixels: 0.9
          }
        }
      : {})
  }
  let latestFrame: RenderSnapshot | undefined
  class InspectableCanvasRenderer extends CanvasGraphRenderer {
    override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
      super.render(snapshot, frame)
      latestFrame = snapshot
    }
  }
  const renderer = new InspectableCanvasRenderer({
    labels: { ...labels, worldSize: labels.worldSize },
    ...(worldSized ? { worldEdgeStroke: { minPixels: 2 } } : {})
  })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'store', label: 'Store', position: { x: -72, y: 0 } },
        { id: 'hub', label: 'Hub', position: { x: 72, y: 0 } }
      ],
      edges: [{ id: 'supply', source: 'store', target: 'hub', label: 'Supply' }]
    },
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    styleRules: {
      nodes: [
        {
          id: 'store-radius',
          when: (node) => node.id === 'store',
          appearance: {
            node: { radius: 6 },
            label: { backgroundInsets: { left: 14, right: 2 } }
          }
        },
        {
          id: 'hub-radius',
          when: (node) => node.id === 'hub',
          appearance: { node: { radius: 18 } }
        }
      ]
    },
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      edge: {
        stroke: '#075985',
        strokeWidth: 5,
        arrow: { end: false, size: 8 }
      },
      label: {
        fill: '#1c1917',
        fontFamily: 'sans-serif',
        fontSize: 20,
        backgroundFill: '#fafaf9',
        backgroundStroke: '#a16207',
        backgroundStrokeWidth: 2,
        backgroundPadding: 4
      }
    }
  })
  engine.mount(surface)
  engine.render()
  return {
    engine,
    renderer,
    setZoom(zoom: number) {
      engine.setViewport({ zoom })
      engine.render()
    },
    inspectLabelSizing() {
      if (!latestFrame) return undefined
      const result = resolveRenderLabelLayouts(
        latestFrame,
        estimateLabelTextMetrics,
        labels
      )
      const label = result.labels.find(({ ownerId }) => ownerId === 'store')
      if (!label) return undefined
      return {
        authoredFontSize: label.authoredFontSize ?? label.style.fontSize,
        resolvedFontSize: label.style.fontSize,
        borderWidth: label.backgroundStrokeWidth ?? 0
      }
    },
    destroy: () => engine.destroy()
  }
}
