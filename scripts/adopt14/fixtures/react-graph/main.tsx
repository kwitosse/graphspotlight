import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { graph, markReadyOnLayout } from '../shared/graph'

const layout = createCircularLayout()
createRoot(document.querySelector('#root')!).render(
  <Graph
    graph={graph}
    layout={layout}
    fitToViewOnLayout={{ padding: 32 }}
    className="graph"
    onReady={markReadyOnLayout}
  />
)
