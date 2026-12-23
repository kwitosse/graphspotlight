import { networkTheme, networkStates } from '../../../shared/quick-start.js'
import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { createCircularLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphRef,
  type GraphSelectionState
} from '@graphspotlight/react'
import type { GraphEngine } from '@graphspotlight/engine'
import { SourcePanel } from './source-panel'
import { worldToScreen } from '@graphspotlight/renderer'

import { attachKeyboardDemo } from '../../../shared/keyboard-demo'
import { attachRegionDemo } from '../../../shared/region-demo'
import type { RegionSelectionPolicy } from '@graphspotlight/interactions'
import { createDemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const graph = {
  nodes: [
    { id: 'plan', label: 'Plan' },
    { id: 'build', label: 'Build' },
    { id: 'verify', label: 'Verify' },
    { id: 'ship', label: 'Ship' }
  ],
  edges: [
    { id: 'plan-build', source: 'plan', target: 'build', directed: true },
    { id: 'build-verify', source: 'build', target: 'verify', directed: true },
    { id: 'verify-ship', source: 'verify', target: 'ship', directed: true }
  ]
}

const query = new URLSearchParams(window.location.search)
const layout = createCircularLayout({ radius: 130 })
const interactionStyles = {
  ...networkStates,
  selection: { ...networkStates.selection, edge: { strokeWidth: 6 } }
}

function App(): React.ReactElement {
  const [graphInput, setGraphInput] = React.useState(graph)
  const [showGraph, setShowGraph] = React.useState(true)
  const [clickOperation, setClickOperation] = React.useState<
    false | 'add' | 'toggle'
  >(false)
  const selectionProposals = React.useRef(0)
  const [dragStatus, setDragStatus] = React.useState('Ready')
  const [engine, setEngine] = React.useState<GraphEngine | null>(null)
  const [showSourcePanel, setShowSourcePanel] = React.useState(true)
  const keyboardHost = React.useRef<HTMLDivElement>(null)
  const disposeKeyboard = React.useRef<(() => void) | null>(null)
  const regionControls = React.useRef<HTMLDivElement>(null)
  const regionDemo = React.useRef<ReturnType<typeof attachRegionDemo> | null>(
    null
  )
  const [regionPolicy, setRegionPolicy] = React.useState<
    false | RegionSelectionPolicy
  >(false)
  React.useEffect(() => () => disposeKeyboard.current?.(), [])
  React.useEffect(() => () => regionDemo.current?.dispose(), [])
  const graphRef = React.useRef<GraphRef | null>(null)
  const [status, setStatus] = React.useState('Click a node')
  const [selection, setSelection] = React.useState<GraphSelectionState>({
    selectedNodeIds: [],
    selectedEdgeIds: []
  })

  return (
    <section className="callback-layout">
      <div ref={keyboardHost} aria-label="Keyboard callback graph">
        {showGraph ? (
          <Graph
            ref={graphRef}
            graph={graphInput}
            graphUpdatePolicy={query.has('preserve') ? 'preserve' : 'relayout'}
            layout={layout}
            fitToViewOnLayout={{ padding: 36, extent: 'rendered' }}
            ariaLabel="React callback graph example"
            className="graph-surface"
            rendererFactory={createDemoShellRenderer}
            theme={networkTheme}
            selection={selection}
            interactive={{
              dragSelectedNodes: true,
              ...(query.has('autopan')
                ? { edgeAutoPan: { edgeZonePx: 44, speedPxPerSecond: 720 } }
                : {}),
              ...(query.has('navigation')
                ? {
                    middleButtonPan: true,
                    doubleClickZoom: 2,
                    wheelZoomSensitivity: 0.004,
                    pinchZoomSensitivity: 0.014
                  }
                : {}),
              modifiedClickSelection: clickOperation,
              regionSelection:
                regionPolicy && query.has('region-elements')
                  ? { ...regionPolicy, startOnElement: true }
                  : regionPolicy
            }}
            onViewportChange={(viewport) => {
              if (keyboardHost.current) {
                keyboardHost.current.dataset.navigationZoom = String(
                  viewport.zoom
                )
                keyboardHost.current.dataset.navigationCenterX = String(
                  viewport.center.x
                )
              }
            }}
            onRegionChange={(event) =>
              regionDemo.current?.onRegionChange(event)
            }
            interactionStyles={interactionStyles}
            onNodeClick={(event) => {
              setStatus(`Selected ${String(event.nodeId)}`)
            }}
            // This demo binds its own keys to the graph.
            itemList={false}
            tabIndex={0}
            onCanvasClick={() => {
              setStatus('Selection cleared')
            }}
            onSelectionChange={(next, proposal) => {
              if (!proposal || proposal.isCurrent()) {
                if (keyboardHost.current)
                  keyboardHost.current.dataset.selectionProposals = String(
                    ++selectionProposals.current
                  )
                setSelection(next)
              }
            }}
            onNodeDragLifecycle={(event) => {
              setDragStatus(
                event.phase === 'cancelled' ? event.reason : event.phase
              )
            }}
            onNodeDragEnd={(event) => {
              if (event.group) {
                setStatus(
                  `${event.group.members.length} nodes: ${event.group.reason}`
                )
                if (keyboardHost.current)
                  keyboardHost.current.dataset.groupEnd = event.group.reason
              }
            }}
            onReady={(api) => {
              graphRef.current = api
              setEngine(api.getEngine())
              regionDemo.current?.dispose()
              const surface =
                keyboardHost.current?.querySelector<HTMLElement>('[role="img"]')
              if (surface && regionControls.current)
                regionDemo.current = attachRegionDemo(
                  surface,
                  regionControls.current,
                  setRegionPolicy
                )
              disposeKeyboard.current?.()
              const engine = api.getEngine()
              engine?.onLifecycle('render:after', () => {
                if (keyboardHost.current && engine) {
                  const viewport = engine.getViewport()
                  keyboardHost.current.dataset.centerX = String(
                    viewport.center.x
                  )
                  keyboardHost.current.dataset.zoom = String(viewport.zoom)
                  keyboardHost.current.dataset.sourceVersion = String(
                    engine.snapshot().version
                  )
                  keyboardHost.current.dataset.selection = JSON.stringify({
                    selectedNodeIds:
                      engine.getInteractionState().selectedNodeIds,
                    selectedEdgeIds:
                      engine.getInteractionState().selectedEdgeIds
                  })
                  keyboardHost.current.dataset.positions = JSON.stringify(
                    engine.snapshot().nodes.map((node) => ({
                      id: node.id,
                      position: node.position,
                      screen: node.position
                        ? worldToScreen(viewport, node.position)
                        : null
                    }))
                  )
                }
              })
              if (keyboardHost.current && engine)
                disposeKeyboard.current = attachKeyboardDemo(
                  keyboardHost.current,
                  engine,
                  setSelection,
                  surface ?? undefined
                )
            }}
          />
        ) : null}
      </div>
      <aside className="status-panel demo-panel">
        <div
          ref={regionControls}
          role="group"
          aria-label="Region selection controls"
        />
        <button
          type="button"
          onClick={() => setShowSourcePanel((value) => !value)}
        >
          {showSourcePanel ? 'Hide source panel' : 'Show source panel'}
        </button>
        {showSourcePanel && engine ? <SourcePanel engine={engine} /> : null}
        <output id="react-extension-status" aria-live="polite" />
        <h2>Callback state</h2>
        <label>
          Control or Command click
          <select
            value={clickOperation || 'replace'}
            onChange={(event) => {
              const operation = event.target.value
              setClickOperation(
                operation === 'add' || operation === 'toggle'
                  ? operation
                  : false
              )
            }}
          >
            <option value="replace">Replace selection</option>
            <option value="add">Add to selection</option>
            <option value="toggle">Toggle selection</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setSelection({
              selectedNodeIds: ['plan', 'build'],
              selectedEdgeIds: []
            })
            const engine = graphRef.current?.getEngine()
            if (engine)
              engine.setViewport({
                ...engine.getViewport(),
                zoom: 1.6,
                center: { x: 0, y: 0 }
              })
            setStatus(
              'Plan and Build selected. Drag either together; Escape keeps accepted positions.'
            )
          }}
        >
          Select Plan + Build for group drag
        </button>
        <p id="status">{status}</p>
        <p>
          Drag lifecycle{' '}
          <output aria-label="Drag lifecycle">{dragStatus}</output>
        </p>
        <button
          type="button"
          onClick={() => setGraphInput((input) => ({ ...input }))}
        >
          Replace graph data
        </button>
        <button
          type="button"
          onClick={() => setShowGraph((visible) => !visible)}
        >
          {showGraph ? 'Unmount graph' : 'Mount graph'}
        </button>
        <code>
          selectedNodeIds: [{selection.selectedNodeIds.map(String).join(', ')}]
        </code>
        <button
          type="button"
          onClick={() => {
            graphRef.current?.fitToView({ padding: 56 })
            setStatus('Fit to view')
          }}
        >
          Fit
        </button>
      </aside>
    </section>
  )
}

createRoot(document.querySelector('#root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
