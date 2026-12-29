import { useEffect, useMemo, useState } from 'react'
import { bindHistoryKeys, createEditHistory } from '@graphspotlight/editing'
import {
  attachGraphDrawing,
  type GraphDrawing,
  type GraphDrawingTool
} from '@graphspotlight/interactions'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createGraphAnnotationLayer,
  createGraphAnnotations
} from '@graphspotlight/renderer'
import { useLook } from './look'

const place = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: { x, y }
})
/** The paths of a zoo. */
const graph = {
  nodes: [
    place('Entrance', -300, 60),
    place('Penguins', -140, -90),
    place('Otters', -100, 130),
    place('Giraffes', 60, 10),
    place('Lions', 230, -110),
    place('Playground', 250, 120)
  ],
  edges: [
    'Entrance>Penguins',
    'Entrance>Otters',
    'Penguins>Giraffes',
    'Otters>Giraffes',
    'Giraffes>Lions',
    'Giraffes>Playground'
  ].map((id) => {
    const [source, target] = id.split('>') as [string, string]
    return { id, source, target, directed: false }
  })
}
const tools: readonly [GraphDrawingTool | 'move', string][] = [
  ['freehand', 'Pen'],
  ['polygon', 'Area'],
  ['ellipse', 'Ellipse'],
  ['arrow', 'Arrow'],
  ['distance', 'Distance'],
  ['edit', 'Change'],
  ['move', 'Move the graph']
]
const help: Record<string, string> = {
  freehand: 'Draw with the mouse, a pen or a finger.',
  polygon: 'Click each corner. Click the first one again to finish.',
  ellipse: 'Drag from corner to corner. Shift makes a circle.',
  arrow: 'Drag from one place to another. Arrows hold on to animals.',
  distance: 'Drag from one animal to another. Then use Move to drag one away.',
  edit: 'Click a drawing. Drag it or its handles, or use the arrow keys.',
  move: 'Drag an animal or the background.'
}

export function ZooWalk() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [tool, setTool] = useState<GraphDrawingTool | 'move'>('freehand')
  const [steps, setSteps] = useState({ canUndo: false, canRedo: false })
  const [hasSelection, setHasSelection] = useState(false)
  const [drawing, setDrawing] = useState<GraphDrawing | null>(null)
  const annotations = useMemo(() => createGraphAnnotations(), [])
  const engine = view?.getEngine() ?? null
  const history = useMemo(
    () => (engine ? createEditHistory(engine.store) : null),
    [engine]
  )

  useEffect(() => {
    const container = view?.getElement()
    if (!engine || !history || !container) return
    const renderer = view!.getRenderer()!
    const layer = createGraphAnnotationLayer({
      id: 'drawings',
      registry: annotations,
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      }),
      // One graph unit is half a meter.
      formatDistance: ({ length }) => `${Math.round(length / 2)} m`
    })
    const shown = renderer.addLayer(layer)
    const next = attachGraphDrawing(container, {
      engine,
      renderer,
      layer,
      annotations,
      history,
      color: '#c2410c'
    })
    setDrawing(next)
    const stopKeys = bindHistoryKeys(document.body, history)
    const stopSelection = next.onChange((state) =>
      setHasSelection(state.selectedId !== null)
    )
    const stopSteps = history.onChange(setSteps)
    return () => {
      stopSteps()
      stopSelection()
      stopKeys()
      next.dispose()
      shown.dispose()
    }
  }, [view, engine, history, annotations])

  useEffect(
    () => drawing?.setTool(tool === 'move' ? null : tool),
    [drawing, tool]
  )

  return (
    <>
      <div className="toolbar" role="group" aria-label="Drawing tools">
        {tools.map(([value, name]) => (
          <label key={value}>
            <input
              type="radio"
              name="tool"
              checked={tool === value}
              onChange={() => setTool(value)}
            />
            {name}
          </label>
        ))}
        <button
          type="button"
          disabled={!hasSelection}
          onClick={() => drawing?.removeSelected()}
        >
          Delete
        </button>
        <button
          type="button"
          disabled={!steps.canUndo}
          onClick={() => history?.undo()}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!steps.canRedo}
          onClick={() => history?.redo()}
        >
          Redo
        </button>
      </div>
      <Graph
        className="surface"
        ariaLabel="Map of a zoo to draw on"
        graph={graph}
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        onReady={setView}
      />
      <p className="status" role="status">
        {help[tool]}
      </p>
    </>
  )
}
