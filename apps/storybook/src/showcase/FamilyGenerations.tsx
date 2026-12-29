import { useMemo, useState } from 'react'
import {
  createFamilyTreeLayout,
  type FamilyTreeLayoutOptions
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

interface Person {
  born: number
}
type Direction = NonNullable<FamilyTreeLayoutOptions['direction']>

/** Name, year of birth and parents. */
const people: [string, number, string[]][] = [
  ['Otto', 1928, []],
  ['Clara', 1931, []],
  ['Ivan', 1926, []],
  ['Vera', 1930, []],
  ['Paul', 1953, ['Otto', 'Clara']],
  ['Rosa', 1956, ['Otto', 'Clara']],
  ['Emma', 1959, ['Otto', 'Clara']],
  ['Karl', 1951, []],
  ['Milan', 1955, ['Ivan', 'Vera']],
  ['Nina', 1960, ['Ivan', 'Vera']],
  ['Tom', 1977, ['Rosa', 'Karl']],
  ['Lena', 1979, ['Rosa', 'Karl']],
  ['Max', 1988, ['Rosa', 'Milan']],
  ['Sara', 1980, []],
  ['Ben', 2008, ['Lena', 'Sara']],
  ['Ada', 2011, ['Lena', 'Sara']]
]
const couples = [
  ['Otto', 'Clara'],
  ['Ivan', 'Vera'],
  ['Rosa', 'Karl'],
  ['Rosa', 'Milan'],
  ['Lena', 'Sara']
] as const
const graph = {
  nodes: people.map(([name, born]) => card<Person>(name, { born }, name)),
  edges: [
    ...people.flatMap(([name, , parents]) =>
      parents.map((parent) => ({
        id: `${parent} to ${name}`,
        source: parent,
        target: name
      }))
    ),
    // An edge without a direction connects partners.
    ...couples.map(([source, target]) => ({
      id: `${source} and ${target}`,
      source,
      target,
      directed: false
    }))
  ]
}
const rendererFactory = cardRenderer<Person>()

export function FamilyGenerations() {
  const look = useLook()
  const [direction, setDirection] = useState<Direction>('TB')
  const [selected, setSelected] = useState<string>()
  const layout = useMemo(
    () => createFamilyTreeLayout<Person>({ born: 'born', direction }),
    [direction]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [{ id: 'person', appearance: cardStyle(look.tones.teal) }],
      edges: [{ id: 'plain', appearance: { edge: { arrow: { end: false } } } }]
    }),
    [look]
  )
  const near = graph.edges.filter(
    ({ source, target }) => source === selected || target === selected
  )
  const of = (list: typeof near) =>
    list
      .map(({ source, target }) => (source === selected ? target : source))
      .join(' and ') || 'nobody here'
  const partners = near.filter((edge) => 'directed' in edge)
  const blood = near.filter((edge) => !('directed' in edge))
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Children stand"
          options={[
            { value: 'TB', label: 'Below' },
            { value: 'LR', label: 'On the right' },
            { value: 'BT', label: 'Above' }
          ]}
          value={direction}
          onChange={setDirection}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="A family with four generations"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          setSelected(id?.toString())
        }
        highlight={{
          highlightedNodeIds: selected
            ? [selected, ...near.flatMap((edge) => [edge.source, edge.target])]
            : [],
          highlightedEdgeIds: near.map(({ id }) => id)
        }}
        fitToViewOnLayout={{ padding: 16, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {selected
          ? `${selected}: child of ${of(blood.filter(({ target }) => target === selected))}, partner of ${of(partners)}, parent of ${of(blood.filter(({ source }) => source === selected))}.`
          : 'Click a person to see the closest relatives.'}
      </p>
    </>
  )
}
