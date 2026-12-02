import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountFootprintInspector,
  type FootprintAction
} from './recipes/rendered-footprints'
import source from './recipes/rendered-footprints?raw'

export default {
  title: 'API reference/Playgrounds/Rendered footprints',
  id: 'rendered-footprints'
}

const controls: [FootprintAction, string][] = [
  ['inspect', 'Measure current geometry'],
  ['obstacle', 'Move a label around an obstacle'],
  ['hide edge labels', 'Hide edge labels in the placement report'],
  ['fit', 'Fit bodies and measured label extents'],
  ['ports', 'Route through service ports'],
  ['scaled export', 'Compare PNG export scales']
]

export const MeasureCanvas = {
  name: 'Measure Canvas bodies, markers and label placement',
  render: function MeasureCanvas() {
    const host = useRef<HTMLDivElement>(null)
    const controlsRef = useRef<ReturnType<typeof mountFootprintInspector>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const inspector = mountFootprintInspector(host.current, setReport)
      controlsRef.current = inspector
      return () => {
        controlsRef.current = undefined
        inspector.close()
      }
    }, [])
    return (
      <Chrome>
        <h1>Measure Canvas bodies, markers and label placement</h1>
        <p>
          Compare the painted gateway with its smaller selection area. Inspect
          the current labels and marker bounds, then measure a placement
          obstacle.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              type="button"
              key={action}
              onClick={() => controlsRef.current?.run(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          role="region"
          aria-label="Service geometry canvas"
          className="catalog-preview catalog-canvas"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
