import { useMemo, useState } from 'react'
import { showOtherEnd } from '@graphspotlight/engine'
import { Graph, GraphControls, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

const cities = {
  Lisbon: [-3200, 1500],
  Madrid: [-2100, 1100],
  Barcelona: [-1000, 1000],
  Paris: [-900, -300],
  London: [-1500, -1000],
  Brussels: [-400, -800],
  Cologne: [300, -700],
  Hamburg: [900, -1500],
  Zurich: [500, 300],
  Milan: [900, 1000],
  Vienna: [1900, 100],
  Warsaw: [2900, -1000]
} as const
type City = keyof typeof cities

const lines =
  'Lisbon>Madrid, Madrid>Barcelona, Barcelona>Paris, Paris>London, London>Brussels, Paris>Brussels, Brussels>Cologne, Cologne>Hamburg, Cologne>Zurich, Paris>Zurich, Zurich>Milan, Zurich>Vienna, Milan>Vienna, Vienna>Warsaw, Hamburg>Warsaw'
const graph = {
  nodes: Object.entries(cities).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x / 2, y: y / 2 }
  })),
  edges: lines.split(', ').map((id) => {
    const [source, target] = id.split('>')
    return { id, source: source!, target: target!, directed: false }
  })
}
const start: City = 'Paris'
const [x, y] = cities[start]

export function FollowLines() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [city, setCity] = useState<string>(start)
  const styleRules = useMemo(
    () => ({ nodes: [{ id: 'city', appearance: { node: look.tones.blue } }] }),
    [look]
  )
  return (
    <>
      <p className="status" role="status">
        You are in {city}.
      </p>
      <Graph
        className="surface"
        ariaLabel="Train lines between cities"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        layout={null}
        defaultViewport={{ center: { x: x / 2, y: y / 2 }, zoom: 1.2 }}
        defaultSelection={{ selectedNodeIds: [start] }}
        onReady={setView}
        onEdgeClick={({ edgeId, worldPoint }) => {
          const engine = view?.getEngine()
          const node =
            engine && showOtherEnd(engine, edgeId, { from: worldPoint })
          if (node) setCity(String(node.id))
        }}
      >
        <GraphControls
          showFullScreen
          labels={{ fullScreen: 'Fill the whole screen' }}
        />
      </Graph>
    </>
  )
}
