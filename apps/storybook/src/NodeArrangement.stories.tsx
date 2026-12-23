import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  arrangementNodes,
  mountNodeArrangement
} from './recipes/node-arrangement'
import source from './recipes/node-arrangement?raw'

export default {
  title: 'Editing, import and export/Move and resize',
  id: 'node-arrangement',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ArrangeSelectedNodes = {
  name: 'Align and distribute nodes',
  render: function ArrangeSelectedNodes() {
    const scope = useRef<HTMLElement>(null)
    const surface = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountNodeArrangement>>()
    const [selected, setSelected] = useState<string[]>(() =>
      arrangementNodes.map(({ id }) => id)
    )
    const [report, setReport] = useState<{
      message: string
      state: unknown
    }>()
    useEffect(() => {
      if (!scope.current || !surface.current) return
      const mounted = mountNodeArrangement(
        surface.current,
        scope.current,
        setReport
      )
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])
    return (
      <Chrome>
        <section ref={scope} aria-labelledby="arrange-title">
          <h1 id="arrange-title">Align and distribute nodes</h1>
          <p>
            Align to Ingress or space the measured rectangles between the
            outermost nodes. Cache stays fixed. Use the checkboxes and buttons
            with the keyboard, or use Ctrl/Cmd+Z to undo and Shift+Ctrl/Cmd+Z to
            redo.
          </p>
          <fieldset className="catalog-controls">
            <legend>Selected nodes</legend>
            {arrangementNodes.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={selected.includes(id)}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...selected, id]
                      : selected.filter((key) => key !== id)
                    setSelected(next)
                    recipe.current?.setSelected(next)
                  }}
                />
                {label}
                {id === 'cache'
                  ? ' (fixed)'
                  : id === 'ingress'
                    ? ' (anchor)'
                    : ''}
              </label>
            ))}
          </fieldset>
          <div className="catalog-controls">
            <button
              type="button"
              onClick={() => recipe.current?.run('y', 'start')}
            >
              Align top
            </button>
            <button
              type="button"
              onClick={() => recipe.current?.run('x', 'start')}
            >
              Align left
            </button>
            <button
              type="button"
              onClick={() => recipe.current?.run('x', 'center')}
            >
              Align horizontal centers
            </button>
            <button
              type="button"
              onClick={() => recipe.current?.run('y', 'center')}
            >
              Align vertical centers
            </button>
            <button type="button" onClick={() => recipe.current?.run('x')}>
              Distribute horizontally
            </button>
            <button type="button" onClick={() => recipe.current?.run('y')}>
              Distribute vertically
            </button>
          </div>
          <div className="catalog-controls">
            <button type="button" onClick={() => recipe.current?.undo()}>
              Undo
            </button>
            <button type="button" onClick={() => recipe.current?.redo()}>
              Redo
            </button>
            <button type="button" onClick={() => recipe.current?.zoom()}>
              Change zoom
            </button>
            <button
              type="button"
              onClick={() => recipe.current?.tryStalePlan()}
            >
              Simulate a concurrent move
            </button>
          </div>
          <div
            ref={surface}
            role="region"
            aria-label="Arrangement canvas"
            className="catalog-preview catalog-canvas"
          />
          <p role="status" aria-label="Arrangement result">
            {report?.message}
          </p>
          <pre aria-label="World positions">
            {JSON.stringify(report?.state, null, 2)}
          </pre>
        </section>
        <Source source={source} />
      </Chrome>
    )
  }
}
