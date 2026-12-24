import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  mountSelectionResize,
  resizeFixture,
  type ResizeReport
} from './recipes/selection-resize'
import source from './recipes/selection-resize?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'selection-resize',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ScaleSelectedRectangles = {
  name: 'Resize several nodes at once',
  render: function ScaleSelectedRectangles() {
    const surface = useRef<HTMLDivElement>(null)
    const handle = useRef<HTMLButtonElement>(null)
    const recipe = useRef<ReturnType<typeof mountSelectionResize>>()
    const [report, setReport] = useState<ResizeReport>()
    useEffect(() => {
      if (!surface.current || !handle.current) return
      const mounted = mountSelectionResize(
        surface.current,
        handle.current,
        setReport
      )
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    function download() {
      const image = recipe.current?.svg()
      if (!image) return
      const link = document.createElement('a')
      link.href = image.dataUrl
      link.download = 'selection-resize.svg'
      link.click()
    }

    return (
      <Chrome>
        <h1>Resize several nodes at once</h1>
        <p id="selection-resize-help">
          Drag the bottom-right handle. The top-left corner stays fixed. At the
          handle, use the arrow keys to preview, Enter to apply, or Escape to
          discard. Every rectangle keeps its own size limits.
        </p>
        <fieldset className="catalog-controls">
          <legend>Selected rectangles</legend>
          {resizeFixture.map(({ id, label }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={report?.selected.includes(id) ?? true}
                onChange={(event) =>
                  recipe.current?.setSelected(id, event.target.checked)
                }
              />{' '}
              {label}
            </label>
          ))}
          <label>
            <input type="checkbox" disabled /> Outside selection (fixed)
          </label>
        </fieldset>
        <div className="catalog-preview" style={{ position: 'relative' }}>
          <div
            ref={surface}
            role="region"
            aria-label="Selection resize canvas"
            className="catalog-canvas"
          />
          <button
            ref={handle}
            type="button"
            hidden
            aria-label="Scale frame from bottom right"
            aria-describedby="selection-resize-help"
            style={{
              position: 'absolute',
              transform: 'translate(-50%, -50%)',
              touchAction: 'none',
              width: 44,
              height: 44
            }}
          >
            <span aria-hidden="true">↘</span>
          </button>
        </div>
        <p role="status" aria-label="Selection resize result">
          {report?.message}
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            disabled={!report?.undoCount}
            onClick={() => recipe.current?.undo()}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!report?.redoCount}
            onClick={() => recipe.current?.redo()}
          >
            Redo
          </button>
          <button type="button" onClick={download}>
            Export committed SVG
          </button>
          <button type="button" onClick={() => recipe.current?.hostMove()}>
            Simulate a host move
          </button>
        </div>
        <details>
          <summary>Inspect graph records</summary>
          <pre aria-label="Resize records">
            {JSON.stringify(report, null, 2)}
          </pre>
        </details>
        <Source source={source} />
      </Chrome>
    )
  }
}
