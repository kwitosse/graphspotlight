import { useEffect, useRef, useState } from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveRenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { Chrome } from './Chrome'

export default {
  title: 'Edges and labels/Edge label orientation',
  id: 'edge-label-orientation'
}

export const PathMidpoint = {
  name: 'Follow a dependency edge',
  render: function EdgeLabelOrientation() {
    const surface = useRef<HTMLDivElement>(null)
    const [follow, setFollow] = useState(true)
    const [footprint, setFootprint] = useState('')
    useEffect(() => {
      if (!surface.current) return
      const width = surface.current.clientWidth
      const height = surface.current.clientHeight
      const span = Math.min(width / 3, 130)
      const labels = {
        edgeOrientation: follow
          ? ('along-path' as const)
          : ('horizontal' as const)
      }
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
          setFootprint(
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
            { id: 'requests', source: 'ui', target: 'api', label: 'requests' }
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
      engine.mount(surface.current)
      engine.render()
      return () => engine.destroy()
    }, [follow])
    return (
      <Chrome>
        <h1>Follow a dependency edge</h1>
        <label>
          <input
            type="checkbox"
            checked={follow}
            onChange={(event) => setFollow(event.target.checked)}
          />{' '}
          Align the label with the edge
        </label>
        <output aria-label="Edge label orientation and bounds">
          {footprint}
        </output>
        <div
          ref={surface}
          style={{ width: '100%', maxWidth: 540, height: 260 }}
          aria-label="A request from UI to API"
        />
      </Chrome>
    )
  }
}
