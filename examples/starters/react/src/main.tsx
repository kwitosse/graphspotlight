import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'
import './style.css'

// Keep the layout outside the component so that a render does not restart it.
const layout = createHierarchicalLayout()

function App() {
  const [details, setDetails] = useState(describe([]))
  return (
    <>
      <Graph
        className="graph"
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) =>
          setDetails(describe(selectedNodeIds))
        }
      />
      <p className="details" aria-live="polite">
        {details}
      </p>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
