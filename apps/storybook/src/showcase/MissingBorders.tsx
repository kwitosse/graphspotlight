import { useMemo, useRef, useState } from 'react'
import { suggestEdges } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import {
  createSuggestedEdgeLayer,
  type SuggestedEdgeEnds
} from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

// Roughly where the countries lie.
const places: Record<string, [number, number]> = {
  Portugal: [-330, 230],
  Spain: [-240, 215],
  France: [-120, 70],
  Belgium: [-85, -55],
  Netherlands: [-60, -130],
  Luxembourg: [-25, 0],
  Germany: [70, -60],
  Denmark: [40, -190],
  Switzerland: [15, 95],
  Italy: [80, 215],
  Austria: [170, 85],
  Czechia: [185, -20],
  Poland: [285, -110],
  Slovakia: [310, 30],
  Hungary: [310, 130],
  Slovenia: [185, 175],
  Croatia: [265, 230]
}
// France and Germany, Austria and Slovakia, and Hungary and Slovenia also share
// a border. The list does not know it.
const borders: Record<string, string> = {
  Spain: 'Portugal France',
  France: 'Belgium Luxembourg Switzerland Italy',
  Belgium: 'Netherlands Luxembourg Germany',
  Germany: 'Netherlands Luxembourg Denmark Poland Czechia Austria Switzerland',
  Italy: 'Switzerland Austria Slovenia',
  Austria: 'Switzerland Czechia Hungary Slovenia',
  Czechia: 'Poland Slovakia',
  Slovakia: 'Poland Hungary',
  Croatia: 'Hungary Slovenia'
}
const wide = window.innerWidth > 700
const nodes = Object.entries(places).map(([id, [x, y]]) => ({
  ...card(id, undefined),
  // The names need room from west to east. A phone has more from north to south.
  position: wide ? { x: x * 1.35, y } : { x: x * 0.85, y: y * 1.6 }
}))
const border = (source: string, target: string) => ({
  id: source + '–' + target,
  source,
  target,
  directed: false
})
const known = Object.entries(borders).flatMap(([country, others]) =>
  others.split(' ').map((other) => border(country, other))
)
const list = new Intl.ListFormat('en')

export function MissingBorders() {
  const look = useLook()
  const view = useRef<GraphRef>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [added, setAdded] = useState<typeof known>([])
  const [rejected, setRejected] = useState<readonly string[]>([])
  const graph = useMemo(() => ({ nodes, edges: [...known, ...added] }), [added])
  const { suggestions } = useMemo(
    () =>
      suggestEdges(createGraphStore(graph).snapshot(), {
        maxSuggestions: 5,
        canConnect: (first, second) =>
          !rejected.includes(border(String(first.id), String(second.id)).id)
      }),
    [graph, rejected]
  )
  // The layer reads this for every picture, so it needs no new renderer.
  const shown = useRef<readonly SuggestedEdgeEnds[]>(suggestions)
  if (shown.current !== suggestions) {
    shown.current = suggestions
    queueMicrotask(() => view.current?.render())
  }
  const rendererFactory = useMemo(
    () =>
      cardRenderer(
        createSuggestedEdgeLayer({ suggestions: () => shown.current })
      ),
    []
  )
  const styleRules = useMemo(
    () => ({
      nodes: [{ id: 'cards', appearance: cardStyle(look.tones.blue) }]
    }),
    [look]
  )
  const answer = (change: () => void) => {
    change()
    // The button is gone after the click, so the keyboard needs a new place.
    heading.current?.focus()
  }

  return (
    <>
      <div className="split">
        <Graph
          ref={view}
          className="surface"
          ariaLabel="Countries and the borders in the list"
          graph={graph}
          graphUpdatePolicy="preserve"
          layout={null}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          interactive={{ selection: false }}
          styleRules={styleRules}
          rendererFactory={rendererFactory}
          fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
        />
        <aside>
          <h2 ref={heading} tabIndex={-1}>
            Is this border missing?
          </h2>
          <ol className="plain">
            {suggestions.map(({ nodeIds, sharedNodeIds }) => {
              const [first, second] = nodeIds.map(String) as [string, string]
              const edge = border(first, second)
              return (
                <li key={edge.id} style={{ marginBlockEnd: '0.75rem' }}>
                  <strong>
                    {first} and {second}
                  </strong>
                  <br />
                  Both touch {list.format(sharedNodeIds.map(String))}.
                  <br />
                  <button
                    type="button"
                    aria-label={'Add ' + first + ' and ' + second}
                    onClick={() => answer(() => setAdded([...added, edge]))}
                  >
                    Add
                  </button>{' '}
                  <button
                    type="button"
                    aria-label={'Reject ' + first + ' and ' + second}
                    onClick={() =>
                      answer(() => setRejected([...rejected, edge.id]))
                    }
                  >
                    Reject
                  </button>
                </li>
              )
            })}
          </ol>
        </aside>
      </div>
      <p className="status" role="status">
        {graph.edges.length} borders in the data, {suggestions.length}{' '}
        suggested, {rejected.length} rejected
      </p>
    </>
  )
}
