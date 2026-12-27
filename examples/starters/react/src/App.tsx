import { useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'

// The layout runs again only when its options change.
const layout = createHierarchicalLayout({ nodeSpacing: 100 })

export default function App() {
  const [details, setDetails] = useState(describe([]))
  return (
    <>
      {/* The graph needs a height. Without one it stays blank. */}
      <Graph
        style={{ height: '70vh' }}
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) =>
          setDetails(describe(selectedNodeIds))
        }
      />
      <p aria-live="polite">{details}</p>
    </>
  )
}
