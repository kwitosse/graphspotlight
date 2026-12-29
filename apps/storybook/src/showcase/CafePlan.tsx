import { useEffect, useMemo, useState } from 'react'
import {
  attachLaneEditing,
  bindHistoryKeys,
  createEditCommands,
  createEditHistory,
  type LaneEditing
} from '@graphspotlight/editing'
import { createLaneTableLayer } from '@graphspotlight/engine'
import { createLaneTable, createLaneTableLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

type Task = { team: string; month: string }
const task = (name: string, team: string, month: string) =>
  card<Task>(name, { team, month })

/** The way to a new café. */
const graph = {
  nodes: [
    task('Rent rooms', 'build', 'march'),
    task('Lay cables', 'build', 'march'),
    task('Paint walls', 'build', 'april'),
    task('Buy oven', 'kitchen', 'march'),
    task('Write menu', 'kitchen', 'april'),
    task('Bake for guests', 'kitchen', 'may'),
    task('Draw logo', 'guests', 'march'),
    task('Print menu', 'guests', 'april'),
    task('Invite guests', 'guests', 'may')
  ],
  edges: [
    'Rent rooms > Lay cables > Paint walls > Bake for guests',
    'Lay cables > Buy oven > Write menu > Print menu',
    'Draw logo > Print menu > Invite guests > Bake for guests'
  ].flatMap((path) => {
    const steps = path.split(' > ')
    return steps.slice(1).map((target, index) => ({
      id: `${steps[index]} ${target}`,
      source: steps[index]!,
      target
    }))
  })
}
const start = {
  rows: [
    { id: 'build', title: 'Building' },
    { id: 'kitchen', title: 'Kitchen' },
    { id: 'guests', title: 'Guests' }
  ],
  columns: [
    { id: 'march', title: 'March' },
    { id: 'april', title: 'April' },
    { id: 'may', title: 'May' }
  ]
}

const isNarrow = window.innerWidth < 700
/** The whole plan stays in view. */
const fit = { padding: isNarrow ? 8 : 24, extent: 'rendered' } as const

export function CafePlan() {
  const look = useLook()
  const [view, setView] = useState<GraphRef<Task> | null>(null)
  const [lanes, setLanes] = useState<LaneEditing | null>(null)
  const [steps, setSteps] = useState({ canUndo: false, canRedo: false })
  const [message, setMessage] = useState('Click a title to begin.')
  const layout = useMemo(
    () =>
      createLaneTableLayout<Task>({
        table: createLaneTable(start),
        row: 'team',
        column: 'month',
        direction: isNarrow ? 'TB' : 'LR',
        stepGap: 36,
        rowHeaderSize: isNarrow ? 76 : 96
      }),
    []
  )
  const rendererFactory = useMemo(
    () => cardRenderer<Task>(createLaneTableLayer({ layout })),
    [layout]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [{ id: 'task', appearance: () => cardStyle(look.tones.blue) }]
    }),
    [look]
  )
  const engine = view?.getEngine() ?? null
  const history = useMemo(
    () => (engine ? createEditHistory(engine.store) : null),
    [engine]
  )

  useEffect(() => {
    if (!view || !engine || !history) return
    const next = attachLaneEditing<Task>({
      engine,
      renderer: view.getRenderer()!,
      layout,
      history,
      runLayout: () => engine.runLayout({ animate: true, fitToView: fit }),
      onCommit: ({ nodes, after }) => {
        // An app saves these. JSON is enough.
        if (nodes.length > 0)
          setMessage(
            nodes
              .map(({ id, to }) => `${id}: ${to.row}, ${to.column}`)
              .join('. ')
          )
        else
          setMessage(after.rows.map(({ id, title }) => title ?? id).join(', '))
      }
    })
    setLanes(next)
    // Moves inside a lane can be taken back too.
    const commands = createEditCommands(engine, { history })
    const stopKeys = bindHistoryKeys(document.body, history)
    const stopSteps = history.onChange(setSteps)
    return () => {
      stopSteps()
      stopKeys()
      commands.dispose()
      next.dispose()
    }
  }, [view, engine, history, layout])

  return (
    <>
      <div className="toolbar" role="group" aria-label="Plan">
        <button type="button" onClick={() => lanes?.add('row')}>
          Add team
        </button>
        <button type="button" onClick={() => lanes?.add('column')}>
          Add month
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
        ariaLabel="Plan for a new café, by team and month"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={fit}
        onReady={setView}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
