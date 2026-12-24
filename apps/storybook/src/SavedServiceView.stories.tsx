import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountSavedServiceView,
  type BookmarkAction
} from './recipes/saved-service-view'
import source from './recipes/saved-service-view?raw'

export default {
  title: 'Interaction and filtering/Saved views',
  id: 'saved-service-view',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const RestoreServiceBookmark = {
  name: 'Save and restore views',
  render: function RestoreServiceBookmark() {
    const host = useRef<HTMLDivElement>(null)
    const bookmark = useRef<ReturnType<typeof mountSavedServiceView>>()
    const [result, setResult] = useState<unknown>()
    const [saved, setSaved] = useState<'aggregate' | 'project'>()
    useEffect(() => {
      if (!host.current) return
      const example = mountSavedServiceView(host.current, setResult)
      bookmark.current = example
      return () => {
        bookmark.current = undefined
        example.destroy()
      }
    }, [])
    function update(action: BookmarkAction) {
      bookmark.current?.update(action)
      if (action === 'aggregate' || action === 'project') setSaved(action)
    }
    return (
      <Chrome>
        <h1>Save and restore views</h1>
        <p>
          Save a view with its filter, selection and appearance. Change the
          view, then use the bookmark to go back. The details show how each part
          is stored and what happens when restoring fails.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => update('aggregate')}>
            Save protocol aggregate
          </button>
          <button type="button" onClick={() => update('project')}>
            Save dependency path
          </button>
          <button
            type="button"
            disabled={!saved}
            onClick={() => update('change')}
          >
            Clear the active view
          </button>
          <button
            type="button"
            disabled={!saved}
            onClick={() => update('restore')}
          >
            Restore bookmark
          </button>
          <button
            type="button"
            disabled={saved !== 'aggregate'}
            onClick={() => update('unregistered')}
          >
            Restore with a missing format
          </button>
          <button
            type="button"
            disabled={!saved}
            onClick={() => update('broken presentation')}
          >
            Make the last step fail
          </button>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Saved service graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
