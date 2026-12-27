import { createEditHistory, type EditHistory } from '@graphspotlight/editing'
import type { GraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useEffect, useMemo, useState } from 'react'

// The way of an invented short film from the first idea to the premiere.
const steps = `
Script > Casting
Script > Locations
Script > Budget
Budget > Casting
Budget > Costumes
Locations > Set
Casting > Rehearsal
Costumes > Rehearsal
Set > Shoot
Rehearsal > Shoot
Budget > Shoot
Script > Music
Shoot > Edit
Music > Edit
Costumes > Shoot
Edit > Premiere
Budget > Premiere
Casting > Premiere`

const edges = steps
  .trim()
  .split('\n')
  .map((id) => {
    const [source, target] = id.split(' > ')
    return { id, source: source!, target: target!, directed: true }
  })
const graph = {
  nodes: [
    ...new Set(edges.flatMap(({ source, target }) => [source, target]))
  ].map((id) => ({ id, label: id })),
  edges
}

export function ShortFilm() {
  const [reroutes, setReroutes] = useState(true)
  const [rightAngled, setRightAngled] = useState(false)
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  const [history, setHistory] = useState<EditHistory | null>(null)
  const [undoCount, setUndoCount] = useState(0)
  const layout = useMemo(
    () =>
      createHierarchicalLayout({
        direction: 'LR',
        edgeRouting: rightAngled ? 'orthogonal' : 'direct'
      }),
    [rightAngled]
  )

  useEffect(() => {
    if (!engine) return
    const next = createEditHistory(engine.store)
    const stop = next.onChange((state) => setUndoCount(state.undoCount))
    setHistory(next)
    return () => {
      stop()
      next.dispose()
    }
  }, [engine])

  // One drag is one step to undo.
  const step = useMemo(() => {
    let open: ReturnType<EditHistory['begin']> | undefined
    return {
      start: () => (open = history?.begin('Move')),
      end: () => {
        open?.end()
        open = undefined
      }
    }
  }, [history])

  return (
    <>
      <div className="catalog-controls">
        <label>
          <input
            type="checkbox"
            checked={reroutes}
            onChange={(event) => setReroutes(event.target.checked)}
          />{' '}
          Route edges again
        </label>
        <label>
          <input
            type="checkbox"
            checked={rightAngled}
            onChange={(event) => setRightAngled(event.target.checked)}
          />{' '}
          Right angles
        </label>
        <button
          type="button"
          disabled={undoCount === 0}
          onClick={() => history?.undo()}
        >
          Undo the move
        </button>
      </div>
      <Graph
        graph={graph}
        layout={layout}
        rerouteOnDrag={reroutes}
        onReady={(view) => setEngine(view.getEngine())}
        onNodeDragStart={step.start}
        onNodeDragEnd={step.end}
        ariaLabel="From the script to the premiere"
        style={{ width: '100%', height: 460 }}
      />
    </>
  )
}
