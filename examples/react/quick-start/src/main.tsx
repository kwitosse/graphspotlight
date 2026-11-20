/// <reference types="vite/client" />
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphora/layouts'
import { Graph } from '@graphora/react'
import { colors, graph, withPayments } from '../../../shared/quick-start'
import './style.css'

const layout = createCircularLayout({ preserveExistingPositions: true })

function App() {
  const [data, setData] = React.useState(graph)
  const [message, setMessage] = React.useState('Select a service.')
  const show = (id: string | number) => setMessage(`Selected: ${id}`)
  return (
    <>
      <Graph
        graph={data}
        layout={layout}
        theme={colors}
        fitToViewOnLayout={{ padding: 40 }}
        className="graph"
        ariaLabel="Service dependencies"
        onNodeClick={({ nodeId }) => show(nodeId)}
        onError={(error) => setMessage(String(error))}
      />
      <div className="controls">
        <button onClick={() => show('orders')}>Inspect Orders</button>
        <button
          disabled={data === withPayments}
          onClick={() => {
            setData(withPayments)
            setMessage('Payments added. Select a service.')
          }}
        >
          Add Payments
        </button>
        <output id="clicked">{message}</output>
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
