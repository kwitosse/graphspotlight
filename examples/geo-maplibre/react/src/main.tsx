import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { Graph, GraphResultList, type GraphRef } from '@graphspotlight/react'
import {
  createSelectionState,
  type GraphResultListState
} from '@graphspotlight/interactions'
import { createVisitorApp } from '../../shared/app'
import type { ServiceData } from '../../shared/data'

const app = createVisitorApp(
  document.querySelector<HTMLElement>('#app')!,
  'React'
)
const host = document.createElement('div')
host.className = 'react-host'
app.overlay.append(host)
function Example() {
  const [graph, setGraph] = React.useState(app.graph)
  const [selection, setSelection] = React.useState(createSelectionState())
  const [rows, setRows] = React.useState<GraphResultListState>({
    status: 'pending',
    message: 'Preparing source catalog',
    rows: []
  })
  const factory = React.useCallback(app.rendererFactory, [])
  const onReady = React.useCallback((api: GraphRef<ServiceData>) => {
    const engine = api.getEngine(),
      surface = host.querySelector<HTMLElement>('.react-graph')
    if (!engine || !surface) throw Error('Missing React Graph owner')
    app.setPresenters(setRows, setSelection, setGraph)
    app.install(engine, surface)
  }, [])
  return (
    <>
      <Graph<ServiceData>
        graph={graph}
        theme={app.theme}
        rendererFactory={factory}
        interactive={false}
        // The result list below is the keyboard access for map and graph.
        itemList={false}
        selection={selection}
        onSelectionChange={app.select}
        onReady={onReady}
        className="react-graph"
        style={{ pointerEvents: 'none' }}
        ariaLabel="Service graph; use original source results for keyboard selection"
      />
      {createPortal(
        <GraphResultList
          state={rows}
          label="Original services and relationships"
          onActivate={app.activate}
        />,
        app.results
      )}
    </>
  )
}
const owner = createRoot(host)
owner.render(
  <React.StrictMode>
    <Example />
  </React.StrictMode>
)
window.addEventListener(
  'pagehide',
  () => {
    app.retire()
    owner.unmount()
    app.dispose()
  },
  { once: true }
)
