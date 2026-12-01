import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountAnnotationLedger } from './recipes/annotation-ledger'
import source from './recipes/annotation-ledger?raw'

export default {
  title: 'Navigate and edit/Incident annotations',
  id: 'annotation-ledger'
}

export const EditAndInspect = {
  name: 'Edit, restore and audit graph annotations',
  render: function AnnotationLedger() {
    const surface = useRef<HTMLDivElement>(null)
    const editor = useRef<HTMLDivElement>(null)
    const active = useRef<ReturnType<typeof mountAnnotationLedger>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!surface.current || !editor.current) return
      const ledger = mountAnnotationLedger(
        surface.current,
        editor.current,
        setReport
      )
      active.current = ledger
      return () => {
        active.current = undefined
        ledger.dispose()
      }
    }, [])
    return (
      <Chrome>
        <h1>Edit, restore and audit graph annotations</h1>
        <p>
          Edit an incident note or move to its anchor. Inspect how saved notes,
          geometry and observer failures are reported.
        </p>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Annotated service graph"
        />
        <div ref={editor} />
        <div className="catalog-controls">
          <button type="button" onClick={() => active.current?.roundTrip()}>
            Restore saved notes
          </button>
          <button
            type="button"
            onClick={() => active.current?.rejectLimit('world')}
          >
            Reject distant world anchor
          </button>
          <button
            type="button"
            onClick={() => active.current?.rejectLimit('offset')}
          >
            Reject excessive screen offset
          </button>
          <button type="button" onClick={() => active.current?.removeRetired()}>
            Remove the retiring service note
          </button>
          <button type="button" onClick={() => active.current?.failObserver()}>
            Save with a failing observer
          </button>
        </div>
        <pre role="status" aria-label="Annotation audit" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
