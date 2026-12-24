import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountZoomLabelDetail,
  zoomLimits,
  type ZoomLabelDetailState
} from './recipes/zoom-label-detail'
import source from './recipes/zoom-label-detail?raw'

export default {
  title: 'Nodes and edges/Labels',
  id: 'zoom-label-detail',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectLabelsAndIcons = {
  name: 'Show more detail when zooming in',
  render: function InspectLabelsAndIcons() {
    const host = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountZoomLabelDetail>>()
    const [state, setState] = useState<ZoomLabelDetailState>()
    const [capture, setCapture] = useState<{
      url: string
      labels: string[]
      omitted: number
    }>()

    useEffect(() => {
      if (!host.current) return
      const icons = new URL('./zoom-label-icons/', document.baseURI)
      const mounted = mountZoomLabelDetail(
        host.current,
        {
          orders: new URL('router.svg', icons).href,
          // The queue URL is deliberately missing to show the error state.
          queue: new URL('queue.svg', icons).href
        },
        setState
      )
      demo.current = mounted
      return () => {
        demo.current = undefined
        mounted.destroy()
      }
    }, [])

    function captureSvg() {
      const result = demo.current?.exportSvg()
      if (!result) return
      const svg = new DOMParser().parseFromString(result.svg, 'image/svg+xml')
      setCapture({
        url: result.dataUrl,
        labels: Array.from(
          svg.querySelectorAll('text'),
          (text) => text.textContent ?? ''
        ),
        omitted: result.omittedVisuals.length
      })
    }

    return (
      <Chrome>
        <h1>Show more detail when zooming in</h1>
        <p>
          Zoom in for full service names and icons. The queue icon is missing on
          purpose to show its fallback.
        </p>
        <div className="catalog-controls">
          <label>
            Graph zoom{' '}
            <input
              type="range"
              min={zoomLimits.minZoom}
              max={zoomLimits.maxZoom}
              step={0.01}
              value={state?.zoom ?? 0.8}
              disabled={!state}
              onChange={(event) =>
                demo.current?.setZoom(event.currentTarget.valueAsNumber)
              }
            />
          </label>
          <output aria-label="Label detail">
            {state?.tier === 'detail' ? 'Full names' : 'Short names'}
          </output>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Service graph"
        />
        <ul className="catalog-index" aria-label="Services">
          {state?.services.map((service) => (
            <li key={service.id}>
              <button
                type="button"
                aria-pressed={service.selected}
                data-graph-focus={service.focused}
                onFocus={() => demo.current?.focus(service.id)}
                onClick={() => demo.current?.select(service.id)}
              >
                {service.name}
              </button>
              <span data-icon-status={service.iconStatus} aria-live="polite">
                {service.iconStatus === 'overview' &&
                  'Icon shown at detail zoom'}
                {service.iconStatus === 'loading' &&
                  `Loading ${service.icon.toLowerCase()} icon`}
                {service.iconStatus === 'ready' &&
                  `${service.icon} icon loaded`}
                {service.iconStatus === 'fallback' &&
                  `${service.icon} icon unavailable. Placeholder shown.`}
              </span>
            </li>
          ))}
        </ul>
        <div className="catalog-controls">
          <button type="button" onClick={captureSvg} disabled={!state}>
            Preview SVG export
          </button>
          {capture && (
            <a href={capture.url} download="service-labels.svg">
              Download SVG
            </a>
          )}
        </div>
        {capture && (
          <p role="status" aria-label="SVG export summary">
            Labels: {capture.labels.join(', ')}. Custom icons omitted:{' '}
            {capture.omitted}.
          </p>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
