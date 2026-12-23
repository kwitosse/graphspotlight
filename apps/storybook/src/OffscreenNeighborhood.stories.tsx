import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountOffscreenNeighborhood } from './recipes/offscreen-neighborhood'
import source from './recipes/offscreen-neighborhood?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'offscreen-neighborhood',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const FollowNeighbor = {
  name: 'Jump to neighbors outside the view',
  args: { dense: false, corners: false },
  render: function OffscreenNeighborhood({
    dense,
    corners
  }: {
    dense: boolean
    corners: boolean
  }) {
    const host = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountOffscreenNeighborhood>>()
    const [target, setTarget] = useState<string | null>(null)
    const [scene, setScene] = useState<unknown>(null)

    useEffect(() => {
      if (!host.current) return
      const mounted = mountOffscreenNeighborhood(
        host.current,
        setTarget,
        setScene,
        corners ? 'corners' : dense
      )
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.dispose()
      }
    }, [corners, dense])

    return (
      <Chrome>
        <h1>Jump to neighbors outside the view</h1>
        <p>
          Router is the selected anchor. Choose a neighbor at the graph edge to
          bring it into view at the current zoom.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => recipe.current?.reset()}>
            Reset camera
          </button>
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                recipe.current?.setTracked(event.target.checked)
              }
            />{' '}
            Track Router
          </label>
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          style={{ height: 320 }}
          role="region"
          aria-label="Network graph"
          tabIndex={0}
        />
        <p role="status">
          {target
            ? `Camera centered on ${target}.`
            : 'Choose a named neighbor.'}
        </p>
        <details>
          <summary>Inspect scene state</summary>
          <pre aria-label="Scene state" tabIndex={0}>
            {JSON.stringify(scene, null, 2)}
          </pre>
        </details>
        <Source source={source} />
      </Chrome>
    )
  }
}
