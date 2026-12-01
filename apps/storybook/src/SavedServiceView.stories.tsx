import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountSavedServiceView,
  type BookmarkAction
} from './recipes/saved-service-view'
import source from './recipes/saved-service-view?raw'

export default {
  title: 'Find and explore/Saved view bookmarks',
  id: 'saved-service-view'
}

export const RestoreServiceBookmark = {
  name: 'Save and restore service views with codecs',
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
        <h1>Save and restore service views with codecs</h1>
        <p>
          Capture either a protocol aggregate or a dependency path. Change the
          active view and use the bookmark to restore its filter, selection and
          Canvas appearance. Inspect codec IDs, camera clamping and the phase
          reached when presentation fails.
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
            Restore without the traffic codec
          </button>
          <button
            type="button"
            disabled={!saved}
            onClick={() => update('broken presentation')}
          >
            Fail the final presentation phase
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
