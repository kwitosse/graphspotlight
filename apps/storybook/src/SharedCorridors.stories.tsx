import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountSharedCorridors,
  type CorridorAction
} from './recipes/shared-corridors'
import source from './recipes/shared-corridors?raw'

export default {
  title: 'Style nodes and edges/Traffic corridors',
  id: 'shared-corridors'
}

const actions: [CorridorAction, string][] = [
  ['bundle', 'Bundle long connections'],
  ['keep individual', 'Require four matching connections'],
  ['limit', 'Limit to three source nodes']
]

export const PickBundledTraffic = {
  name: 'Trace traffic through a shared corridor',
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
        <h1>Trace traffic through a shared corridor</h1>
        <p>
          Compare the long connections with one short local link. The shared
          route hit lists every source link it represents.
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
