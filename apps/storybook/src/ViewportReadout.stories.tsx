import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountViewportReadout,
  type CameraAction
} from './recipes/viewport-readout'
import source from './recipes/viewport-readout?raw'

export default {
  title: 'Navigation and minimap/Pan and zoom',
  id: 'viewport-readout'
}

const controls: [CameraAction, string][] = [
  ['fit centers', 'Fit node centers'],
  ['measure fit', 'Measure painted fit'],
  ['fit rendered', 'Fit painted nodes and labels'],
  ['animate fit', 'Animate fit below the zoom floor'],
  ['pan', 'Pan by 45 × −25 px'],
  ['zoom', 'Zoom about an anchor'],
  ['reset', 'Reset camera']
]

export const FrameMeasuredGraph = {
  name: 'Frame painted nodes and track camera changes',
  render: function FrameMeasuredGraph() {
    const host = useRef<HTMLDivElement>(null)
    const controlsRef = useRef<ReturnType<typeof mountViewportReadout>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const sample = mountViewportReadout(host.current, setReport)
      controlsRef.current = sample
      return () => {
        controlsRef.current = undefined
        sample.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Frame painted nodes and track camera changes</h1>
        <p>
          Compare fits for node centers and their painted extents, with
          different padding on each side. The example records application-owned
          viewport events using SDK types and shows the world point held during
          zoom.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => controlsRef.current?.update(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Measured viewport graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
