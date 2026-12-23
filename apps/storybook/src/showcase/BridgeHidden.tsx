import { useEffect, useMemo, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

const people = ['Vera Lindholm', 'Marcus Oduya', 'City of Norden']
const holdings = [
  'Blue Heron Ltd',
  'Quartz Holding',
  'Sable Trust',
  'Pine Partners',
  'Orchid SA'
]
const positions: Record<string, [number, number]> = {
  'Vera Lindholm': [-330, -120],
  'Marcus Oduya': [-330, 10],
  'City of Norden': [-330, 140],
  'Blue Heron Ltd': [-150, -150],
  'Quartz Holding': [-150, -50],
  'Sable Trust': [-150, 60],
  'Pine Partners': [20, -90],
  'Orchid SA': [20, 40],
  'Harbour Hotel': [220, -140],
  'Daily Courier': [220, -45],
  'North Ferry': [220, 50],
  'Tram Works': [220, 145]
}
const owns =
  'Vera Lindholm>Blue Heron Ltd, Vera Lindholm>Quartz Holding, Marcus Oduya>Quartz Holding, Marcus Oduya>Sable Trust, Blue Heron Ltd>Harbour Hotel, Blue Heron Ltd>Pine Partners, Quartz Holding>Pine Partners, Pine Partners>Daily Courier, Sable Trust>Orchid SA, Orchid SA>North Ferry, City of Norden>Tram Works, City of Norden>North Ferry'
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.5, 1.3] : [1, 1]
const graph = {
  nodes: Object.entries(positions).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall }
  })),
  edges: owns.split(', ').map((id) => {
    const [source, target] = id.split('>')
    return { id, source, target }
  })
}
const isHolding = ({ id }: { id: string | number }) =>
  holdings.includes(String(id))

/** Draw one link for each chain that runs only through holding companies. */
const throughHoldings = {
  id: 'indirect-owner',
  viaNodeIds: holdings,
  terminalNodeIds: Object.keys(positions).filter(
    (id) => !holdings.includes(id)
  ),
  edgeIds: graph.edges.map(({ id }) => id)
}

export function BridgeHidden() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [hidden, setHidden] = useState(true)

  useEffect(() => {
    view?.getEngine()?.setViewConfiguration(
      hidden
        ? [
            {
              id: 'holdings',
              kind: 'node-filter',
              predicate: (node) => !isHolding(node)
            }
          ]
        : [],
      undefined,
      hidden ? throughHoldings : null
    )
  }, [view, hidden])

  const styleRules = useMemo(
    () => ({
      nodes: [
        { id: 'company', appearance: { node: look.tones.teal } },
        {
          id: 'owner',
          when: ({ id }: { id: string | number }) =>
            people.includes(String(id)),
          appearance: { node: look.tones.violet }
        },
        {
          id: 'holding',
          when: isHolding,
          appearance: { node: { ...look.tones.gray, radius: 15 } }
        }
      ],
      edges: [
        {
          id: 'through-holdings',
          when: ({
            attributes
          }: {
            attributes: Readonly<Record<string, unknown>>
          }) => attributes.graphoraProjection === throughHoldings.id,
          appearance: {
            edge: {
              stroke: look.tones.violet.stroke,
              strokeWidth: 2.5,
              strokeDash: [8, 5]
            },
            label: { visible: false }
          }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={hidden}
            onChange={(event) => setHidden(event.target.checked)}
          />
          Hide holding companies
        </label>
        <ul className="legend end">
          {(['violet', 'gray', 'teal'] as const).map((tone, index) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  color: look.tones[tone].stroke
                }}
              />
              {['Owner', 'Holding company', 'Business'][index]}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Who owns which business"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={setView}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {hidden
          ? 'A dashed line stands for ownership through one or more hidden companies.'
          : 'All companies between owners and businesses are visible.'}
      </p>
    </>
  )
}
