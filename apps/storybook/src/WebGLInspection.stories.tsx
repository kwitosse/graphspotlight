import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountRendererInspection,
  type RendererAction
} from './recipes/webgl-inspection'
import source from './recipes/webgl-inspection?raw'

export default {
  title: 'Style nodes and edges/WebGL inspection',
  id: 'webgl-inspection'
}

const controls: [RendererAction, string][] = [
  ['draw', 'Draw solid edges'],
  ['dash', 'Draw dashed edges'],
  ['resize', 'Resize render surface'],
  ['export', 'Capture PNG and SVG'],
  ['fallback', 'Disable WebGL and draw'],
  ['detach', 'Detach renderer']
]

export const InspectSurface = {
  name: 'Inspect WebGL picking, fallback and export',
  render: function InspectSurface() {
    const host = useRef<HTMLDivElement>(null)
    const renderer = useRef<ReturnType<typeof mountRendererInspection>>()
    const [result, setResult] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const sample = mountRendererInspection(host.current, setResult)
      renderer.current = sample
      return () => {
        renderer.current = undefined
        sample.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Inspect WebGL picking, fallback and export</h1>
        <p>
          Resize the renderer, draw dashed edges, and compare backend choice
          with node and label picking. Export the graph through the renderer's
          Canvas-backed PNG and SVG methods.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => renderer.current?.run(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Renderer inspection graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
