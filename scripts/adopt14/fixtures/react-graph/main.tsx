import { createRoot } from 'react-dom/client'
import { createCircularLayout } from '@graphora/layouts'
import { Graph } from '@graphora/react'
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
