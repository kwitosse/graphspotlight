import { useEffect, useId, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountPortCallouts,
  portCalloutCaption,
  type PortCalloutReadout
} from './recipes/port-callouts'
import source from './recipes/port-callouts?raw'

export default {
  title: 'Nodes and edges/Annotations',
  id: 'port-callouts',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Recipe = ReturnType<typeof mountPortCallouts>

export const InspectPortCallout = {
  name: 'Add port markers and a callout',
  render: function PortCallouts() {
    const captionId = useId()
    const host = useRef<HTMLDivElement>(null)
    const graph = useRef<Recipe>()
    const [readout, setReadout] = useState<PortCalloutReadout>()
    const [capture, setCapture] =
      useState<ReturnType<Recipe['captureViewport']>>()
    const [crop, setCrop] = useState<ReturnType<Recipe['inspectGraphCrop']>>()

    useEffect(() => {
      if (!host.current) return
      const mounted = mountPortCallouts(host.current, setReadout)
      graph.current = mounted
      return () => {
        graph.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Add port markers and a callout</h1>
        <p>
          The circle and arrow mark where the edge leaves Gateway and enters
          Switch. Click either one to select the edge. The callout keeps its
          size on screen and lets clicks through to the graph.{' '}
          <a href="../docs/concepts/port-callouts.html">
            Read the recipe notes
          </a>
          .
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            aria-pressed={readout?.zoom === 1.25}
            onClick={() =>
              graph.current?.setZoom(readout?.zoom === 1.25 ? 1 : 1.25)
            }
          >
            Zoom to 125%
          </button>
          <button
            type="button"
            onClick={() => setCapture(graph.current?.captureViewport())}
          >
            Capture viewport
          </button>
          <button
            type="button"
            onClick={() => setCrop(graph.current?.inspectGraphCrop())}
          >
            Inspect graph crop
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          style={{
            height: 240,
            border: 0,
            outline: '1px solid var(--product-line)',
            overflow: 'hidden'
          }}
          role="region"
          aria-label="Port graph"
          aria-describedby={captionId}
          data-anchor={JSON.stringify(readout?.anchor)}
        />
        <span id={captionId} hidden>
          {portCalloutCaption}
        </span>
        <output aria-label="Graph pick">{readout?.pick}</output>
        {capture && (
          <section aria-label="Viewport exports">
            <p>
              The viewport captures the markers, label and leader. PNG and SVG
              omit {capture.svg.omittedLayerIds.join(', ')}.
            </p>
            <div className="catalog-controls">
              <a download="port-viewport.png" href={capture.image.dataUrl}>
                Viewport PNG (2×)
              </a>
              <a download="port-viewport.svg" href={capture.svg.dataUrl}>
                Viewport SVG
              </a>
            </div>
          </section>
        )}
        {crop && (
          <section aria-label="Graph crop">
            <p>
              Layers without crop bounds include{' '}
              {crop.unboundedLayerIds.join(', ')}. The graph-only download keeps
              the native markers.
            </p>
            <a download="port-graph.svg" href={crop.svg.dataUrl}>
              Graph-only SVG
            </a>
          </section>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
