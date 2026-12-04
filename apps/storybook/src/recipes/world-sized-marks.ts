import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

export function mountWorldSizedMarks(surface: HTMLElement, worldSized = true) {
  const renderer = new CanvasGraphRenderer({
    labels: {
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
    },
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
    destroy: () => engine.destroy()
  }
}
