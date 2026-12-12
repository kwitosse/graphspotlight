import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'

import { createDemoShellRenderer } from '../../../shared/demo-shell.js'

import './style.css'

const graph = {
  nodes: [
    { id: 'ingest', label: 'Ingest', position: { x: -120, y: -40 } },
    { id: 'model', label: 'Model' },
    { id: 'render', label: 'Render' },
    { id: 'interact', label: 'Interact' }
  ],
  edges: [
    { source: 'ingest', target: 'model', directed: true },
    { source: 'model', target: 'render', directed: true },
    { source: 'render', target: 'interact', directed: true },
    { source: 'interact', target: 'model', directed: true }
  ]
}

function App(): React.ReactElement {
  const view = React.useRef<GraphRef>(null)
  React.useEffect(() => {
    const engine = view.current?.getEngine()
    return engine?.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize'))
        engine.fitToView({ padding: 32, extent: 'rendered' })
    })
  }, [])
  return (
    <Graph
      ref={view}
      graph={graph}
      layout={createCircularLayout({ radius: 135 })}
      fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      ariaLabel="Basic React graph example"
      className="graph-surface"
      rendererFactory={createDemoShellRenderer}
      theme={{
        backgroundColor: '#ffffff',
        node: { fill: '#1f6f8b', radius: 20 },
        edge: { stroke: '#708390', strokeWidth: 2 },
        label: { visible: true, fill: '#1f2933' }
      }}
    />
  )
}

createRoot(document.querySelector('#root') as HTMLElement).render(<App />)
