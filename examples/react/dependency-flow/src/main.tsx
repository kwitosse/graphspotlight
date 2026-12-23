import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph, type GraphRef } from '@graphspotlight/react'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  initialDependencyGraph,
  dependencyFlowTheme,
  type FlowNode,
  type FlowEdge
} from '../../../shared/dependency-flow-data.js'
import {
  createDependencyFlowSession,
  type DependencyFlowSession
} from '../../../shared/dependency-flow-session.js'
import '../../../shared/node-card.css'
import '../../../shared/dependency-flow.css'

function App(): React.ReactElement {
  const guidance = React.useRef<HTMLDivElement>(null)
  const controls = React.useRef<HTMLDivElement>(null),
    source = React.useRef<HTMLDivElement>(null),
    results = React.useRef<HTMLDivElement>(null),
    minimap = React.useRef<HTMLDivElement>(null),
    evidence = React.useRef<HTMLOutputElement>(null)
  const renderer = React.useRef<CanvasGraphRenderer<FlowNode, FlowEdge> | null>(
    null
  )
  const session = React.useRef<DependencyFlowSession | null>(null)
  const [mounted, setMounted] = React.useState(true)
  const rendererFactory = React.useCallback(() => {
    const next = new DemoShellRenderer<FlowNode, FlowEdge>()
    renderer.current = next
    return next
  }, [])
  const ready = React.useCallback((api: GraphRef<FlowNode, FlowEdge>) => {
    session.current?.dispose()
    const engine = api.getEngine()!
    session.current = createDependencyFlowSession(
      engine,
      renderer.current!,
      {
        guidance: guidance.current!,
        controls: controls.current!,
        source: source.current!,
        results: results.current!,
        minimap: minimap.current!,
        evidence: evidence.current!
      },
      () => setMounted(false)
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
    <main className="demo">
      <h1>Load neighbors and find cycles in React</h1>
      <div id="journey-guide" ref={guidance} />
      <div className="dependency-workspace">
        <div className="dependency-graph-column">
          {mounted ? (
            <Graph<FlowNode, FlowEdge>
              graph={initialDependencyGraph}
              graphUpdatePolicy="preserve"
              rendererFactory={rendererFactory}
              theme={dependencyFlowTheme}
              className="dependency-graph demo-stage"
              ariaLabel="Dependency journey graph"
              onReady={ready}
            />
          ) : (
            <p>Graph disposed.</p>
          )}
          <div id="journey-controls" ref={controls} />
          <div className="dependency-overview-row">
            <div id="minimap" ref={minimap} />
            <section>
              <h2>Analysis results</h2>
              <div id="cycle-results" ref={results} />
            </section>
          </div>
        </div>
        <aside>
          <h2>Services and connections</h2>
          <div id="source-items" ref={source} />
        </aside>
      </div>
      <p>
        Thin React adapter: the same public session, source companion, HTML
        cards and result presenter as Vanilla.
      </p>
      <p>
        The paginated API is simulated by a static fixture catalog. Requests use
        real asynchronous fetch and cancellation; no external backend is
        connected.
      </p>
      <output id="evidence" ref={evidence} aria-live="off" />
    </main>
  )
}
const root = createRoot(document.querySelector('#root')!)
root.render(<App />)
window.addEventListener('pagehide', () => root.unmount(), { once: true })
