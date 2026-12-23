import { useMemo, useState } from 'react'
import { GraphError, validateRawGraph } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

const airports = {
  Lisbon: [-330, 110],
  Madrid: [-190, 70],
  Paris: [-90, -70],
  London: [-180, -160],
  Berlin: [110, -130],
  Rome: [90, 100],
  Vienna: [180, -20],
  Athens: [290, 150]
}
// A phone squeezes the map to fit.
const narrow = matchMedia('(max-width: 42rem)').matches
const nodes = Object.entries(airports).map(([id, [x, y]]) => ({
  id,
  label: id,
  position: narrow ? { x: x! * 0.5, y: y! * 1.4 } : { x: x!, y: y! }
}))
const flights = [
  ['Lisbon', 'Madrid'],
  ['Madrid', 'Paris'],
  ['London', 'Paris'],
  ['Paris', 'Berlin'],
  ['Berlin', 'Vienna'],
  ['Vienna', 'Rome'],
  ['Rome', 'Athens']
].map(([source, target], index) => ({
  id: 'Flight ' + (101 + index),
  source: source!,
  target: target!
}))
const files = {
  Correct: flights,
  'Unknown airport': flights.map((flight) =>
    flight.id === 'Flight 104' ? { ...flight, target: 'Berlni' } : flight
  ),
  'Same flight twice': flights.map((flight) =>
    flight.id === 'Flight 105' ? { ...flight, id: 'Flight 104' } : flight
  )
}
const fit = { padding: 36, extent: 'rendered' } as const

/** Returns every mistake with the record and the field to fix. */
function check(edges: typeof flights) {
  try {
    validateRawGraph({ nodes, edges })
    return []
  } catch (error) {
    if (error instanceof GraphError) return error.issues
    throw error
  }
}

export function FlightPlan() {
  const look = useLook()
  const [file, setFile] = useState<keyof typeof files>('Unknown airport')
  const edges = files[file]
  const issues = useMemo(() => check(edges), [edges])
  const wrong = new Set(issues.map(({ itemId }) => itemId))
  // Draw what is valid and leave out the records that need a fix.
  const graph = useMemo(() => {
    const faulty = new Set(issues.map(({ itemId }) => itemId))
    return { nodes, edges: edges.filter(({ id }) => !faulty.has(id)) }
  }, [edges, issues])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Flight list"
          options={Object.keys(files).map((name) => ({
            value: name as keyof typeof files,
            label: name
          }))}
          value={file}
          onChange={setFile}
        />
      </div>
      <div className="split">
        <Graph
          className="surface"
          ariaLabel="Flights between airports"
          graph={graph}
          graphUpdatePolicy="preserve"
          fitToViewOnLayout={fit}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
        />
        <aside>
          <table aria-label="Flights">
            <tbody>
              {edges.map(({ id, source, target }, index) => (
                <tr
                  key={index}
                  style={
                    wrong.has(id)
                      ? { background: look.tones.red.fill, fontWeight: 600 }
                      : undefined
                  }
                >
                  <td>&nbsp;{id.replace('Flight ', '')}</td>
                  <td>
                    {source} to {target}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      </div>
      <p className="status" role="status">
        {issues[0]
          ? `Fix ${issues[0].itemId}: ${issues[0].message}`
          : 'No mistakes. All flights are on the map.'}
      </p>
    </>
  )
}
