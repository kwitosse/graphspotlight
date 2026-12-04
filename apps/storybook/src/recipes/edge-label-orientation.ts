import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveRenderLabelLayouts,
  type ResolvedLabelStyle,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const pathStyle = {
  rotation: 'along-edge',
  backgroundStrokeWidth: 3
} satisfies Pick<ResolvedLabelStyle, 'rotation' | 'backgroundStrokeWidth'>

export function mountEdgeLabelOrientation(
  surface: HTMLElement,
  follow: boolean,
  reportFootprint: (footprint: string) => void
) {
  const width = surface.clientWidth
  const height = surface.clientHeight
  const span = Math.min(width / 3, 130)
  const labels = follow ? { pathLabelOverlap: 'allow' as const } : {}
  const meter = document.createElement('canvas').getContext('2d')
  class InspectLabels extends CanvasGraphRenderer {
    override render(snapshot: RenderSnapshot) {
      super.render(snapshot)
      if (!meter) return
      const label = resolveRenderLabelLayouts(
        snapshot,
        (text, item) => {
          meter.font = `${item.style.fontWeight} ${item.style.fontSize}px ${item.style.fontFamily}`
          return meter.measureText(text)
        },
        labels
      ).labels.find((item) => item.ownerType === 'edge')
      if (!label) return
      const box = label.screenExtent ?? label.textLayout
      reportFootprint(
        `${Math.round(((label.rotation ?? 0) * 180) / Math.PI)}° · ${Math.ceil(box.width)} × ${Math.ceil(box.height)} CSS px`
      )
    }
  }
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'ui', label: 'UI', position: { x: -span, y: -70 } },
        { id: 'api', label: 'API', position: { x: span, y: 70 } }
      ],
      edges: [
        {
          id: 'requests',
          source: 'ui',
          target: 'api',
          label: 'requests',
          ...(follow
            ? {
                attributes: {
                  'graphora:style': {
                    label: pathStyle
                  }
                }
              }
            : {})
        }
      ]
    },
    renderer: new InspectLabels({ labels }),
    viewport: createViewport({ width, height }),
    theme: {
      label: {
        backgroundFill: '#fff',
        backgroundStroke: '#64748b',
        backgroundPadding: 4
      }
    }
  })
  engine.mount(surface)
  engine.render()
  return () => engine.destroy()
}
