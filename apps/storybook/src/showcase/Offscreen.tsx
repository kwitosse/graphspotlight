import { useMemo, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { worldToScreen, type ViewportState } from '@graphspotlight/renderer'
import { useLook } from './look'

/** Longitude and latitude, good enough for a flight map. */
const cities: Record<string, [number, number]> = {
  Frankfurt: [9, 50],
  Paris: [2, 47],
  Vienna: [17, 47],
  Copenhagen: [12, 56],
  Lisbon: [-9, 38],
  'New York': [-74, 41],
  Chicago: [-88, 45],
  'São Paulo': [-47, -24],
  Dakar: [-17, 14],
  Nairobi: [37, -1],
  'Cape Town': [18, -34],
  Dubai: [55, 25],
  Delhi: [77, 29],
  Singapore: [104, 1],
  Tokyo: [140, 36],
  Sydney: [151, -34]
}
const flights =
  'Frankfurt-Paris, Frankfurt-Vienna, Frankfurt-Copenhagen, Frankfurt-New York, Frankfurt-São Paulo, Frankfurt-Nairobi, Frankfurt-Tokyo, Paris-Lisbon, Paris-Dakar, New York-Chicago, New York-São Paulo, São Paulo-Dakar, São Paulo-Cape Town, Nairobi-Cape Town, Nairobi-Dubai, Dubai-Delhi, Delhi-Singapore, Delhi-Tokyo, Singapore-Tokyo, Singapore-Sydney, Tokyo-Sydney, Vienna-Dubai'
const graph = {
  nodes: Object.entries(cities).map(([id, [east, north]]) => ({
    id,
    label: id,
    position: { x: east * 14, y: north * -14 }
  })),
  edges: flights.split(', ').map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target, directed: false }
  })
}
const neighborsOf = (city: string) =>
  graph.edges.flatMap(({ source, target }) =>
    source === city ? [target] : target === city ? [source] : []
  )

/** Buttons on the edge of the view, in the direction of cities outside it. */
function placeSigns(city: string, viewport: ViewportState) {
  const { width, height } = viewport
  const point = (id: string) =>
    worldToScreen(
      viewport,
      graph.nodes.find((node) => node.id === id)!.position
    )
  const from = point(city)
  const signs = neighborsOf(city).flatMap((id) => {
    const to = point(id)
    if (to.x > 0 && to.x < width && to.y > 0 && to.y < height) return []
    const [dx, dy] = [to.x - from.x, to.y - from.y]
    // Follow the flight until it reaches a frame that has room for the sign.
    const part = Math.min(
      dx ? ((dx > 0 ? width - 70 : 70) - from.x) / dx : Infinity,
      dy ? ((dy > 0 ? height - 28 : 28) - from.y) / dy : Infinity
    )
    return part > 0
      ? [
          {
            id,
            x: from.x + dx * part,
            y: from.y + dy * part,
            angle: Math.atan2(dy, dx)
          }
        ]
      : []
  })
  // Move signs apart that would cover each other.
  signs.sort((a, b) => a.y - b.y)
  signs.forEach((sign, index) => {
    for (const other of signs.slice(0, index))
      if (Math.abs(sign.x - other.x) < 140 && sign.y - other.y < 42)
        sign.y = other.y + 42
  })
  return signs
}

export function Offscreen() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [viewport, setViewport] = useState<ViewportState | null>(null)
  const [city, setCity] = useState('Frankfurt')
  const selection = useMemo(() => ({ selectedNodeIds: [city] }), [city])
  const signs = viewport ? placeSigns(city, viewport) : []

  function flyTo(id: string) {
    setCity(id)
    view?.centerOnNode(id, { durationMs: 700 })
  }

  return (
    <div style={{ position: 'relative', overflow: 'hidden' }}>
      <Graph
        className="surface"
        ariaLabel="Direct flights between cities"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        selection={selection}
        onSelectionChange={({ selectedNodeIds }) => {
          if (selectedNodeIds.length) setCity(String(selectedNodeIds.at(-1)))
        }}
        defaultViewport={{ center: { x: 126, y: -665 }, zoom: 1.4 }}
        onReady={(api) => {
          setView(api)
          setViewport(api.getViewport())
          api
            .getEngine()
            ?.onLifecycle('render:after', () => setViewport(api.getViewport()))
        }}
      />
      {signs.map(({ id, x, y, angle }) => (
        <button
          key={id}
          type="button"
          onClick={() => flyTo(id)}
          style={{
            position: 'absolute',
            left: x,
            top: y,
            transform: 'translate(-50%, -50%)',
            whiteSpace: 'nowrap'
          }}
        >
          {id}{' '}
          <span
            aria-hidden="true"
            style={{ display: 'inline-block', rotate: angle + 'rad' }}
          >
            →
          </span>
        </button>
      ))}
    </div>
  )
}
