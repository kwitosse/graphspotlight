import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountMeasuredNodeCards,
  type CardsAction
} from './recipes/measured-node-cards'
import source from './recipes/measured-node-cards?raw'

export default {
  title: 'Nodes and edges/HTML cards',
  id: 'measured-node-cards',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const controls: [CardsAction, string][] = [
  ['rename', 'Change gateway title'],
  ['zoom out', 'Show Canvas fallback'],
  ['zoom in', 'Zoom in to cards'],
  ['remove cards', 'Remove HTML cards'],
  ['mount cards', 'Add HTML cards'],
  ['inspect', 'Read measurements']
]

export const MeasureAndDispose = {
  name: 'Measure HTML node cards',
  render: function MeasureAndDispose() {
    const host = useRef<HTMLDivElement>(null)
    const cards = useRef<ReturnType<typeof mountMeasuredNodeCards>>()
    const [result, setResult] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const sample = mountMeasuredNodeCards(host.current, setResult)
      cards.current = sample
      return () => {
        cards.current = undefined
        sample.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Measure HTML node cards</h1>
        <p>
          Edit the gateway title and its card is measured again, so edges still
          meet its border. Zoom out to see the plain Canvas nodes take over.
          Removing the layer cleans up its measurements and observers.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => cards.current?.update(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Measured service graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
