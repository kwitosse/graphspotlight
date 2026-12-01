import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountScaledEdgeArt,
  type EdgeArtAction
} from './recipes/scaled-edge-art'
import source from './recipes/scaled-edge-art?raw'

export default {
  title: 'Style nodes and edges/Portable edge detail',
  id: 'scaled-edge-art'
}

const controls: [EdgeArtAction, string][] = [
  ['detail', 'Set detailed zoom'],
  ['overview', 'Zoom out'],
  ['threshold', 'Return just above threshold'],
  ['recover', 'Restore edge detail'],
  ['accent', 'Change the accent'],
  ['fallback', 'Toggle the offline paint'],
  ['capture', 'Export SVG and PNG at 1.6×']
]

export const CaptureCustomStroke = {
  name: 'Scale a custom edge for detail and export',
  render: function CaptureCustomStroke() {
    const host = useRef<HTMLDivElement>(null)
    const sample = useRef<ReturnType<typeof mountScaledEdgeArt>>()
    const [result, setResult] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const art = mountScaledEdgeArt(host.current, setResult)
      sample.current = art
      return () => {
        sample.current = undefined
        art.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Scale a custom edge for detail and export</h1>
        <p>
          Compare the full and simplified stroke at different zoom levels. The
          stroke recovers after crossing the zoom threshold plus hysteresis.
          Export both formats at a fixed world scale.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => sample.current?.update(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Custom edge graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
