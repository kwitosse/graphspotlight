import * as React from 'react'
import { createRoot } from 'react-dom/client'

import { Graph, type GraphRef } from '@graphspotlight/react'

const ref = React.createRef<GraphRef>()
let moves = 0
const api = {
  camera: () => ref.current!.getViewport(),
  look: (x: number, y: number, zoom: number) =>
    ref.current!.setViewport({ center: { x, y }, zoom }),
  moves: () => moves
}
declare global {
  interface Window {
    cardFocus: typeof api
  }
}

createRoot(document.getElementById('root')!).render(
  <Graph
    ref={ref}
    graph={{
      nodes: [0, 1, 2].map((i) => ({
        id: `n${i}`,
        label: `Node ${i}`,
        position: { x: i * 600, y: i * 100 }
      })),
      edges: []
    }}
    layout={null}
    defaultViewport={{ center: { x: 0, y: 0 }, zoom: 1 }}
    onViewportChange={() => moves++}
    style={{ width: 640, height: 480 }}
    renderNode={({ label }) => (
      <div style={{ width: 200, height: 120, background: '#eee' }}>
        <button>First {label}</button>
        <button style={{ marginTop: 60 }}>Second {label}</button>
      </div>
    )}
  />
)
window.cardFocus = api
