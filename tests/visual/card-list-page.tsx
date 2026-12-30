// Runs in the browser: React cards, one of them with a list that scrolls.
import React from 'react'
import { createRoot } from 'react-dom/client'

import { Graph, type GraphRef } from '@graphspotlight/react'

declare global {
  interface Window {
    cardList: {
      zoom(): number
      /** Opened by the app, instead of the menu of the browser. */
      menus(): number
      hovered(): unknown
    }
  }
}

const ref = React.createRef<GraphRef>()
let menus = 0
const graph = {
  nodes: [
    { id: 'list', label: 'List', position: { x: 0, y: 0 } },
    { id: 'plain', label: 'Plain', position: { x: 260, y: 0 } }
  ],
  edges: [{ id: 'e', source: 'list', target: 'plain' }]
}
const lines = Array.from({ length: 20 }, (_, i) => <div key={i}>Line {i}</div>)

document.body.style.margin = '0'
createRoot(document.body.appendChild(document.createElement('main'))).render(
  <Graph
    ref={ref}
    graph={graph}
    defaultViewport={{ center: { x: 130, y: 0 }, zoom: 1 }}
    onContextMenu={({ nativeEvent }) => {
      nativeEvent.preventDefault()
      menus++
    }}
    renderNode={({ id }) => (
      <div style={{ width: 140, height: 120, background: '#ddd' }}>
        {id === 'list' ? (
          <div id="list" style={{ height: 120, overflow: 'auto' }}>
            {lines}
          </div>
        ) : (
          'Nothing to scroll'
        )}
      </div>
    )}
    style={{ width: 640, height: 480 }}
  />
)
window.cardList = {
  zoom: () => ref.current!.getEngine()!.getViewport().zoom,
  menus: () => menus,
  hovered: () => ref.current!.getEngine()!.getInteractionState().hoveredNodeId
}
