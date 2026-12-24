import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountFootprintInspector,
  type FootprintAction
} from './recipes/rendered-footprints'
import source from './recipes/rendered-footprints?raw'

export default {
  title: 'API reference/Renderers',
  id: 'rendered-footprints',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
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
  name: 'Measure what the graph draws',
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
        <h1>Measure what the graph draws</h1>
        <p>
          Compare the drawn size of Gateway with its smaller clickable area.
          Then measure its labels, its markers and an area to keep free.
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
