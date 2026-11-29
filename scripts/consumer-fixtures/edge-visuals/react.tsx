import { createRoot } from 'react-dom/client'
import * as React from 'react'
import { Graph, createReactEdgeOverlayLayer } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type EdgeOverlayContext
} from '@graphspotlight/renderer'
import {
  expose,
  graph,
  inspect,
  presetOnly,
  selectedEdge,
  select,
  theme,
  visuals,
  type LinkData,
  type Renderer
} from './shared'

let renderer: Renderer | undefined
function EdgeStroke({ edge, path }: EdgeOverlayContext<unknown, LinkData>) {
  return (
    <path
      data-probe={edge.id}
      d={path}
      fill="none"
      stroke="#db2777"
      strokeWidth={4}
      strokeDasharray="10 5"
    />
  )
}
function EdgeAction({ edge, path }: EdgeOverlayContext<unknown, LinkData>) {
  const [clicks, setClicks] = React.useState(0)
  return (
    <button
      type="button"
      data-path={path}
      data-local-clicks={clicks}
      onClick={(event) => {
        setClicks(clicks + 1)
        inspect(edge.id, event.currentTarget)
      }}
    >
      Open {edge.id} details
    </button>
  )
}
function rendererFactory() {
  const canvas = new CanvasGraphRenderer({ visuals })
  renderer = canvas
  canvas.addLayer(
    createReactEdgeOverlayLayer({
      createRoot,
      id: 'svg-stroke',
      overlay: { kind: 'svg', component: EdgeStroke },
      override: (edge) => (edge.id === 'alternate' ? undefined : null)
    })
  )
  canvas.addLayer(
    createReactEdgeOverlayLayer({
      createRoot,
      id: 'edge-action',
      overlay: { kind: 'html', anchor: 0.65, component: EdgeAction },
      override: (edge) => (edge.id === selectedEdge() ? undefined : null),
      focusFallback: () => document.querySelector('#fallback')
    })
  )
  return canvas
}
const root = createRoot(document.querySelector('#graph')!)
root.render(
  <Graph
    graph={graph}
    theme={theme}
    role="group"
    ariaLabel="Network relationships"
    style={{ width: '100%', height: '100%' }}
    {...(presetOnly ? { visuals } : { rendererFactory })}
    onReady={(api) => expose(api.getEngine()!, renderer, () => root.unmount())}
    onEdgeClick={(event) => select(event.edgeId, renderer)}
  />
)
