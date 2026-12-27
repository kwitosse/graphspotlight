import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphFilter,
  GraphNeighborhood,
  type GraphFilterFacet,
  type GraphId,
  type GraphNeighborhoodDirection
} from '@graphspotlight/react'
import { useState } from 'react'

// Invented data pipelines. Each line leads from a source to its reports.
const pipelines = `
Shop database > Orders (raw) > Orders > Revenue > Sales report
Shop database > Customers (raw) > Customers > Loyalty > Customer report
Payment provider > Payments (raw) > Payments > Revenue > Finance report
Web tracking > Visits (raw) > Sessions > Funnel > Marketing report
Ad platform > Campaigns (raw) > Campaigns > Funnel > Budget report
Warehouse system > Stock (raw) > Stock levels > Reorder list > Purchasing report
Support desk > Tickets (raw) > Tickets > Satisfaction > Customer report
Orders > Loyalty
Orders > Funnel
Orders > Reorder list
Customers > Satisfaction
Revenue > Budget report`

const paths = pipelines
  .trim()
  .split('\n')
  .map((line) => line.split(' > '))
const kindOf = (name: string) =>
  name.endsWith('report')
    ? 'Report'
    : name.endsWith('(raw)')
      ? 'Raw table'
      : paths.some(([first, second]) => first === name && second!.includes('('))
        ? 'Source'
        : 'Table'

const graph = {
  nodes: [...new Set(paths.flat())].map((id) => ({
    id,
    label: id,
    data: { kind: kindOf(id) }
  })),
  edges: paths.flatMap((names) =>
    names.slice(1).map((target, index) => ({
      id: `${names[index]} > ${target}`,
      source: names[index]!,
      target,
      directed: true
    }))
  )
}
const facets: GraphFilterFacet<{ kind: string }>[] = [
  { label: 'Kind', nodeValue: ({ data }) => data?.kind }
]
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 170 })
const directions: Record<GraphNeighborhoodDirection, string> = {
  in: 'What it needs',
  out: 'What needs it',
  both: 'Both'
}

export function DataLineage() {
  const [nodeId, setNodeId] = useState<GraphId | null>('Orders')
  const [steps, setSteps] = useState(1)
  const [direction, setDirection] = useState<GraphNeighborhoodDirection>('both')
  const [fades, setFades] = useState(false)

  return (
    <>
      <form
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 16,
          marginBottom: 12
        }}
      >
        <label>
          Steps{' '}
          <input
            type="range"
            min={1}
            max={4}
            value={steps}
            onChange={(event) => setSteps(Number(event.target.value))}
          />{' '}
          {steps}
        </label>
        <label>
          Direction{' '}
          <select
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value as GraphNeighborhoodDirection)
            }
          >
            {Object.entries(directions).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={fades}
            onChange={(event) => setFades(event.target.checked)}
          />{' '}
          Fade the rest instead of hiding it
        </label>
        <button
          type="button"
          disabled={nodeId === null}
          onClick={() => setNodeId(null)}
        >
          Show everything
        </button>
      </form>
      <Graph
        graph={graph}
        layout={layout}
        ariaLabel="Data from its sources to the reports"
        style={{ width: '100%', height: 600 }}
        onNodeClick={(event) => setNodeId(event.nodeId)}
      >
        <GraphNeighborhood
          nodeId={nodeId}
          steps={steps}
          direction={direction}
          others={fades ? 'fade' : 'hide'}
        />
        <GraphFilter facets={facets} />
        <GraphControls />
      </Graph>
      <output>
        {nodeId === null ? 'Click a node to focus on it.' : `Around ${nodeId}`}
      </output>
    </>
  )
}
