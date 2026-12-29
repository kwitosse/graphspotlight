import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountAnnotationLedger } from './recipes/annotation-ledger'
import source from './recipes/annotation-ledger?raw'

export default {
  title: 'Nodes and edges/Annotations',
  id: 'annotation-ledger',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const EditAndInspect = {
  name: 'Edit and restore annotations',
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
        <h1>Edit and restore annotations</h1>
        <p>
          Edit an incident note or jump to the item it belongs to. Then save and
          restore the notes and see which problems are reported.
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
            Try a position that is too far away
          </button>
          <button
            type="button"
            onClick={() => active.current?.rejectLimit('offset')}
          >
            Try an offset that is too large
          </button>
          <button type="button" onClick={() => active.current?.removeRetired()}>
            Remove the retiring service note
          </button>
          <button type="button" onClick={() => active.current?.failObserver()}>
            Save with a failing observer
          </button>
          <button
            type="button"
            onClick={() => active.current?.showOnly('world')}
          >
            Show only notes at a place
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
