import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountFocusedDiagramNavigation } from './recipes/focused-diagram-navigation'
import source from './recipes/focused-diagram-navigation?raw'

export default {
  title: 'Interaction and filtering/Pan and zoom',
  id: 'focused-diagram-navigation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const NavigateDiagram = {
  name: 'Pan with the Space key and mouse wheel',
  render: function NavigateDiagram() {
    const surface = useRef<HTMLDivElement>(null)
    const input = useRef<ReturnType<typeof mountFocusedDiagramNavigation>>()
    const [state, setState] = useState<unknown>()
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountFocusedDiagramNavigation(surface.current, setState)
      input.current = mounted
      return () => {
        input.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Pan with the Space key and mouse wheel</h1>
        <p id="diagram-navigation-help">
          Enable diagram navigation and focus the graph. Hold Space to pan
          instead of dragging a node. Scroll to pan, or hold Ctrl or ⌘ while
          scrolling to zoom. Shift-drag the background to select a region.
        </p>
        <label>
          <input
            type="checkbox"
            onChange={(event) =>
              input.current?.setEnabled(event.currentTarget.checked)
            }
          />{' '}
          Diagram navigation
        </label>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Review diagram"
          aria-describedby="diagram-navigation-help"
          tabIndex={0}
        >
          <aside
            style={{
              position: 'absolute',
              insetInlineEnd: 8,
              insetBlockEnd: 8,
              zIndex: 1,
              padding: 8,
              background: 'var(--product-surface)'
            }}
          >
            <label>
              Review note <input aria-label="Review note" size={11} />
            </label>
            <div
              role="region"
              aria-label="Review history"
              tabIndex={0}
              style={{ maxHeight: 46, overflowY: 'auto' }}
            >
              Intake started
              <br />
              Validation complete
              <br />
              Awaiting review
              <br />
              Archive pending
            </div>
          </aside>
        </div>
        <details>
          <summary>Inspect gesture state</summary>
          <pre aria-label="Gesture state">{JSON.stringify(state, null, 2)}</pre>
        </details>
        <Source source={source} />
      </Chrome>
    )
  }
}
