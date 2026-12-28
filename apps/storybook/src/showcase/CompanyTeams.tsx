import { useMemo, useState } from 'react'
import {
  createOrgChartLayout,
  type TeamPlacement
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

interface Person {
  tone: Tone
  assistant?: boolean
}
const boss = 'Mrs. Lindt'
const teams: [string, Tone, string[]][] = [
  ['Bakery', 'amber', ['Ali', 'Bea', 'Cem', 'Dora', 'Emil', 'Finn', 'Gina']],
  ['Shops', 'teal', ['Hugo', 'Ida', 'Jan', 'Kim']],
  ['Delivery', 'blue', ['Lea', 'Max', 'Nils']]
]
const person = (name: string, tone: Tone, assistant?: boolean) =>
  card<Person>(name, { tone, assistant }, name)
const graph = {
  nodes: [
    person(boss, 'violet'),
    person('Assistant', 'gray', true),
    person('Lawyer', 'gray', true),
    ...teams.flatMap(([lead, tone, members]) => [
      person(lead, tone),
      ...members.map((name) => person(name, tone))
    ])
  ],
  edges: [
    ...['Assistant', 'Lawyer', ...teams.map(([lead]) => lead)].map((name) => ({
      id: name,
      source: boss,
      target: name
    })),
    ...teams.flatMap(([lead, , members]) =>
      members.map((name) => ({ id: name, source: lead, target: name }))
    )
  ]
}
const words = {
  auto: 'chosen by the layout',
  stacked: 'below each other',
  columns: 'in two columns',
  row: 'side by side'
}
const rendererFactory = cardRenderer<Person>()

export function CompanyTeams() {
  const look = useLook()
  const [placement, setPlacement] = useState<TeamPlacement | 'auto'>('auto')
  const [own, setOwn] = useState<Record<string, TeamPlacement | 'auto'>>({})
  /** The team that the buttons change. Without one, they change all. */
  const [team, setTeam] = useState<string>()
  const current = (team && own[team]) || placement
  const layout = useMemo(
    () =>
      createOrgChartLayout<Person>({
        assistant: 'assistant',
        placement,
        // In your app, this can be the name of a field, too.
        placementOf: ({ id }) => own[id]
      }),
    [placement, own]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'team',
          appearance: ({ data }: { data?: Person }) =>
            cardStyle(look.tones[data!.tone])
        }
      ],
      edges: [{ id: 'plain', appearance: { edge: { arrow: { end: false } } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label={team ?? 'All teams'}
          options={[
            { value: 'auto', label: 'Automatic' },
            { value: 'stacked', label: 'Below each other' },
            { value: 'columns', label: 'Two columns' },
            { value: 'row', label: 'Side by side' }
          ]}
          value={current}
          onChange={(value) => {
            if (team) return setOwn({ ...own, [team]: value })
            setPlacement(value)
            setOwn({})
          }}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Who works for whom in a bakery"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        selection={{ selectedNodeIds: team ? [team] : [] }}
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          setTeam(teams.find(([lead]) => lead === id)?.[0])
        }
        fitToViewOnLayout={{ padding: 16, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {team ?? 'All teams'}: {words[current]}.
      </p>
    </>
  )
}
