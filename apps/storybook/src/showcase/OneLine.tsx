import { useMemo, useState } from 'react'
import { createObstacleRouter } from '@graphspotlight/layouts'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { useLook } from './look'

const senders = [
  'Shop',
  'App',
  'Till',
  'Returns',
  'Gift cards',
  'Phone',
  'Partners',
  'Repairs'
]
const place = (id: string, x: number, y: number) => ({
  id,
  label: id,
  position: { x, y }
})
const graph = {
  nodes: [
    ...senders.map((id, index) => place(id, index * 130, 0)),
    place('Stock', 260, 150),
    place('Prices', 715, 150),
    place('Order queue', 455, 320)
  ],
  edges: [
    ...senders.map((source) => ({ source, target: 'Order queue' })),
    { source: 'Till', target: 'Stock' },
    { source: 'Phone', target: 'Prices' }
  ].map((edge) => ({
    ...edge,
    id: edge.source + ' to ' + edge.target,
    directed: true
  }))
}
const ways = {
  alone: { title: 'A line for each edge', options: { ends: 'separate' } },
  shared: { title: 'One shared line', options: { sharedLines: 'target' } },
  metro: {
    title: 'Lines at 45 degrees',
    options: { lines: 'octilinear', ends: 'separate' }
  },
  soft: { title: 'Soft curves', options: { lines: 'curved' } },
  river: {
    title: 'Soft curves that join',
    options: { lines: 'curved', sharedLines: 'target' }
  }
} as const
const layoutOptions = {
  measureNodes: { padding: 6 },
  output: { edgeRoutes: 'required' as const }
}

export function OneLine() {
  const look = useLook()
  const [way, setWay] = useState<keyof typeof ways>('shared')
  const [picked, setPicked] = useState('')
  const router = useMemo(() => createObstacleRouter(ways[way].options), [way])
  const styleRules = useMemo(
    (): GraphStyleRules => ({
      nodes: [
        {
          id: 'place',
          appearance: ({ id }) => {
            const tone =
              look.tones[
                id === 'Order queue'
                  ? 'teal'
                  : senders.includes(String(id))
                    ? 'blue'
                    : 'gray'
              ]
            return {
              node: {
                ...tone,
                shape: 'rounded-rect',
                fitLabel: { minWidth: 92, minHeight: 44 }
              },
              label: { backgroundFill: tone.fill }
            }
          }
        }
      ],
      edges: [{ id: 'order', appearance: { edge: { strokeWidth: 2 } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <label>
          Lines{' '}
          <select
            value={way}
            onChange={(event) =>
              setWay(event.target.value as keyof typeof ways)
            }
          >
            {Object.entries(ways).map(([id, { title }]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Graph
        // Changing colors drops the routes, so start again in the other mode.
        key={look.mode + way}
        className="surface"
        ariaLabel="Services that write to one queue"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={router}
        layoutOptions={layoutOptions}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        onEdgeClick={({ edgeId }) => setPicked(String(edgeId))}
        onReady={(graph) =>
          graph.fitToView({ padding: 30, extent: 'rendered' })
        }
      />
      <p className="status" role="status">
        {picked || 'Click a line next to a service.'}
      </p>
    </>
  )
}
