import { useState } from 'react'
import { Chrome } from './Chrome'
import { createCutFixture, createLocalCut } from './recipes/local-cut-paste'
import source from './recipes/local-cut-paste?raw'

export default {
  title: 'Editing, import and export/Clipboard and undo',
  id: 'local-cut-paste',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const IntakeToReview = {
  name: 'Cut and paste between groups',
  render: function IntakeToReview() {
    const [{ store, cut }] = useState(() => {
      const store = createCutFixture()
      return { store, cut: createLocalCut(store) }
    })
    const [preview, setPreview] = useState<ReturnType<typeof cut.preview>>()
    const [message, setMessage] = useState('Scan and Pack are in Intake.')
    return (
      <Chrome>
        <h1>Cut and paste between groups</h1>
        <p>
          Preview the new IDs for Scan, Pack and their link. Confirm to move all
          three records together.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => {
              const result = cut.preview()
              setPreview(result)
              setMessage(
                result.state === 'ready'
                  ? 'Source retained. Review the ID changes before pasting.'
                  : 'Cannot prepare cut: ' + result.state
              )
            }}
          >
            Preview cut
          </button>
          <button
            type="button"
            disabled={preview?.state !== 'ready'}
            onClick={() => {
              const result = cut.confirm()
              setPreview(undefined)
              setMessage(
                result === 'committed' ? 'Pasted into Review.' : result
              )
            }}
          >
            Confirm paste into Review
          </button>
          <button
            type="button"
            disabled={preview?.state !== 'ready'}
            onClick={() => {
              cut.cancel()
              setPreview(undefined)
              setMessage('Cut cancelled. Source retained.')
            }}
          >
            Cancel cut
          </button>
        </div>
        <p role="status">{message}</p>
        {preview?.state === 'ready' && (
          <ul aria-label="Proposed ID changes">
            {[...preview.nodes, ...preview.edges].map(([from, to], i) => (
              <li key={i}>
                {from} → {to}
              </li>
            ))}
          </ul>
        )}
        <p>
          Current nodes:{' '}
          {store
            .getNodes()
            .map((n) => n.id)
            .join(', ')}
        </p>
        <p>
          Current edges:{' '}
          {store
            .getEdges()
            .map((e) => e.id)
            .join(', ')}
        </p>
        <details>
          <summary>Recipe source</summary>
          <pre tabIndex={0}>
            <code>{source}</code>
          </pre>
        </details>
      </Chrome>
    )
  }
}
