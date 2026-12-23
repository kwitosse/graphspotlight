import { useMemo, useState } from 'react'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const visits = {
  Jupiter: ['Pioneer 10', 'Galileo', 'Juno', 'Ulysses', 'Voyager 1'],
  Saturn: ['Cassini-Huygens', 'Pioneer 11', 'Voyager 1'],
  Venus: ['Venus Express', 'Magellan', 'Akatsuki', 'Mariner 10'],
  Mercury: ['BepiColombo', 'MESSENGER', 'Mariner 10']
}
const pairs = Object.entries(visits).flatMap(([planet, probes]) =>
  probes.map((probe) => [probe, planet])
)
const graph = {
  nodes: [...new Set(pairs.flat())].map((id) => ({
    id: id!,
    label: id!,
    data: { planet: id! in visits }
  })),
  edges: pairs.map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!,
    directed: false
  }))
}

// Keep layouts outside the component, so that a render does not replace them.
const tight = createForceLayout()
const roomy = createForceLayout({ spacing: 'labels' })
// The same zoom for both, so that the distances can be compared.
const fit = { padding: 24, extent: 'rendered', maxZoom: 0.9 } as const

export function SpaceProbes() {
  const look = useLook()
  const [room, setRoom] = useState(true)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'probe',
          appearance: { node: { ...look.tones.gray, radius: 12 } }
        },
        {
          id: 'planet',
          when: (node: { data?: { planet: boolean } }) => !!node.data?.planet,
          appearance: { node: { ...look.tones.amber, radius: 24 } }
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
            checked={room}
            onChange={(event) => setRoom(event.target.checked)}
          />
          Leave room for labels
        </label>
        <ul className="legend end">
          {(['amber', 'gray'] as const).map((tone) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {tone === 'amber' ? 'Planet' : 'Space probe'}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Space probes and the planets they visited"
        graph={graph}
        layout={room ? roomy : tight}
        fitToViewOnLayout={fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {room
          ? 'Wide spacing: every name has its own space.'
          : 'Standard spacing: compact, but names get in each other’s way.'}
      </p>
    </>
  )
}
