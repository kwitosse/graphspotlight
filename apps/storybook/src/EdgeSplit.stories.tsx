import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountEdgeSplit } from './recipes/edge-split'
import source from './recipes/edge-split?raw'

export default {
  title: 'Editing, import and export/Connections',
  id: 'edge-split',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const controls = [
  ['propose', 'Preview split'],
  ['accept', 'Accept proposal'],
  ['reject', 'Reject proposal'],
  ['simulateUpdate', 'Simulate host update'],
  ['undo', 'Undo split'],
  ['redo', 'Redo split']
] as const

export const InsertNode = {
  name: 'Insert a node into an edge',
  render: function InsertNode() {
    const surface = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountEdgeSplit>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountEdgeSplit(surface.current, setReport)
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Insert a node into an edge</h1>
        <p>
          Preview a Relay on the Delivery edge, then accept or reject it. Backup
          stays connected. Change the data before you accept and the outdated
          proposal is refused.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => recipe.current?.[action]()}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={surface}
          role="region"
          aria-label="Delivery graph"
          className="catalog-preview catalog-canvas"
        />
        <pre role="status" aria-label="Edge split state" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
