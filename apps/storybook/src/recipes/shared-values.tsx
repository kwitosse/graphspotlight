import {
  connectSharedValues,
  getSharedValue,
  mergeNeighbors
} from '@graphspotlight/core'
import {
  bridgeHiddenNodes,
  Graph,
  GraphControls,
  type GraphStyleRules
} from '@graphspotlight/react'
import { useMemo, useState } from 'react'

interface Member {
  readonly street?: string
  readonly phones?: readonly string[]
}

// Invented members of an invented sports club: name, street and phone numbers.
const members: readonly (readonly [string, string, ...string[]])[] = [
  ['Ada', 'Mill Lane 4', '555-01'],
  ['Ben', 'Mill Lane 4', '555-01', '555-02'],
  ['Cleo', 'Mill Lane 4'],
  ['Dan', 'Harbor Road 9', '555-02'],
  ['Eve', 'Harbor Road 9', '555-03'],
  ['Finn', 'Park Street 1', '555-03'],
  ['Gus', 'Station Square 7', '555-04'],
  ['Hana', 'Garden Walk 2', '555-04'],
  ['Ivo', 'Garden Walk 2', '555-05'],
  ['Jule', 'Lake View 3', '555-06']
]
const club = {
  nodes: members.map(([name, street, ...phones]) => ({
    id: name,
    label: name,
    data: { street, phones } as Member
  })),
  edges: [
    { id: 'trains', source: 'Ada', target: 'Jule', label: 'trains' },
    { id: 'drives', source: 'Finn', target: 'Gus', label: 'drives' }
  ]
}

const styleRules: GraphStyleRules<Member> = {
  nodes: [
    {
      id: 'values',
      when: (node) => getSharedValue(node) !== undefined,
      appearance: (node) => ({
        node: {
          fill: getSharedValue(node)!.id === 'street' ? '#d97706' : '#059669',
          shape: 'square',
          radius: 7
        }
      })
    }
  ]
}
const noValues = [
  {
    id: 'no-values',
    kind: 'node-filter' as const,
    predicate: (node: Parameters<typeof getSharedValue>[0]) =>
      getSharedValue(node) === undefined
  }
]

export function SharedStreetsAndPhones() {
  const [streets, setStreets] = useState(true)
  const [phones, setPhones] = useState(false)
  const [direct, setDirect] = useState(false)
  // The members stay as they are. Without a tick, the graph shows them alone.
  const graph = useMemo(() => {
    const withStreets = streets
      ? connectSharedValues<Member>(club, {
          id: 'street',
          nodeValue: ({ data }) => data?.street
        })
      : club
    return phones
      ? connectSharedValues<Member>(withStreets, {
          id: 'phone',
          nodeValue: ({ data }) => data?.phones
        })
      : withStreets
  }, [streets, phones])
  return (
    <>
      <Graph
        graph={graph}
        layoutOptions={{ animate: true }}
        styleRules={styleRules}
        viewFilters={direct ? noValues : undefined}
        viewProjection={direct ? bridgeHiddenNodes() : undefined}
        ariaLabel="Club members"
        style={{ width: '100%', height: 480 }}
      >
        <GraphControls />
      </Graph>
      {(
        [
          ['Shared streets', streets, setStreets],
          ['Shared phone numbers', phones, setPhones],
          ['Connect members directly', direct, setDirect]
        ] as const
      ).map(([label, checked, set]) => (
        <label key={label} style={{ marginRight: 16 }}>
          <input
            type="checkbox"
            checked={checked}
            onChange={() => set(!checked)}
          />{' '}
          {label}
        </label>
      ))}
    </>
  )
}

// Here the streets come as nodes, such as from a graph database.
const register = {
  nodes: [
    ...['Mill Lane 4', 'Harbor Road 9'].map((id) => ({
      id,
      label: id,
      data: { kind: 'street' }
    })),
    ...['Ada', 'Ben', 'Cleo', 'Dan', 'Eve'].map((id) => ({
      id,
      label: id,
      data: { kind: 'member' }
    }))
  ],
  edges: [
    ...members.slice(0, 5).map(([name, street]) => ({
      id: `${name} lives`,
      source: name,
      target: street,
      label: 'lives at'
    })),
    { id: 'Ben-Dan', source: 'Ben', target: 'Dan', label: 'knows' },
    { id: 'Cleo-Eve', source: 'Cleo', target: 'Eve', label: 'knows' }
  ]
}

export function StreetsInsideMembers() {
  const [inside, setInside] = useState(true)
  const graph = useMemo(
    () =>
      inside
        ? mergeNeighbors(register, {
            nodes: ({ data }) => data?.kind === 'street',
            merge: (member, streets) => ({
              label: [
                member.label,
                ...streets.map(({ node }) => node.label)
              ].join('\n')
            })
          })
        : register,
    [inside]
  )
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Club register"
        style={{ width: '100%', height: 360 }}
      />
      <label>
        <input
          type="checkbox"
          checked={inside}
          onChange={() => setInside(!inside)}
        />{' '}
        Streets inside the members
      </label>
    </>
  )
}
