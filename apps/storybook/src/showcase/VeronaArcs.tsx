import { useMemo } from 'react'
import { createArcLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

const sides: { name: string; tone: Tone; people: string }[] = [
  { name: 'Montague', tone: 'blue', people: 'Benvolio, Mercutio, Romeo' },
  { name: 'Neither side', tone: 'gray', people: 'Friar, Prince, Paris' },
  {
    name: 'Capulet',
    tone: 'red',
    people: 'Juliet, Nurse, Capulet, Lady Capulet, Tybalt'
  }
]
/** Who talks to whom in "Romeo and Juliet". */
const talks = {
  Romeo: 'Benvolio, Mercutio, Friar, Juliet, Nurse, Tybalt, Paris',
  Benvolio: 'Mercutio, Tybalt, Prince',
  Mercutio: 'Tybalt, Nurse',
  Juliet: 'Nurse, Friar, Capulet, Lady Capulet, Paris',
  Paris: 'Friar, Capulet',
  Capulet: 'Nurse, Lady Capulet, Tybalt',
  'Lady Capulet': 'Nurse, Prince',
  Friar: 'Nurse, Prince'
}
type Person = { side: string; seat: number }
const graph = {
  nodes: sides.flatMap(({ name, people }, side) =>
    people
      .split(', ')
      .map((id, index) =>
        card<Person>(id, { side: name, seat: side * 10 + index })
      )
  ),
  edges: Object.entries(talks).flatMap(([source, others]) =>
    others.split(', ').map((target) => ({
      id: source + ' ' + target,
      source,
      target,
      directed: false
    }))
  )
}
const tall = window.innerWidth < 700
const layout = createArcLayout<Person>({
  direction: tall ? 'TB' : 'LR',
  // Without an order, the layout finds one with short arcs.
  order: 'seat',
  nodeGap: 14
})
const rendererFactory = cardRenderer<Person>()

export function VeronaArcs() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: sides.map(({ name, tone }) => ({
        id: name,
        when: ({ data }: { data?: Person }) => data?.side === name,
        appearance: cardStyle(look.tones[tone])
      })),
      edges: [
        {
          id: 'soft',
          appearance: { edge: { strokeWidth: 2, opacity: 0.55 } }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {sides.map(({ name, tone }) => (
            <li key={name}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Who talks to whom in Romeo and Juliet"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        The widest arcs connect the two families.
      </p>
    </>
  )
}
