import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph, createReactHtmlNodeLayer, type GraphRef } from '@graphora/react'
import { CanvasGraphRenderer } from '@graphora/renderer'
import {
  attachLocalGroupDemo,
  localGroupGraph,
  localGroupTheme,
  type LocalGroupCardFactory
} from '../../../shared/local-group-demo.js'
import '../../../shared/local-group-demo.css'
const cards: LocalGroupCardFactory = (measurements, width, inspect) =>
  createReactHtmlNodeLayer({
    id: 'local-group-react-cards',
    measurements,
    createRoot,
    minZoom: 0,
    maxMounted: 20,
    maxCardSize: { width: 1100, height: 360 },
    estimatedSize: { width: 170, height: 80 },
    renderCard: (context) => (
      <article
        className="group-card"
        style={{ width: width(context.node.key) }}
      >
        <strong>{context.node.label ?? context.node.key}</strong>
        <br />
        <button onClick={() => inspect(context)}>Select</button>
      </article>
    )
  })
function App() {
  const refs = React.useRef<Record<string, HTMLElement | null>>({})
  const renderer = React.useRef<CanvasGraphRenderer | null>(null)
  const session = React.useRef<ReturnType<typeof attachLocalGroupDemo> | null>(
    null
  )
  const graph = React.useMemo(localGroupGraph, [])
  const factory = React.useCallback(() => {
    renderer.current = new CanvasGraphRenderer()
    return renderer.current
  }, [])
  const ready = React.useCallback((api: GraphRef) => {
    session.current?.dispose()
    const el = (id: string) => refs.current[id]!
    session.current = attachLocalGroupDemo(
      api.getEngine()!,
      renderer.current!,
      el('graph'),
      el('controls'),
      el('status'),
      el('evidence'),
      cards
    )
  }, [])
  React.useEffect(
    () => () => {
      session.current?.dispose()
      session.current = null
    },
    []
  )
  return (
    <main>
      <h1>Local group regions with React cards</h1>
      <p>
        The same Engine controller and grouping provenance as Vanilla. Known
        positions return exactly; unknown members open near their former anchor.
        Nested membership uses world coordinates. Only Worker may move during
        bounded resize repair; API is pinned and Database is controlled.
      </p>
      <div
        id="controls"
        ref={(n) => {
          refs.current.controls = n
        }}
      />
      <p
        id="status"
        role="status"
        aria-live="polite"
        ref={(n) => {
          refs.current.status = n
        }}
      />
      <div
        id="graph"
        ref={(n) => {
          refs.current.graph = n
        }}
      >
        <Graph
          graph={graph}
          graphUpdatePolicy="preserve"
          theme={localGroupTheme}
          defaultViewport={{ zoom: 0.8 }}
          rendererFactory={factory}
          interactive={false}
          onReady={ready}
          className="react-graph"
        />
      </div>
      <details>
        <summary>Source, view and measurement evidence</summary>
        <pre
          id="evidence"
          ref={(n) => {
            refs.current.evidence = n
          }}
        />
      </details>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
