import { useState } from 'react'
import {
  Graph,
  GraphControls,
  GraphLoading,
  GraphPopover,
  type GraphId,
  type GraphPopoverProps,
  type GraphPopoverSide,
  type GraphRef
} from '@graphspotlight/react'

interface Machine {
  room: string
  hours: number
}
interface Belt {
  metres: number
}

// An invented coffee roastery.
const machines: [id: string, label: string, room: string, hours: number][] = [
  ['silo', 'Bean silo', 'Hall 1', 1200],
  ['cleaner', 'Cleaner', 'Hall 1', 3400],
  ['roaster', 'Roaster', 'Hall 2', 7900],
  ['cooler', 'Cooling tray', 'Hall 2', 2100],
  ['mill', 'Mill', 'Hall 3', 5600],
  ['packer', 'Packing line', 'Hall 3', 4300],
  ['store', 'Warehouse', 'Hall 4', 900]
]
const belts: [source: string, target: string, metres: number][] = [
  ['silo', 'cleaner', 12],
  ['cleaner', 'roaster', 30],
  ['roaster', 'cooler', 4],
  ['cooler', 'mill', 18],
  ['cooler', 'packer', 25],
  ['mill', 'packer', 6],
  ['packer', 'store', 40]
]
const graph = {
  nodes: machines.map(([id, label, room, hours]) => ({
    id,
    label,
    data: { room, hours }
  })),
  edges: belts.map(([source, target, metres]) => ({
    id: `${source}-${target}`,
    source,
    target,
    directed: true,
    data: { metres }
  }))
}

// The popover has the colors of the graph, not those of the page.
const plain = { background: 'none' }

/** The popover belongs to whatever is selected. */
export function Roastery() {
  const [checked, setChecked] = useState<readonly GraphId[]>([])

  const content: GraphPopoverProps<Machine, Belt>['children'] = (item) => {
    if (item.type === 'edge')
      return `Conveyor belt, ${item.edge.data?.metres} metres`
    const { id, data } = item.node
    return (
      <>
        <p style={{ margin: '0 0 10px' }}>
          {data?.room}, {data?.hours} hours in use
        </p>
        <button
          type="button"
          style={plain}
          disabled={checked.includes(id)}
          onClick={() => setChecked([...checked, id])}
        >
          {checked.includes(id) ? 'Checked today' : 'Mark as checked'}
        </button>
      </>
    )
  }

  return (
    <>
      <Graph<Machine, Belt>
        graph={graph}
        ariaLabel="Machines of a coffee roastery"
        style={{ width: '100%', height: 460 }}
      >
        <GraphPopover<Machine, Belt>>{content}</GraphPopover>
        <GraphControls />
      </Graph>
      <output aria-label="Checked machines">
        {checked.length} of {machines.length} machines checked
      </output>
    </>
  )
}

const sides: GraphPopoverSide[] = ['top', 'right', 'bottom', 'left']

const tour: GraphPopoverProps<Machine, Belt> = {
  fields: true,
  labels: { close: 'End the tour' }
}

/** Your app decides where the popover is, for example for a guided tour. */
export function RoasteryTour() {
  const [step, setStep] = useState<number | null>(0)
  const [side, setSide] = useState<GraphPopoverSide>('right')
  const [shown, setShown] = useState('nothing')
  const [view, setView] = useState<GraphRef<Machine, Belt> | null>(null)
  const stops = ['roaster', 'cooler-packer', 'packer']
  const stop = step === null ? null : stops[step]!
  const isEdge = stop?.includes('-')

  return (
    <>
      <label>
        Side{' '}
        <select
          value={side}
          onChange={(event) => setSide(event.target.value as GraphPopoverSide)}
        >
          {sides.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>{' '}
      <button type="button" onClick={() => setStep(0)}>
        Start the tour
      </button>
      {/* Outside the graph, each part needs its view and an element around both. */}
      <div style={{ position: 'relative' }}>
        <Graph<Machine, Belt>
          graph={graph}
          onReady={setView}
          ariaLabel="A tour of the roastery"
          style={{ width: '100%', height: 400 }}
        />
        <GraphLoading view={view} />
        <GraphPopover<Machine, Belt>
          {...tour}
          view={view}
          className="tour"
          nodeId={isEdge ? null : stop}
          edgeId={isEdge ? stop : null}
          side={side}
          onClose={() => setStep(null)}
          onItemChange={(item) =>
            setShown(
              item === null
                ? 'nothing'
                : item.type === 'node'
                  ? String(item.node.label)
                  : 'a belt'
            )
          }
        >
          {() => (
            <button
              type="button"
              style={plain}
              onClick={() => setStep(((step ?? 0) + 1) % stops.length)}
            >
              Next stop
            </button>
          )}
        </GraphPopover>
      </div>
      <output aria-label="Tour">The tour shows {shown}.</output>
    </>
  )
}
