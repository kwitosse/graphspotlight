import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPortableVisuals } from './recipes/portable-visuals'
import source from './recipes/portable-visuals?raw'

export default {
  title: 'Nodes and edges/Images and SVG',
  id: 'portable-visuals',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectImageAndSvg = {
  name: 'Handle a missing node image',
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
        <h1>Handle a missing node image</h1>
        <p>
          The first image fails to load on purpose. See the fallback on the
          node, retry the load, then compare how PNG and SVG export treat a
          missing image.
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
            Export PNG with fallback
          </button>
          <button type="button" onClick={() => visual.current?.capture(true)}>
            Export only when images are ready
          </button>
          <button type="button" onClick={() => visual.current?.retry()}>
            Retry shared image
          </button>
          <button type="button" onClick={() => visual.current?.svg(false)}>
            Export SVG with shapes only
          </button>
          <button type="button" onClick={() => visual.current?.svg(true)}>
            Export SVG with images
          </button>
          <button type="button" onClick={() => visual.current?.closeAssets()}>
            Release images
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
            Remove the notes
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
