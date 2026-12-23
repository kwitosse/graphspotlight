import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountInlineNodeLabels,
  type LabelEditorReport
} from './recipes/inline-node-labels'
import source from './recipes/inline-node-labels?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'inline-node-labels',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const EditVisibleNode = {
  name: 'Rename a node on the graph',
  render: function InlineNodeLabels() {
    const host = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountInlineNodeLabels>>()
    const [report, setReport] = useState<LabelEditorReport>()
    const [hidden, setHidden] = useState(false)
    const instructions = useId()

    useEffect(() => {
      if (!host.current) return
      const mounted = mountInlineNodeLabels(host.current, setReport)
      controls.current = mounted
      return () => {
        controls.current = undefined
        mounted.dispose()
      }
    }, [])

    function simulateConcurrentHostAction(
      event: MouseEvent<HTMLButtonElement>
    ) {
      // A pointer click can simulate a host update while the draft has focus.
      if (event.button === 0 && controls.current?.isEditing())
        event.preventDefault()
    }

    return (
      <Chrome>
        <h1>Rename a node on the graph</h1>
        <p id={instructions}>
          Double-click a node to edit it and double-click the background to
          zoom. Tab to the graph and use Left or Right Arrow to focus a visible
          node, then press F2 to edit its label. Enter saves and Escape
          discards. Leaving the editor also discards the draft, so you can Tab
          through its buttons and keep going.
        </p>
        <button
          type="button"
          onClick={(event) => controls.current?.open(event.currentTarget)}
        >
          Edit focused label
        </button>
        <div className="catalog-preview" style={{ marginBlock: '0.75rem' }}>
          <div
            ref={host}
            className="catalog-canvas"
            role="region"
            aria-label="Editable label graph"
            aria-describedby={instructions}
            tabIndex={0}
          />
        </div>
        <p role="status">{report?.message}</p>
        <p>
          Click a host control while editing Gateway to simulate a concurrent
          update. Any source change requires reopening a modified draft.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            onMouseDown={simulateConcurrentHostAction}
            onClick={() => controls.current?.renameGateway()}
          >
            Rename Gateway from host
          </button>
          <button
            type="button"
            onMouseDown={simulateConcurrentHostAction}
            onClick={() => {
              controls.current?.hideGateway(!hidden)
              setHidden(!hidden)
            }}
          >
            {hidden ? 'Show Gateway' : 'Hide Gateway with a filter'}
          </button>
          <button
            type="button"
            onMouseDown={simulateConcurrentHostAction}
            onClick={() => controls.current?.removeGateway()}
          >
            Remove Gateway from host
          </button>
        </div>
        <p>
          Gateway label{' '}
          <code data-testid="gateway-label">{report?.gatewayLabel}</code>
          {' · '}
          Store version{' '}
          <code data-testid="store-version">{report?.version}</code>
          {' · '}
          Zoom <code data-testid="graph-zoom">{report?.zoom}</code>
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
