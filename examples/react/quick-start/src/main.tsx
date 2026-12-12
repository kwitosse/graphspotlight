/// <reference types="vite/client" />
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import type { GraphId } from '@graphspotlight/core'
import {
  createServiceRenderer,
  colors,
  darkColors,
  dependencyGraphLabel,
  dependencyText,
  firstDependency,
  graph,
  interactionStyles,
  prefersDark,
  starterFit,
  watchColorScheme,
  withPayments,
  type StarterGraph
} from '../../../shared/quick-start'
import './style.css'

const layout = createCircularLayout({ preserveExistingPositions: true })

function App() {
  const view = React.useRef<GraphRef>(null)
  const inspect = React.useRef<HTMLButtonElement>(null)
  const [data, setData] = React.useState<StarterGraph>(graph)
  const [edge, setEdge] = React.useState<GraphId>()
  const [error, setError] = React.useState('')
  // A new theme keeps the selection and camera with graphUpdatePolicy="preserve".
  const [dark, setDark] = React.useState(prefersDark)
  React.useEffect(() => watchColorScheme(setDark), [])
  // Reframe on a surface resize without resetting selection or rerunning layout.
  React.useEffect(() => {
    const engine = view.current?.getEngine()
    return engine?.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) engine.fitToView(starterFit)
    })
  }, [dark])
  const inspectDependency = (id: GraphId) => {
    view.current?.setSelection({ selectedEdgeIds: [id] })
  }
  return (
    <>
      <Graph
        ref={view}
        rendererFactory={createServiceRenderer}
        graph={data}
        graphUpdatePolicy="preserve"
        layout={layout}
        interactionStyles={interactionStyles}
        theme={dark ? darkColors : colors}
        fitToViewOnLayout={starterFit}
        className="graph"
        ariaLabel={dependencyGraphLabel(data)}
        onSelectionChange={({ selectedEdgeIds }) => setEdge(selectedEdgeIds[0])}
        onError={(error) => setError(String(error))}
      />
      <div className="controls">
        <button
          ref={inspect}
          aria-pressed={edge === firstDependency}
          onClick={() => inspectDependency(firstDependency)}
        >
          Inspect Gateway → Orders
        </button>
        <button
          aria-describedby="updated-text"
          disabled={data === withPayments}
          onClick={(event) => {
            if (document.activeElement === event.currentTarget) {
              inspect.current?.focus({ preventScroll: true })
            }
            setData(withPayments)
          }}
        >
          Add Payments
        </button>
        {data.edges
          .filter(({ id }) => id !== firstDependency)
          .map(({ id }) => (
            <button
              key={id}
              aria-pressed={edge === id}
              onClick={() => inspectDependency(id)}
            >
              Inspect {dependencyText(data, id)}
            </button>
          ))}
        <output id="clicked">
          {error ||
            (edge === undefined
              ? 'Select a dependency.'
              : dependencyText(data, edge))}
        </output>
        <output id="updated">
          <span id="updated-text">
            {data === withPayments ? 'Payments added.' : ''}
          </span>
        </output>
      </div>
    </>
  )
}

const root = createRoot(document.querySelector('#root')!)
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
const lifetime = new AbortController()
function dispose() {
  lifetime.abort()
  root.unmount()
}
window.addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) dispose()
  },
  { signal: lifetime.signal }
)
import.meta.hot?.dispose(dispose)
