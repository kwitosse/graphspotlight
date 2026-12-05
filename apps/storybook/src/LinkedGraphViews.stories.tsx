import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountLinkedGraphViews,
  type LinkedGraphViewsReadout
} from './recipes/linked-graph-views'
import source from './recipes/linked-graph-views?raw'

export default {
  title: 'Navigation and minimap/Linked graph views',
  id: 'linked-graph-views'
}

const panels = [
  { id: 'overview', name: 'Overview', flex: '3 1 21rem', height: 236 },
  { id: 'review', name: 'Review', flex: '2 1 17rem', height: 198 }
] as const

export const CompareViews = {
  name: 'Navigate two views of the same graph',
  render: function CompareViews() {
    const overview = useRef<HTMLDivElement>(null)
    const review = useRef<HTMLDivElement>(null)
    const comparison = useRef<ReturnType<typeof mountLinkedGraphViews>>()
    const [state, setState] = useState<LinkedGraphViewsReadout>()
    useEffect(() => {
      if (!overview.current || !review.current) return
      const mounted = mountLinkedGraphViews(
        { overview: overview.current, review: review.current },
        setState
      )
      comparison.current = mounted
      return () => {
        comparison.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Navigate two views of the same graph</h1>
        <p>
          Both views start independently. Link the camera to share its world
          center and zoom, or link selection to match visible nodes and
          connections by source ID. On relink, both views use the last selection
          or clear action from either view, including while unlinked. Filters
          only change what each view shows. Reset clears the remembered
          selection, restores the cameras and filter, and unlinks both controls.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={state?.linkCameras ?? false}
              onChange={(event) =>
                comparison.current?.setCameraLink(event.currentTarget.checked)
              }
            />{' '}
            Link cameras
          </label>
          <label>
            <input
              type="checkbox"
              checked={state?.linkSelection ?? false}
              onChange={(event) =>
                comparison.current?.setSelectionLink(
                  event.currentTarget.checked
                )
              }
            />{' '}
            Link selection
          </label>
          <label>
            <input
              type="checkbox"
              checked={state?.filterReview ?? true}
              onChange={(event) =>
                comparison.current?.setReviewFilter(event.currentTarget.checked)
              }
            />{' '}
            Hide Archive in Review
          </label>
          <button type="button" onClick={() => comparison.current?.reset()}>
            Reset comparison
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
          {panels.map(({ id, name, flex, height }) => {
            const view = state?.views[id]
            const selected = [
              ...(view?.selectedNodeIds.map((id) => 'node ' + id) ?? []),
              ...(view?.selectedEdgeIds.map((id) => 'edge ' + id) ?? [])
            ]
            const hiddenSelection = state?.hiddenSelection[id]
            const hidden = [
              ...(hiddenSelection?.selectedNodeIds.map((id) => 'node ' + id) ??
                []),
              ...(hiddenSelection?.selectedEdgeIds.map((id) => 'edge ' + id) ??
                [])
            ]
            return (
              <section
                key={id}
                aria-label={name}
                style={{ flex, minWidth: 0 }}
                data-size={view ? JSON.stringify(view.size) : undefined}
                data-camera={view ? JSON.stringify(view.camera) : undefined}
                data-camera-intents={view?.cameraIntents}
                data-camera-copies={view?.cameraCopies}
                data-selection-intents={view?.selectionIntents}
                data-selection-copies={view?.selectionCopies}
              >
                <h2>{name}</h2>
                <div
                  ref={id === 'overview' ? overview : review}
                  className="catalog-preview"
                  role="region"
                  aria-label={name + ' graph'}
                  tabIndex={0}
                  style={{ position: 'relative', height, overflow: 'hidden' }}
                />
                <div
                  className="catalog-controls"
                  style={{ marginBlockStart: '0.75rem' }}
                >
                  <button
                    type="button"
                    onClick={() => comparison.current?.pan(id, -1)}
                  >
                    Pan left
                  </button>
                  <button
                    type="button"
                    onClick={() => comparison.current?.pan(id, 1)}
                  >
                    Pan right
                  </button>
                  <button
                    type="button"
                    onClick={() => comparison.current?.zoom(id, 1 / 1.25)}
                  >
                    Zoom out
                  </button>
                  <button
                    type="button"
                    onClick={() => comparison.current?.zoom(id, 1.25)}
                  >
                    Zoom in
                  </button>
                  <label>
                    Select node{' '}
                    <select
                      value=""
                      onChange={(event) =>
                        comparison.current?.selectNode(
                          id,
                          event.currentTarget.value
                        )
                      }
                    >
                      <option value="" disabled>
                        Choose…
                      </option>
                      {view?.nodes.map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label ?? id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => comparison.current?.selectNode(id, null)}
                  >
                    Clear selection
                  </button>
                </div>
                <p role="status">
                  Selected: {selected.join(', ') || 'None'}
                  {hidden.length > 0 && <>. Hidden here: {hidden.join(', ')}</>}
                </p>
              </section>
            )
          })}
        </div>
        <Source source={source} />
      </Chrome>
    )
  }
}
