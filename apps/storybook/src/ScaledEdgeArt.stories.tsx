import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountScaledEdgeArt,
  type EdgeArtAction
} from './recipes/scaled-edge-art'
import source from './recipes/scaled-edge-art?raw'

export default {
  title: 'Nodes and edges/Edge drawing',
  id: 'scaled-edge-art',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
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
  name: 'Draw a custom edge at any zoom',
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
        <h1>Draw a custom edge at any zoom</h1>
        <p>
          Zoom out and the custom line switches to a simpler version. Zoom back
          in and the detail returns. PNG and SVG export both use the same fixed
          scale.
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
