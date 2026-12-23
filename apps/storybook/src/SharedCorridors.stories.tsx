import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountSharedCorridors,
  type CorridorAction
} from './recipes/shared-corridors'
import source from './recipes/shared-corridors?raw'

export default {
  title: 'Nodes and edges/Edge bundling',
  id: 'shared-corridors',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const actions: [CorridorAction, string][] = [
  ['bundle', 'Bundle long connections'],
  ['keep individual', 'Require four matching connections'],
  ['limit', 'Limit to three source nodes']
]

export const PickBundledTraffic = {
  name: 'Find the links inside a bundle',
  render: function PickBundledTraffic() {
    const surface = useRef<HTMLDivElement>(null)
    const inspector = useRef<ReturnType<typeof mountSharedCorridors>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!surface.current) return
      const sample = mountSharedCorridors(surface.current, setReport)
      inspector.current = sample
      return () => {
        inspector.current = undefined
        sample.close()
      }
    }, [])
    return (
      <Chrome>
        <h1>Find the links inside a bundle</h1>
        <p>
          Bundle the long connections and see which original links the shared
          route contains. The short local link stays on its own.
        </p>
        <div className="catalog-controls">
          {actions.map(([action, label]) => (
            <button
              type="button"
              key={action}
              onClick={() => inspector.current?.run(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={surface}
          role="region"
          aria-label="Traffic corridors"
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
