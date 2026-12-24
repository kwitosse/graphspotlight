import { useState } from 'react'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel,
  useGraphView,
  type GraphControlLabels,
  type GraphPanelPosition,
  type GraphPanelProps,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'berlin', label: 'Berlin' },
    { id: 'hamburg', label: 'Hamburg' },
    { id: 'leipzig', label: 'Leipzig' },
    { id: 'munich', label: 'Munich' }
  ],
  edges: [
    { id: 'berlin-hamburg', source: 'berlin', target: 'hamburg' },
    { id: 'berlin-leipzig', source: 'berlin', target: 'leipzig' },
    { id: 'leipzig-munich', source: 'leipzig', target: 'munich' }
  ]
}

const german: GraphControlLabels = {
  group: 'Ansicht',
  zoomIn: 'Vergrößern',
  zoomOut: 'Verkleinern',
  fitToView: 'Alles zeigen'
}
const corner: GraphPanelPosition = 'top-right'

// Any component inside `Graph` can reach the view.
function CenterButton({ nodeId }: { nodeId: string }) {
  const view = useGraphView()
  return (
    <button type="button" onClick={() => view?.centerOnNode(nodeId)}>
      Berlin
    </button>
  )
}

// Wrap the parts once to give every graph of the app the same look.
function GermanGraph({ children, ...props }: GraphProps) {
  return (
    <Graph {...props}>
      <GraphControls
        position={corner}
        orientation="horizontal"
        labels={german}
        fitOptions={{ padding: 60, extent: 'rendered' }}
      />
      {children}
    </Graph>
  )
}
function Legend({ children, style }: GraphPanelProps) {
  return (
    <GraphPanel className="legend" style={{ left: 24, ...style }}>
      {children}
    </GraphPanel>
  )
}

export function CityMap() {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <>
      <GermanGraph
        graph={graph}
        onReady={setView}
        ariaLabel="Städte"
        style={{ width: '100%', height: 360 }}
      >
        <Legend>
          <CenterButton nodeId="berlin" />
        </Legend>
      </GermanGraph>
      {/* The same parts also work next to the graph when they get its view. */}
      <div style={{ position: 'relative', height: 140 }}>
        <GraphControls
          view={view}
          position="top-left"
          showZoom
          showFitToView={false}
          labels={{ ...german, group: 'Zoom' }}
        />
        <GraphMinimap
          view={view}
          position="top-right"
          width={220}
          height={110}
          label="Übersicht"
          appearance={{ nodeMode: 'dots' }}
        />
      </div>
    </>
  )
}
