import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPointerPolicy } from './recipes/pointer-policy'
import source from './recipes/pointer-policy?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'pointer-policy',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectGestures = {
  name: 'Drag, box-select and double-click',
  render: function PointerPolicy() {
    const host = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountPointerPolicy>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const attached = mountPointerPolicy(host.current, setReport)
      controls.current = attached
      return () => {
        controls.current = undefined
        attached.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Drag, box-select and double-click</h1>
        <p>
          Drag a service, hold Shift to draw a selection rectangle, or
          double-click the background to zoom. With the graph focused, press R
          to update the data during a drag.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => controls.current?.selectGroup(false)}
          >
            Select both services
          </button>
          <button
            type="button"
            onClick={() => controls.current?.selectGroup(true)}
          >
            Select both with a one-node drag limit
          </button>
        </div>
        <div
          className="catalog-preview catalog-canvas"
          ref={host}
          role="region"
          aria-label="Pointer policy graph"
          tabIndex={0}
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
