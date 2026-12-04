import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveRenderLabelLayouts,
  type LabelPlacementOptions,
  type ResolvedLabelStyle,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const pathStyle = {
  rotation: 'along-edge',
  pathLabelOverlap: 'allow',
  backgroundStrokeWidth: 3
} satisfies Pick<
  ResolvedLabelStyle,
  'rotation' | 'pathLabelOverlap' | 'backgroundStrokeWidth'
>

export function mountEdgeLabelOrientation(
  surface: HTMLElement,
  follow: boolean,
  reportFootprint: (footprint: string) => void,
  nativeOverlap = false
) {
  const width = surface.clientWidth
  const height = surface.clientHeight
  const span = Math.min(width / 3, 130)
  const labels = nativeOverlap
    ? ({
        edgeOrientation: 'along-path',
        pathLabelOverlap: 'allow'
      } satisfies LabelPlacementOptions)
    : {}
  const labelOptions = {
    ...labels,
    ...(nativeOverlap ? { mode: 'automatic' as const } : {})
  }
  const meter = document.createElement('canvas').getContext('2d')
  class InspectLabels extends CanvasGraphRenderer {
    override render(snapshot: RenderSnapshot) {
      super.render(snapshot)
      if (!meter) return
      const edgeLabels = resolveRenderLabelLayouts(
        snapshot,
        (text, item) => {
          meter.font = `${item.style.fontWeight} ${item.style.fontSize}px ${item.style.fontFamily}`
          return meter.measureText(text)
        },
        labelOptions
      ).labels.filter((item) => item.ownerType === 'edge')
      const label = edgeLabels[0]
      if (!label) return
      const box = label.screenExtent ?? label.textLayout
      reportFootprint(
        `${Math.round(((label.rotation ?? 0) * 180) / Math.PI)}° · ${Math.ceil(box.width)} × ${Math.ceil(box.height)} CSS px${nativeOverlap ? ' · ' + edgeLabels.length + ' path labels' : ''}`
      )
    }
  }
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'ui', label: 'UI', position: { x: -span, y: -70 } },
        { id: 'api', label: 'API', position: { x: span, y: 70 } },
        ...(nativeOverlap
          ? [
              { id: 'response-ui', position: { x: -span, y: -70 } },
              { id: 'response-api', position: { x: span, y: 70 } }
            ]
          : [])
      ],
      edges: [
        {
          id: 'requests',
          source: 'ui',
          target: 'api',
          label: 'requests',
          ...(follow && !nativeOverlap
            ? {
                attributes: {
                  'graphora:style': {
                    label: pathStyle
                  }
                }
              }
            : {})
        },
        ...(nativeOverlap
          ? [
              {
                id: 'responses',
                source: 'response-ui',
                target: 'response-api',
                label: 'responses'
              }
            ]
          : [])
      ]
    },
    renderer: new InspectLabels({ labels: labelOptions }),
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
