import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { GraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph, useGraphSelector } from '@graphspotlight/react'
import { graph, markReadyOnLayout } from '../shared/graph'

const layout = createCircularLayout()
const countNodes = (snapshot: { nodes: readonly unknown[] } | null) =>
  snapshot?.nodes.length ?? 0

function NodeCount({ engine }: { engine: GraphEngine | null }) {
  return <output>{useGraphSelector(engine, countNodes)} nodes</output>
}

function App() {
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  return (
    <>
      <Graph
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32 }}
        className="graph"
        onReady={(api) => {
          markReadyOnLayout(api)
          setEngine(api.getEngine() as GraphEngine | null)
        }}
      />
      <NodeCount engine={engine} />
    </>
  )
}
createRoot(document.querySelector('#root')!).render(<App />)
