import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountNodeBadgeActions } from './recipes/node-badge-actions'
import recipe from './recipes/node-badge-actions?raw'
import styles from './recipes/node-badge-actions.css?raw'

export default {
  title: 'Nodes and shapes/Status badge actions',
  id: 'node-badge-actions'
}

export const InspectStatus = {
  name: 'Inspect two statuses on a node',
  render: function InspectStatus() {
    const host = useRef<HTMLDivElement>(null)
    const sample = useRef<ReturnType<typeof mountNodeBadgeActions>>()
    const [message, publish] = useState('Choose a badge or select a card.')
    const [gesture, onGesture] = useState('No graph gesture')
    useEffect(() => {
      if (!host.current) return
      sample.current = mountNodeBadgeActions(host.current, publish, onGesture)
      return () => {
        sample.current?.destroy()
        sample.current = undefined
      }
    }, [])
    return (
      <Chrome>
        <h1>Inspect two statuses on a node</h1>
        <p>
          Click a badge or Tab to it and press Enter or Space for details.
          Select or drag the Canvas card by its center. Smaller cards show
          symbols and counts with the same button names.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => sample.current?.zoom(0.7)}>
            Zoom 0.7×
          </button>
          <button type="button" onClick={() => sample.current?.zoom(2)}>
            Zoom 2×
          </button>
          <button type="button" onClick={() => sample.current?.toggleSize()}>
            Toggle small Gateway card
          </button>
          <button type="button" onClick={() => sample.current?.toggleFilter()}>
            Toggle Gateway filter
          </button>
          <button type="button" onClick={() => sample.current?.refresh()}>
            Refresh Gateway status
          </button>
          <button type="button" onClick={() => sample.current?.inspectExport()}>
            Inspect PNG and SVG
          </button>
        </div>
        <div
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Service graph"
          tabIndex={-1}
          ref={host}
        />
        <p role="status" aria-label="Graph activity">
          {message}
        </p>
        <p aria-label="Card interaction" role="status">
          {gesture}
        </p>
        <p>
          HTML supplies independent button focus and tooltips. The Canvas
          retains the card and edge geometry. PNG and SVG exports list the
          omitted HTML layer. Include status values in an accompanying summary
          when sharing a static graph.
        </p>
        <Source source={recipe} />
        <Source source={styles} label="Copy badge styles" />
      </Chrome>
    )
  }
}
