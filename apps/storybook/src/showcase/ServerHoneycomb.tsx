import { useMemo, useState } from 'react'
import { createHoneycombLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

type Server = { load: number; calm: number }
const graph = {
  nodes: Array.from({ length: 127 }, (_, index) => {
    // Made-up numbers: most servers are calm, a few are busy.
    const load = Math.round(8 + 90 * ((index * 0.618) % 1) ** 3)
    const data: Server = { load, calm: 100 - load }
    return { id: 'server-' + (index + 1), data }
  }),
  edges: []
}
// The busiest server comes first and lies in the middle.
const layout = createHoneycombLayout<Server>({ order: 'calm', nodeGap: 6 })
const busiest = graph.nodes.reduce((most, node) =>
  node.data.load > most.data.load ? node : most
)
const toneOf = (load: number) =>
  load > 75 ? 'red' : load > 40 ? 'amber' : 'teal'
const names = { red: 'Above 75%', amber: 'Above 40%', teal: 'Calm' }

export function ServerHoneycomb() {
  const look = useLook()
  const [name, setName] = useState(busiest.id)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'load',
          appearance: ({ data }: { data?: Server }) => ({
            node: {
              ...look.tones[toneOf(data!.load)],
              shape: 'hexagon' as const,
              radius: 22
            }
          })
        }
      ]
    }),
    [look]
  )
  const { load } = graph.nodes.find(({ id }) => id === name)!.data
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {(['red', 'amber', 'teal'] as const).map((tone) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {names[tone]}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="127 servers by load"
        graph={graph}
        layout={layout}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 20 }}
        onHoverChange={(target) => {
          if (target?.type === 'node') setName(String(target.nodeId))
        }}
        onNodeClick={({ nodeId }) => setName(String(nodeId))}
      />
      <p className="status" role="status">
        <strong>{name}</strong> is at {load}% load.
      </p>
    </>
  )
}
