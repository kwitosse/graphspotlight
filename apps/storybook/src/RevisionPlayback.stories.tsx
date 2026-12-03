import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountRevisionPlayback,
  revisionNames,
  type RevisionPlaybackState
} from './recipes/revision-playback'
import source from './recipes/revision-playback?raw'

export default {
  title: 'Explore and filter/Compare graphs',
  id: 'revision-playback'
}

const statuses = [
  ['added', '+ Added'],
  ['removed', '− Removed'],
  ['changed', '~ Changed'],
  ['unchanged', '= Unchanged']
] as const

export const PlayRevisions = {
  name: 'Play graph revisions without losing context',
  render: function PlayRevisions() {
    const host = useRef<HTMLDivElement>(null)
    const active = useRef<ReturnType<typeof mountRevisionPlayback>>()
    const [state, setState] = useState<RevisionPlaybackState>()
    useEffect(() => {
      if (!host.current) return
      const playback = mountRevisionPlayback(host.current, setState)
      active.current = playback
      return () => {
        active.current = undefined
        playback.destroy()
      }
    }, [])

    const index = state?.index ?? 0
    const playing = state?.playing ?? false
    return (
      <Chrome>
        <h1>Play graph revisions without losing context</h1>
        <p id="revision-instructions">
          Drag the Archive before moving to the third revision. It disappears,
          then returns to the last position you gave it. Pan or zoom to follow
          the edit. Step, play, or jump to any revision.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            disabled={!state || index === 0}
            onClick={() => active.current?.goTo(index - 1)}
          >
            Previous revision
          </button>
          <button
            type="button"
            disabled={!state || index === revisionNames.length - 1}
            onClick={() => active.current?.goTo(index + 1)}
          >
            Next revision
          </button>
          <button
            type="button"
            disabled={
              !state || (!playing && index === revisionNames.length - 1)
            }
            onClick={() =>
              playing ? active.current?.pause() : active.current?.play()
            }
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={!state}
            onClick={() => active.current?.reset()}
          >
            Reset
          </button>
          <label>
            Revision{' '}
            <select
              value={index}
              disabled={!state}
              onChange={(event) =>
                active.current?.goTo(Number(event.target.value))
              }
            >
              {revisionNames.map((name, value) => (
                <option key={name} value={value}>
                  {value + 1}. {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={state?.reducedMotion ?? false}
              disabled={!state || state.systemReducedMotion}
              onChange={(event) =>
                active.current?.setReducedMotion(event.target.checked)
              }
            />{' '}
            Reduce motion{state?.systemReducedMotion ? ' (system)' : ''}
          </label>
        </div>
        <p role="status">
          Revision {index + 1} of {revisionNames.length} ·{' '}
          {revisionNames[index]} · {playing ? 'Playing' : 'Paused'}
        </p>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          style={{ overflow: 'hidden' }}
          role="region"
          aria-label="Revision graph"
          aria-describedby="revision-instructions"
          tabIndex={0}
        />
        {state && (
          <>
            <h2>Changes since the previous view</h2>
            <div className="catalog-controls" style={{ alignItems: 'start' }}>
              {statuses.map(([status, label]) => (
                <section key={status} aria-labelledby={'revision-' + status}>
                  <h3 id={'revision-' + status}>{label}</h3>
                  <ul>
                    {(['node', 'edge'] as const).flatMap((kind) =>
                      (kind === 'node' ? state.diff.nodes : state.diff.edges)
                        .filter((record) => record.status === status)
                        .map((record) => {
                          const selected =
                            kind === 'node'
                              ? state.selection.selectedNodeIds
                              : state.selection.selectedEdgeIds
                          const name = (
                            <>
                              {kind === 'node' ? 'Node' : 'Edge'}{' '}
                              {record.after?.label ??
                                record.before?.label ??
                                record.id}{' '}
                              <code>{record.id}</code>
                            </>
                          )
                          return (
                            <li key={kind + ':' + record.id}>
                              {record.after ? (
                                <button
                                  type="button"
                                  aria-pressed={selected.includes(record.id)}
                                  onClick={() =>
                                    active.current?.select(kind, record.id)
                                  }
                                >
                                  {name}
                                </button>
                              ) : (
                                name
                              )}
                              {record.fields.length > 0 &&
                                ' (' + record.fields.join(', ') + ')'}
                            </li>
                          )
                        })
                    )}
                    {state.diff.nodeIds[status].length +
                      state.diff.edgeIds[status].length ===
                      0 && <li>None</li>}
                  </ul>
                </section>
              ))}
            </div>
            <details>
              <summary>Inspect camera, selection and source records</summary>
              <pre aria-label="Revision state" tabIndex={0}>
                {JSON.stringify(
                  {
                    version: state.version,
                    camera: state.camera,
                    selection: state.selection,
                    nodes: state.nodes,
                    edges: state.edges
                  },
                  null,
                  2
                )}
              </pre>
            </details>
          </>
        )}
        <p>
          The sequence compares each destination with the last displayed
          revision. Existing records keep their positions. Returning IDs recover
          their last coordinates, and first arrivals use the sample layout.
          Selection and focus survive for IDs present in both revisions. Reset
          restores the first layout and camera and clears selection and
          remembered positions.
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}
