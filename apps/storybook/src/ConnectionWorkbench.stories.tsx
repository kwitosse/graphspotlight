import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountConnectionWorkbench } from './recipes/connection-workbench'
import source from './recipes/connection-workbench?raw'

export default {
  title: 'Editing, import and export/Connections',
  id: 'connection-workbench',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const VerifyPorts = {
  name: 'Check which ports can connect',
  render: function ConnectionWorkbench() {
    const host = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountConnectionWorkbench>>()
    const [report, setReport] = useState<unknown>()
    const [legacyRectangle, setLegacyRectangle] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const mounted = mountConnectionWorkbench(
        host.current,
        setReport,
        legacyRectangle
      )
      controls.current = mounted
      return () => {
        controls.current = undefined
        mounted.dispose()
      }
    }, [legacyRectangle])
    return (
      <Chrome>
        <h1>Check which ports can connect</h1>
        <p>
          Connect a free port, try one that is full, or look at a protected
          link. Select a node to see its editing handles.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={legacyRectangle}
              onChange={(event) => setLegacyRectangle(event.target.checked)}
            />{' '}
            Use Alpha.2 rectangle handles
          </label>
          <button
            type="button"
            onClick={() => void controls.current?.connect('backup')}
          >
            Connect spare uplink to backup
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.connect('primary')}
          >
            Try the occupied primary port
          </button>
          <button type="button" onClick={() => controls.current?.readOnly()}>
            Try editing the protected link
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.tryDeletingProtectedLink()}
          >
            Try deleting the protected link
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.declineDeletion()}
          >
            Decline deleting the backup link
          </button>
          <button type="button" onClick={() => controls.current?.cancel()}>
            Start and cancel a connection
          </button>
          <button
            type="button"
            onClick={() => controls.current?.previewReconnection()}
          >
            Preview moving the backup link
          </button>
          <button
            type="button"
            onClick={() => controls.current?.selectBackupLink()}
          >
            Show backup link endpoints
          </button>
          <button
            type="button"
            onClick={() => controls.current?.selectBackup()}
          >
            Select backup for diagram tools
          </button>
          <button
            type="button"
            onClick={() => controls.current?.resizeBackup()}
          >
            Resize backup to 120 × 60
          </button>
          <button type="button" onClick={() => controls.current?.openLabel()}>
            Rename backup
          </button>
          <button
            type="button"
            onClick={() => controls.current?.rejectConcurrentConnection()}
          >
            Try a concurrent connection
          </button>
          <button
            type="button"
            onClick={() => controls.current?.rejectStalePlan()}
          >
            Try a stale reconnection
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => controls.current?.cancelDiagramEdit()}
          >
            Cancel label edit
          </button>
        </div>
        <div
          ref={host}
          role="region"
          aria-label="Editable network connections"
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
