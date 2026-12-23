import { useMemo, useState } from 'react'
import { parseCsvGraph } from '@graphspotlight/adapter-csv'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const stations = {
  Lille: [0, -190],
  Paris: [-30, -90],
  Rennes: [-230, -70],
  Strasbourg: [220, -110],
  Lyon: [90, 50],
  Bordeaux: [-190, 90],
  Toulouse: [-90, 180],
  Marseille: [130, 180],
  Nice: [270, 150]
} as const
type Station = keyof typeof stations

const nodes = {
  text: ['city', ...Object.keys(stations)].join('\n'),
  columns: { id: 'city', label: 'city' }
}
const columns = { source: 'from', target: 'to', directed: 'one way' }
const imported = [
  ['Paris', 'Lille'],
  ['Paris', 'Rennes'],
  ['Paris', 'Strasbourg'],
  ['Paris', 'Lyno'],
  ['Paris', 'Bordeaux'],
  ['Bordeaux', 'Toulouse'],
  ['Lyon', 'Marseile'],
  ['Marseille', 'Nice']
]
const suspicious = imported.map(([, to]) => !(to in stations))

function readTrains(rows: string[][]) {
  const lines = rows.map((row) => [...row, 'no'].join(','))
  return parseCsvGraph({
    nodes,
    edges: { text: ['from,to,one way', ...lines].join('\n'), columns }
  })
}

export function FixCsvRows() {
  const look = useLook()
  const [rows, setRows] = useState(imported)

  // Every problem names its line. Line 1 holds the column names.
  const result = readTrains(rows)
  const broken = result.ok ? [] : result.issues.map(({ line }) => line! - 2)
  const goodRows = JSON.stringify(rows.filter((_, i) => !broken.includes(i)))
  const graph = useMemo(() => {
    const clean = readTrains(JSON.parse(goodRows))
    if (!clean.ok) return { nodes: [] }
    return {
      ...clean.graph,
      nodes: clean.graph.nodes.map((node) => {
        const [x, y] = stations[node.id as Station]
        return { ...node, position: { x, y } }
      })
    }
  }, [goodRows])

  return (
    <>
      <div className="split">
        <Graph
          className="surface"
          ariaLabel="Train lines between French cities"
          graph={graph}
          graphUpdatePolicy="preserve"
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        />
        <aside>
          <table>
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([from, to], index) => (
                <tr key={index}>
                  <td>{from}</td>
                  <td>
                    {suspicious[index] ? (
                      <input
                        type="text"
                        size={12}
                        spellCheck={false}
                        aria-label={`Destination in row ${index + 1}`}
                        aria-invalid={broken.includes(index)}
                        style={
                          broken.includes(index)
                            ? { borderColor: look.tones.red.stroke }
                            : undefined
                        }
                        value={to}
                        onChange={({ target: { value } }) =>
                          setRows(
                            rows.map((row, i) =>
                              i === index ? [from, value] : row
                            )
                          )
                        }
                      />
                    ) : (
                      to
                    )}
                    {broken.includes(index) && (
                      <div style={{ color: look.tones.red.stroke }}>
                        No such city
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      </div>
      <p className="status" role="status">
        {broken.length === 0
          ? 'All 8 rows are on the map.'
          : `${broken.length} of 8 rows ${broken.length === 1 ? 'does' : 'do'} not match a city yet.`}
      </p>
    </>
  )
}
