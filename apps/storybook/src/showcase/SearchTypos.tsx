import { useMemo, useState } from 'react'
import { createGraphStore } from '@graphspotlight/core'
import { searchGraph } from '@graphspotlight/interactions'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

/** Composers by year of birth and the later composers they influenced. */
const composers = {
  Bach: [-340, -60, 'Mozart Beethoven Chopin'],
  Haydn: [-330, 100, 'Mozart Beethoven'],
  Mozart: [-200, 20, 'Beethoven Tchaikovsky'],
  Beethoven: [-120, -90, 'Schubert Brahms Wagner'],
  Schubert: [-80, 130, 'Schumann'],
  Schumann: [30, 90, 'Brahms'],
  Chopin: [-20, -20, 'Liszt Debussy Rachmaninoff'],
  Liszt: [70, -140, 'Wagner'],
  Wagner: [160, -80, 'Mahler'],
  Brahms: [130, 30, 'Dvořák'],
  Tchaikovsky: [60, 170, 'Rachmaninoff'],
  Dvořák: [230, 90, ''],
  Mahler: [290, -130, 'Shostakovich'],
  Debussy: [250, -20, 'Ravel'],
  Rachmaninoff: [200, 175, ''],
  Ravel: [360, 40, ''],
  Shostakovich: [390, -90, '']
} as const
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.5, 1.5] : [1, 1]
const graph = {
  nodes: Object.entries(composers).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall }
  })),
  edges: Object.entries(composers).flatMap(([source, [, , names]]) =>
    names
      .split(' ')
      .filter(Boolean)
      .map((target) => ({ id: source + ' to ' + target, source, target }))
  )
}
const snapshot = createGraphStore(graph).snapshot()

export function SearchTypos() {
  const look = useLook()
  const [query, setQuery] = useState('chaikovsky')

  const found = useMemo(
    () =>
      query.trim()
        ? searchGraph(snapshot, query, {
            fuzzy: true,
            edgeFilter: () => false
          }).map(({ label }) => label)
        : [],
    [query]
  )
  const highlight = useMemo(() => ({ highlightedNodeIds: found }), [found])

  return (
    <>
      <div className="toolbar">
        <label style={{ whiteSpace: 'nowrap' }}>
          Composer
          <input
            type="search"
            value={query}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Composers and whom they influenced"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        highlight={highlight}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {found.length
          ? 'Found ' + found.join(', ') + '.'
          : query.trim()
            ? 'Nobody found. One wrong, missing or swapped letter per word is fine.'
            : 'Type a name.'}
      </p>
    </>
  )
}
