import { useEffect, useId, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSpatialNavigation } from './recipes/spatial-node-navigation'
import source from './recipes/spatial-node-navigation?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'spatial-node-navigation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

function SpatialNavigationStory() {
  const surface = useRef<HTMLDivElement>(null)
  const companion = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const controls = useRef<ReturnType<typeof mountSpatialNavigation>>()
  const [active, setActive] = useState(false)
  const [message, setMessage] = useState('')
  const [hidden, setHidden] = useState(false)
  const instructions = useId()
  useEffect(() => {
    const mounted = mountSpatialNavigation(
      surface.current!,
      companion.current!,
      opener.current!,
      (enabled, note) => {
        setActive(enabled)
        setMessage(note)
      }
    )
    controls.current = mounted
    return () => {
      mounted.destroy()
      controls.current = undefined
    }
  }, [])
  return (
    <Chrome>
      <h1>Move between nodes with arrow keys</h1>
      <p id={instructions}>
        Start at Hub and press Right to focus Cache, even though no edge
        connects them. Arrows move to visible nodes by position. Space toggles
        selection, Tab leaves the graph, and Escape returns to the start button.
        The list below also lets you search and focus items by name.
      </p>
      <button
        type="button"
        ref={opener}
        aria-pressed={active}
        onClick={() =>
          active ? controls.current?.exit() : controls.current?.start()
        }
      >
        Spatial navigation
      </button>
      <div className="catalog-preview">
        <div
          className="catalog-canvas"
          role="region"
          aria-label="Service graph"
          aria-describedby={instructions}
          ref={surface}
          tabIndex={active ? 0 : -1}
        />
      </div>
      <p role="status">{message}</p>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={hidden}
            onChange={(event) => {
              setHidden(event.target.checked)
              controls.current?.hideCache(event.target.checked)
            }}
          />{' '}
          Hide Cache
        </label>
        <button type="button" onClick={() => controls.current?.moveHub()}>
          Move Hub to the right of Cache
        </button>
        <button
          type="button"
          onClick={() => {
            setHidden(false)
            controls.current?.reset()
          }}
        >
          Reset example
        </button>
      </div>
      <div ref={companion} />
      <Source source={source} />
    </Chrome>
  )
}

export const ExploreByPosition = {
  name: 'Move between nodes with arrow keys',
  render: SpatialNavigationStory
}
