import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountEngineJournal } from './recipes/engine-journal'
import source from './recipes/engine-journal?raw'

export default {
  title: 'API reference/Diagnostics',
  id: 'engine-journal',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectLifecycle = {
  name: 'Follow events during a graph update',
  render: function EngineJournal() {
    const host = useRef<HTMLDivElement>(null)
    const journal = useRef<ReturnType<typeof mountEngineJournal>>()
    const [report, setReport] = useState<unknown>()
    const [busy, setBusy] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const recorder = mountEngineJournal(host.current, setReport)
      journal.current = recorder
      return () => {
        journal.current = undefined
        recorder.destroy()
      }
    }, [])
    const run = async (mode: 'apply' | 'cancel' | 'stale' | 'error') => {
      setBusy(true)
      try {
        await journal.current?.run(mode)
      } finally {
        setBusy(false)
      }
    }
    return (
      <Chrome>
        <h1>Follow events during a graph update</h1>
        <p>
          Run, cancel or interrupt a layout and read each event in order. The
          times come from an example clock.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('apply')}
          >
            Apply a layout
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('cancel')}
          >
            Cancel a pending layout
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('stale')}
          >
            Edit the graph during layout
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run('error')}
          >
            Test a failed layout
          </button>
          <button
            type="button"
            onClick={() => journal.current?.updateView(false)}
          >
            Hide archive service
          </button>
          <button
            type="button"
            onClick={() => journal.current?.updateView(true)}
          >
            Reject a failed filter
          </button>
        </div>
        <div className="catalog-controls">
          <button type="button" onClick={() => journal.current?.testRenderer()}>
            Test paint and observer failure
          </button>
          <button
            type="button"
            onClick={() => journal.current?.recoverRenderer()}
          >
            Recover graph paint
          </button>
          <button
            type="button"
            onClick={() => journal.current?.auditUnavailableView()}
          >
            Recover from outdated data
          </button>
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                journal.current?.record(event.target.checked)
              }
            />{' '}
            Record lifecycle events
          </label>
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                journal.current?.includeReports(event.target.checked)
              }
            />{' '}
            Include renderer reports
          </label>
          <button type="button" onClick={() => journal.current?.clear()}>
            Reset journal
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Service lifecycle graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
