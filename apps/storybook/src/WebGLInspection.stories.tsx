import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountRendererInspection,
  rendererFeatureMatrix,
  type RendererAction
} from './recipes/webgl-inspection'
import source from './recipes/webgl-inspection?raw'

export default {
  title: 'API reference/Renderers',
  id: 'webgl-inspection',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const controls: [RendererAction, string][] = [
  ['draw', 'Draw solid edges'],
  ['select', 'Select the gateway and its edge'],
  ['dash', 'Draw dashed edges'],
  ['resize', 'Resize render surface'],
  ['export', 'Capture PNG and SVG'],
  ['fallback', 'Disable WebGL and draw'],
  ['detach', 'Detach renderer']
]

export const InspectSurface = {
  name: 'Select and export with WebGL',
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
        <h1>Select and export with WebGL</h1>
        <p>
          Select a node and its edge, draw dashed edges, or disable WebGL to see
          which renderer is used. PNG and SVG export both use Canvas.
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
        <table>
          <caption>Renderer feature matrix</caption>
          <thead>
            <tr>
              <th scope="col">Feature</th>
              <th scope="col">Canvas</th>
              <th scope="col">WebGL</th>
              <th scope="col">Rendering and export path</th>
            </tr>
          </thead>
          <tbody>
            {rendererFeatureMatrix.map(([feature, canvas, webgl, path]) => (
              <tr key={feature}>
                <th scope="row">{feature}</th>
                <td>{canvas}</td>
                <td>{webgl}</td>
                <td>{path}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Source source={source} />
      </Chrome>
    )
  }
}
