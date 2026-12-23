import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createLayoutUpdateDemo,
  initialLayoutDemoGraph,
  layoutDemoStartingZoom,
  layoutDemoTheme,
  layoutDemoInteractionStyles,
  type LayoutDemoNode
} from '../../../shared/layout-update-demo.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import '../../../shared/layout-update-demo.css'
function App() {
  const elements = React.useRef({} as Record<string, HTMLElement | null>)
  const renderer = React.useRef<DemoShellRenderer<LayoutDemoNode> | null>(null)
  const session = React.useRef<ReturnType<
    typeof createLayoutUpdateDemo
  > | null>(null)
  const [mounted, setMounted] = React.useState(true)
  const graph = React.useMemo(initialLayoutDemoGraph, [])
  const rendererFactory = React.useCallback(() => {
    renderer.current = new DemoShellRenderer<LayoutDemoNode>({
      labels: { minZoom: 0 }
    })
    return renderer.current
  }, [])
  const ready = React.useCallback((api: GraphRef<LayoutDemoNode>) => {
    session.current?.dispose()
    const el = (id: string) => elements.current[id]!
    session.current = createLayoutUpdateDemo(
      api.getEngine()!,
      renderer.current!,
      {
        surface: el('graph'),
        controls: el('controls'),
        companion: el('companion'),
        status: el('status'),
        evidence: el('evidence')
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
      <header className="demo-header">
        <div>
          <p className="demo-eyebrow">React · Data updates</p>
          <h1>Control layout updates in React</h1>
        </div>
      </header>
      <div className="workspace">
        <div className="layout-scene demo-stage">
          <div
            id="graph"
            className="demo-graph"
            ref={(node) => {
              elements.current.graph = node
            }}
          >
            {mounted ? (
              <Graph<LayoutDemoNode>
                graph={graph}
                graphUpdatePolicy="preserve"
                theme={layoutDemoTheme}
                interactionStyles={layoutDemoInteractionStyles}
                defaultViewport={{ zoom: layoutDemoStartingZoom }}
                interactive={false}
                rendererFactory={rendererFactory}
                onReady={ready}
                className="react-graph"
                ariaLabel="Layout update graph"
              />
            ) : (
              <p>Graph unmounted.</p>
            )}
          </div>
          <div
            id="controls"
            ref={(node) => {
              elements.current.controls = node
            }}
          />
          <p
            id="status"
            className="demo-status"
            role="status"
            aria-live="polite"
            ref={(node) => {
              elements.current.status = node
            }}
          />
        </div>
        <div
          id="companion"
          className="demo-panel"
          ref={(node) => {
            elements.current.companion = node
          }}
        />
      </div>
      <p>
        The same public controller, real asynchronous local fixture fetch,
        source companion and input session as Vanilla. This is a simulated
        paginated API, not an external backend. React creates no second
        layout/selection store.
      </p>
      <p>
        Manual is the default. Gateway is a layout pin; Database is
        application-controlled. Local mode releases Cache only. Camera focus and
        full unpinned arrangement remain explicit actions.
      </p>
      <details className="demo-diagnostics">
        <summary>Placement details</summary>
        <pre
          id="evidence"
          ref={(node) => {
            elements.current.evidence = node
          }}
        />
      </details>
      {!mounted && (
        <button onClick={() => setMounted(true)}>Remount demo</button>
      )}
      <p>
        <a href="/docs/concepts/layout-updates.html">
          Public controller contract and limits
        </a>
      </p>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
