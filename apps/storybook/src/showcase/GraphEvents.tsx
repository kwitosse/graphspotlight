import { useMemo, useState } from 'react'
import { Graph, type GraphId } from '@graphspotlight/react'
import { useLook } from './look'

// Film, year and place on the canvas.
const films: Record<string, [year: number, x: number, y: number]> = {
  'John Wick': [2014, -330, -40],
  'The Matrix': [1999, -110, -40],
  'Spider-Man': [2002, -220, 150],
  Contagion: [2011, 110, -60],
  'The Great Gatsby': [2013, 0, 150],
  Titanic: [1997, 165, 110],
  Inception: [2010, 330, -40]
}
const actors: Record<string, [films: string, x: number, y: number]> = {
  'Keanu Reeves': ['John Wick, The Matrix', -220, -130],
  'Willem Dafoe': ['John Wick, Spider-Man', -330, 100],
  'Laurence Fishburne': ['The Matrix, Contagion', 0, -130],
  'Tobey Maguire': ['Spider-Man, The Great Gatsby', -110, 230],
  'Kate Winslet': ['Contagion, Titanic', 205, 15],
  'Leonardo DiCaprio': ['The Great Gatsby, Titanic, Inception', 245, 220],
  'Tom Hardy': ['Inception', 330, -160]
}
// A phone shows the graph upright.
const narrow = matchMedia('(max-width: 42rem)').matches
const graph = {
  nodes: Object.entries({ ...films, ...actors }).map(([id, [, x, y]]) => ({
    id,
    label: id,
    position: narrow ? { x: y, y: x } : { x, y }
  })),
  edges: Object.entries(actors).flatMap(([actor, [roles]]) =>
    roles.split(', ').map((film) => ({
      id: actor + ' in ' + film,
      source: actor,
      target: film,
      directed: false
    }))
  )
}
const fit = { padding: 28, extent: 'rendered' } as const

function describe(id: GraphId | null) {
  if (id === null) return 'Point at a film or an actor.'
  if (id in films) return `${id} came out in ${films[id]![0]}.`
  return `${id} plays in ${actors[id]![0]}.`
}

export function Watchlist() {
  const look = useLook()
  const [hovered, setHovered] = useState<GraphId | null>(null)
  const [saved, setSaved] = useState<GraphId[]>(['Inception'])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'person',
          appearance: { node: { ...look.tones.gray, radius: 13 } }
        },
        {
          id: 'film',
          when: ({ id }: { id: GraphId }) => id in films,
          appearance: { node: { ...look.tones.blue, radius: 24 } }
        },
        {
          id: 'saved',
          when: ({ id }: { id: GraphId }) => saved.includes(id),
          appearance: { node: { ...look.tones.amber, strokeWidth: 3 } }
        }
      ]
    }),
    [look, saved]
  )

  return (
    <>
      <div className="split">
        <Graph
          className="surface"
          ariaLabel="Films and their actors"
          graph={graph}
          fitToViewOnLayout={fit}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          styleRules={styleRules}
          interactive={{ selection: false }}
          onHoverChange={(target) =>
            setHovered(target?.type === 'node' ? target.nodeId : null)
          }
          onNodeClick={({ nodeId }) => {
            if (nodeId in films)
              setSaved((list) =>
                list.includes(nodeId)
                  ? list.filter((id) => id !== nodeId)
                  : [...list, nodeId]
              )
          }}
        />
        <aside>
          <h2>Your watchlist</h2>
          {saved.length ? (
            <table aria-label="Your watchlist">
              <tbody>
                {saved.map((id) => (
                  <tr key={id}>
                    <td>{id}</td>
                    <td>{films[id]![0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Click a film to add it.</p>
          )}
        </aside>
      </div>
      <p className="status" role="status">
        {describe(hovered)}
      </p>
    </>
  )
}
