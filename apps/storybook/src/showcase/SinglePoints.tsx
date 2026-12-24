import { useMemo, useState } from 'react'
import {
  analyzeUndirectedConnectivity,
  breadthFirstTraversal
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const devices = {
  Internet: [-229, 0],
  Router: [-141, 0],
  'Main switch': [-40, 0],
  'File server': [-40, 70],
  'Floor 1': [60, -55],
  'Floor 2': [60, 55],
  Reception: [162, -95],
  Printer: [195, -55],
  Sales: [162, -15],
  Design: [162, 25],
  Finance: [195, 65],
  Meeting: [121, 100]
} as const
const cables = [
  'Internet-Router',
  'Router-Main switch',
  'Main switch-File server',
  'Main switch-Floor 1',
  'Main switch-Floor 2',
  'Floor 1-Reception',
  'Floor 1-Printer',
  'Floor 1-Sales',
  'Floor 2-Design',
  'Floor 2-Finance',
  'Floor 2-Meeting'
]
const backups = ['Router-Floor 1', 'Floor 1-Floor 2', 'Router-File server']
// Phones are tall, so the same drawing runs from top to bottom there.
const tall = window.innerWidth < 700
const nodes = Object.entries(devices).map(([id, [x, y]]) => ({
  id,
  label: id,
  position: tall ? { x: -y, y: x } : { x, y }
}))

export function OfficeNetwork() {
  const look = useLook()
  const [backup, setBackup] = useState(false)
  const [off, setOff] = useState<string | number | null>(null)

  const graph = useMemo(
    () => ({
      nodes,
      edges: [...cables, ...(backup ? backups : [])].map((id) => {
        const [source, target] = id.split('-')
        return { id, source, target, directed: false }
      })
    }),
    [backup]
  )
  const weak = useMemo(
    () =>
      analyzeUndirectedConnectivity(createGraphStore(graph).snapshot(), {
        projection: 'undirected'
      }).articulationNodeIds,
    [graph]
  )
  const online = useMemo(() => {
    const store = createGraphStore(graph)
    if (off !== null) store.removeNode(off)
    return off === 'Internet'
      ? []
      : breadthFirstTraversal(store.snapshot(), 'Internet', {
          direction: 'both'
        })
  }, [graph, off])
  const cut = nodes.filter(({ id }) => id !== off && !online.includes(id))

  const styleRules = useMemo(() => {
    const dead = (id: string | number) => !online.includes(id)
    return {
      nodes: [
        {
          id: 'state',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[
                dead(id) ? 'gray' : weak.includes(id) ? 'red' : 'blue'
              ],
              radius: weak.includes(id) ? 13 : 10,
              opacity: dead(id) ? 0.45 : 1
            }
          })
        }
      ],
      edges: [
        {
          id: 'cable',
          appearance: (edge: {
            id: string | number
            source: string | number
            target: string | number
          }) => ({
            edge: {
              strokeWidth: 2.5,
              ...(backups.includes(String(edge.id)) && {
                stroke: look.tones.teal.stroke
              }),
              ...((dead(edge.source) || dead(edge.target)) && {
                strokeDash: [2, 3],
                opacity: 0.4
              })
            }
          })
        }
      ]
    }
  }, [look, weak, online])

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={backup}
            onChange={(event) => setBackup(event.target.checked)}
          />
          Add backup cables
        </label>
        <ul className="legend end">
          <li>
            <i
              style={{
                background: look.tones.red.fill,
                borderColor: look.tones.red.stroke
              }}
            />
            Others depend on it
          </li>
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Office network"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 36, extent: 'rendered' }}
        onNodeClick={({ nodeId }) =>
          setOff((current) => (current === nodeId ? null : nodeId))
        }
        onCanvasClick={() => setOff(null)}
      />
      <p className="status" role="status">
        {off === null
          ? weak.length + ' devices can take others offline: ' + weak.join(', ')
          : cut.length
            ? off +
              ' is off. No internet for ' +
              cut.map((n) => n.id).join(', ')
            : off + ' is off. Everyone else is still online.'}
      </p>
    </>
  )
}
