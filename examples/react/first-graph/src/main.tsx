/// <reference types="vite/client" />
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createServiceRenderer,
  graphFromText,
  graphMessage,
  initialRecords,
  prefersDark,
  themeFor,
  themes,
  watchColorScheme
} from '../../../shared/first-own-graph'
import './style.css'

const initialText = JSON.stringify(initialRecords, null, 2)
const initialGraph = graphFromText(initialText)
const layout = createCircularLayout({
  radius: 120,
  startAngle: (5 * Math.PI) / 6
})
const fit = { padding: 40, extent: 'rendered', maxZoom: 1.5 } as const
const theme = themes.blue // Choose themes.teal for a different default node color.

function App(): React.ReactElement {
  const view = React.useRef<GraphRef>(null)
  const [text, setText] = React.useState(initialText)
  const [graph, setGraph] = React.useState(initialGraph)
  const [status, setStatus] = React.useState(graphMessage(graph.nodes.length))
  const [clicked, setClicked] = React.useState('Nothing clicked yet.')
  const [dark, setDark] = React.useState(prefersDark)
  React.useEffect(() => watchColorScheme(setDark), [])
  // Reframe on a surface resize without resetting selection or rerunning layout.
  React.useEffect(() => {
    const engine = view.current?.getEngine()
    return engine?.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) engine.fitToView(fit)
    })
  }, [dark])
  // A new theme object recreates the engine, so keep one per color scheme.
  const graphTheme = React.useMemo(() => themeFor(theme, dark), [dark])
  function load(): void {
    try {
      const next = graphFromText(text) // Validate before changing React state.
      setGraph(next)
      setStatus(graphMessage(next.nodes.length))
      setClicked('Nothing clicked yet.')
    } catch (error) {
      setStatus(`Could not load data; previous graph kept. ${String(error)}`)
    }
  }
  return (
    <>
      <Graph
        ref={view}
        rendererFactory={createServiceRenderer}
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        ariaLabel="Service dependency graph"
        className="graph-surface"
        theme={graphTheme}
        onNodeClick={({ nodeId }) => setClicked(`Node: ${nodeId}`)}
        onEdgeClick={({ edgeId }) => setClicked(`Connection: ${edgeId}`)}
        onCanvasClick={() => setClicked('Canvas: selection cleared.')}
        onError={(error) => setStatus(`Graph failed: ${String(error)}`)}
      />
      <form id="data-form">
        <label htmlFor="records">Your service records (JSON)</label>
        <textarea
          id="records"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="button" onClick={load}>
          Load records
        </button>
      </form>
      <output id="status" aria-live="polite">
        {status}
      </output>
      <output id="clicked" aria-live="polite">
        {clicked}
      </output>
    </>
  )
}
const root = createRoot(document.querySelector('#root') as HTMLElement)
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
function dispose(): void {
  window.removeEventListener('pagehide', dispose)
  root.unmount() // Graph disposes its input binding, engine and renderer.
}
window.addEventListener('pagehide', dispose, { once: true })
if (import.meta.hot) import.meta.hot.dispose(dispose)
