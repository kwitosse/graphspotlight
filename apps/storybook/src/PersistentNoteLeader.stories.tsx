import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountPersistentNote,
  type PersistentNoteReadout
} from './recipes/persistent-note-leader'
import source from './recipes/persistent-note-leader?raw'

export default {
  title: 'Nodes and edges/Annotations',
  id: 'persistent-note-leader',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Recipe = ReturnType<typeof mountPersistentNote>
const labels: Record<PersistentNoteReadout['status'], string> = {
  visible: 'Note visible',
  'owner-hidden': 'Source hidden by the view',
  'owner-missing': 'Source missing',
  'stale-source': 'Source view is stale',
  'invalid-geometry': 'Note geometry unavailable',
  offscreen: 'Note outside the viewport',
  empty: 'No note'
}

export const FollowSource = {
  name: 'Attach a note to a node',
  render: function PersistentNoteLeader() {
    const surface = useRef<HTMLDivElement>(null)
    const recipe = useRef<Recipe>()
    const [state, setState] = useState<PersistentNoteReadout>()
    const [image, setImage] = useState<ReturnType<Recipe['exportViewport']>>()
    const [crop, setCrop] = useState<ReturnType<Recipe['exportCrop']>>()
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountPersistentNote(surface.current, setState)
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    const anchor = state?.note?.anchor
    const owner = anchor?.type === 'node' ? String(anchor.id) : undefined
    return (
      <Chrome>
        <h1>Attach a note to a node</h1>
        <p>
          Both nodes are named Relay. Click one or choose its source ID below.
          Drag it, reflow the graph, or hide it to see what the saved note
          retains.{' '}
          <a href="../docs/concepts/persistent-note-leader.html">
            Read the recipe notes
          </a>
          .
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            disabled={
              !state?.note || !state.visibleRelays.includes('relay-west')
            }
            aria-pressed={owner === 'relay-west'}
            onClick={() => recipe.current?.anchorTo('relay-west')}
          >
            Attach to west relay
          </button>
          <button
            type="button"
            disabled={
              !state?.note || !state.visibleRelays.includes('relay-east')
            }
            aria-pressed={owner === 'relay-east'}
            onClick={() => recipe.current?.anchorTo('relay-east')}
          >
            Attach to east relay
          </button>
          <button type="button" onClick={() => void recipe.current?.reflow()}>
            Rearrange graph
          </button>
          <button
            type="button"
            aria-pressed={state?.zoom === 1.25}
            onClick={() => recipe.current?.toggleZoom()}
          >
            Zoom to 125%
          </button>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          style={{
            height: 310,
            border: 0,
            outline: '1px solid var(--product-line)',
            overflow: 'hidden'
          }}
          role="region"
          aria-label="Relay graph with note"
          data-line={JSON.stringify(state?.line ?? null)}
        />
        <p aria-label="Note text">{state?.note?.text}</p>
        <output aria-label="Note status">
          {labels[state?.status ?? 'empty']}
          {owner ? ' · ' + owner : ''}
          {state?.leaderStatus === 'anchor-outside'
            ? ' · Leader outside the frame'
            : ''}
          {state?.leaderStatus === 'anchor-covered'
            ? ' · Anchor covered by the note'
            : ''}
        </output>
        <div className="catalog-controls">
          <button
            type="button"
            disabled={!owner && !state?.hidden}
            onClick={() => recipe.current?.toggleSourceFilter()}
          >
            {state?.hidden ? 'Show hidden source' : 'Hide noted source'}
          </button>
          <button
            type="button"
            disabled={!owner || state?.status === 'owner-missing'}
            onClick={() => recipe.current?.removeSource()}
          >
            Remove noted source
          </button>
          <button
            type="button"
            disabled={!state?.note}
            onClick={() => recipe.current?.deleteNote()}
          >
            Delete note
          </button>
          <button type="button" onClick={() => recipe.current?.save()}>
            Save note document
          </button>
          <button
            type="button"
            onClick={() => setImage(recipe.current?.exportViewport())}
          >
            Capture viewport
          </button>
          <button
            type="button"
            onClick={() => setCrop(recipe.current?.exportCrop())}
          >
            Inspect graph crop
          </button>
        </div>
        <output aria-label="Note storage">{state?.storage}</output>
        {image && (
          <div className="catalog-controls">
            <a href={image.png.dataUrl} download="relay-note.png">
              Viewport PNG (2×)
            </a>
            <a href={image.svg.dataUrl} download="relay-note.svg">
              Viewport SVG
            </a>
          </div>
        )}
        {crop && (
          <div className="catalog-controls">
            <a
              href={crop.dataUrl}
              download="relay-note-crop.svg"
              data-unbounded={crop.unboundedLayerIds.join(', ')}
            >
              Graph crop SVG
            </a>
          </div>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
