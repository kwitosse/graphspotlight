import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { createWaterpipeEdgeVisual } from '@graphspotlight/renderer'
import { useLook } from './look'

const cities = {
  London: [-300, -110],
  Amsterdam: [-120, -160],
  Paris: [-230, 60],
  Frankfurt: [30, 0],
  Berlin: [170, -150],
  Warsaw: [350, -80],
  Vienna: [250, 80],
  Zurich: [-40, 150],
  Milan: [140, 190],
  Madrid: [-400, 170]
}
// From, to, capacity in Gbit/s, load at night and extra load in the evening.
const links = [
  ['London', 'Amsterdam', 400, 34, 38],
  ['London', 'Paris', 400, 30, 42],
  ['Amsterdam', 'Frankfurt', 800, 40, 45],
  ['Paris', 'Frankfurt', 400, 38, 56],
  ['Frankfurt', 'Berlin', 400, 22, 40],
  ['Frankfurt', 'Zurich', 200, 26, 30],
  ['Berlin', 'Warsaw', 200, 18, 50],
  ['Frankfurt', 'Vienna', 200, 20, 32],
  ['Vienna', 'Warsaw', 100, 12, 20],
  ['Zurich', 'Milan', 200, 24, 34],
  ['Madrid', 'Paris', 200, 20, 52],
  ['Milan', 'Vienna', 100, 10, 28]
] as const
type Link = { capacity: number; load: number }

// A phone squeezes the map to fit.
const narrow = matchMedia('(max-width: 42rem)').matches
const nodes = Object.entries(cities).map(([id, [x, y]]) => ({
  id,
  label: id,
  position: narrow ? { x: x! * 0.5, y: y! * 1.4 } : { x: x!, y: y! }
}))
function trafficAt(hour: number) {
  // Quiet before dawn, busy in the evening.
  const evening = (1 - Math.cos(((hour - 4) / 16) * Math.PI)) / 2
  return links.map(([source, target, capacity, night, extra]) => {
    const load = Math.round(night + extra * evening)
    return {
      id: `${source} to ${target}`,
      source,
      target,
      directed: false,
      label: load + '%',
      data: { capacity, load }
    }
  })
}

const isFull = (load: number) => load >= 80
const fit = { padding: 36, extent: 'rendered' } as const

export function LinkUtilization() {
  const look = useLook()
  const [hour, setHour] = useState(20)
  const graph = useMemo(() => ({ nodes, edges: trafficAt(hour) }), [hour])
  // The fill shows how much is used, the width how much would fit.
  const visuals = useMemo(() => {
    const dark = look.mode === 'dark'
    return {
      edge: createWaterpipeEdgeVisual<unknown, Link>({
        utilization: 'load',
        getWidth: ({ data }) => 8 + Math.sqrt(data!.capacity) * 0.7,
        trackColor: dark ? '#33435c' : '#dbe3f0',
        fillColor: (_, load) =>
          isFull(load)
            ? dark
              ? '#ffa94d'
              : '#e8590c'
            : dark
              ? '#4dabf7'
              : '#1c7ed6'
      })
    }
  }, [look])
  const busiest = graph.edges.reduce((a, b) =>
    b.data.load > a.data.load ? b : a
  )

  return (
    <section className="example-stage" aria-label="Link utilization">
      <div className="toolbar">
        <label>
          Time of day
          <input
            type="range"
            min={4}
            max={20}
            value={hour}
            onChange={(event) => setHour(event.target.valueAsNumber)}
          />
          <output>{hour}:00</output>
        </label>
        <ul className="legend end">
          <li>Wider pipe: more capacity</li>
          <li>Orange: 80% full or more</li>
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Interactive Waterpipe graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        visuals={visuals}
        fitToViewOnLayout={fit}
      />
      <p className="status" role="status">
        Busiest link: {busiest.id}, {busiest.data.load}% of{' '}
        {busiest.data.capacity} Gbit/s in use.
      </p>
    </section>
  )
}
