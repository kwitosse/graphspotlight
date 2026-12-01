import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPortableVisuals } from './recipes/portable-visuals'
import source from './recipes/portable-visuals?raw'

export default {
  title: 'Style nodes and edges/Portable visual assets',
  id: 'portable-visuals'
}

export const InspectImageAndSvg = {
  name: 'Inspect image fallback, retry and safe SVG export',
  render: function PortableVisuals() {
    const host = useRef<HTMLDivElement>(null)
    const visual = useRef<ReturnType<typeof mountPortableVisuals>>()
    const [report, setReport] = useState<unknown>()
    const [retiredLayers, setRetiredLayers] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const mounted = mountPortableVisuals(host.current, setReport)
      visual.current = mounted
      return () => {
        visual.current = undefined
        mounted.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Inspect image fallback, retry and safe SVG export</h1>
        <p>
          The first image load fails deliberately. Compare bitmap fallback with
          strict export, then retry and inspect vector and raster SVG output.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              disabled={retiredLayers}
              onChange={(event) =>
                visual.current?.showSvgOverlay(event.target.checked)
              }
            />{' '}
            SVG link annotation
          </label>
          <button type="button" onClick={() => visual.current?.capture(false)}>
            Capture fallback bitmap
          </button>
          <button type="button" onClick={() => visual.current?.capture(true)}>
            Require ready image
          </button>
          <button type="button" onClick={() => visual.current?.retry()}>
            Retry shared image
          </button>
          <button type="button" onClick={() => visual.current?.svg(false)}>
            Capture vector-only SVG
          </button>
          <button type="button" onClick={() => visual.current?.svg(true)}>
            Capture hybrid SVG
          </button>
          <button type="button" onClick={() => visual.current?.closeAssets()}>
            Release asset handles
          </button>
          <button type="button" onClick={() => visual.current?.showMetric()}>
            Draw a logarithmic metric and badge
          </button>
          <button
            type="button"
            disabled={retiredLayers}
            onClick={() => visual.current?.toggleOverlay(true)}
          >
            Mount the live traffic label
          </button>
          <button
            type="button"
            disabled={retiredLayers}
            onClick={() => visual.current?.toggleOverlay(false)}
          >
            Remove the live traffic label
          </button>
          <button
            type="button"
            disabled={retiredLayers}
            onClick={() => {
              visual.current?.retireLayers()
              setRetiredLayers(true)
            }}
          >
            Retire the annotation layers
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Image and vector nodes"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
