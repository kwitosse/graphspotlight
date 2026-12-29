import { useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphEdgeContent,
  type GraphEdgeContentItem,
  type GraphEdgeContentProps
} from '@graphspotlight/react'

interface Way {
  /** Whoever goes this way. */
  readonly rule?: string
}

// An invented process of a shop that repairs bicycles.
const start = {
  nodes: [
    { id: 'arrive', label: 'Bicycle arrives' },
    { id: 'look', label: 'Look at it' },
    { id: 'order', label: 'Order parts' },
    { id: 'ask', label: 'Ask the owner' },
    { id: 'repair', label: 'Repair it' },
    { id: 'ride', label: 'Test ride' }
  ],
  edges: [
    { id: 'arrive-look', source: 'arrive', target: 'look' },
    {
      id: 'look-order',
      source: 'look',
      target: 'order',
      data: { rule: 'under 50 €' }
    },
    {
      id: 'look-ask',
      source: 'look',
      target: 'ask',
      data: { rule: 'over 50 €' }
    },
    { id: 'order-repair', source: 'order', target: 'repair' },
    { id: 'ask-repair', source: 'ask', target: 'repair' },
    { id: 'repair-ride', source: 'repair', target: 'ride' }
  ].map((edge): Edge => ({ ...edge, directed: true }))
}
interface Edge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly directed: boolean
  readonly data?: Way
}

const rules = ['under 50 €', 'over 50 €', 'over 100 €']
// A phone shows the process from top to bottom.
const isNarrow = window.innerWidth < 600
const layout = createHierarchicalLayout({
  direction: isNarrow ? 'TB' : 'LR',
  rankSpacing: isNarrow ? 70 : 170,
  nodeSpacing: isNarrow ? 230 : 90
})

const fit = { padding: 40, extent: 'rendered' } as const
const round = { width: 28, height: 28, padding: 0, borderRadius: 14 }

const hasRule = (edge: GraphEdgeContentItem<Way>) => Boolean(edge.data?.rule)
type Props = GraphEdgeContentProps<unknown, Way>

/**
 * The buttons keep their size, and only one line shows them at a time. Outside
 * `Graph`, this component would need the `view` from `onReady`.
 */
function InsertButtons({
  onInsert,
  view
}: {
  readonly onInsert: (id: GraphEdgeContentItem['id']) => void
  readonly view?: Props['view']
}) {
  const button: Props['children'] = ({ id, sourceId, targetId }) => (
    <button
      type="button"
      style={round}
      aria-label={`Add a step between ${sourceId} and ${targetId}`}
      onClick={() => onInsert(id)}
    >
      +
    </button>
  )
  return (
    <GraphEdgeContent<unknown, Way>
      view={view}
      when={(edge) => !hasRule(edge) && (edge.selected || edge.hovered)}
      fixedSize
      keepLabel
      minZoom={0.2}
    >
      {button}
    </GraphEdgeContent>
  )
}

/** Buttons and a field on the lines, as ordinary React components. */
export function RepairProcess() {
  const [graph, setGraph] = useState(start)

  const setRule = (id: GraphEdgeContentItem['id'], rule: string) =>
    setGraph({
      ...graph,
      edges: graph.edges.map((edge) =>
        edge.id === id ? { ...edge, data: { rule } } : edge
      )
    })
  const insertStep = (id: GraphEdgeContentItem['id']) => {
    const edge = graph.edges.find((edge) => edge.id === id)!
    const step = `step-${graph.nodes.length}`
    setGraph({
      nodes: [...graph.nodes, { id: step, label: 'New step' }],
      edges: [
        ...graph.edges.filter((other) => other !== edge),
        { ...edge, id: `${edge.source}-${step}`, target: step },
        {
          id: `${step}-${edge.target}`,
          source: step,
          target: edge.target,
          directed: true
        }
      ]
    })
  }

  return (
    <>
      <Graph<unknown, Way>
        graph={graph}
        layout={layout}
        fitToViewOnLayout={fit}
        ariaLabel="How a bicycle gets repaired"
        style={{ width: '100%', height: 420 }}
      >
        <GraphEdgeContent<unknown, Way> when={hasRule} at={0.65}>
          {(edge) => (
            <select
              aria-label={`Rule from ${edge.sourceId} to ${edge.targetId}`}
              value={edge.data?.rule}
              onChange={(event) => setRule(edge.id, event.target.value)}
            >
              {rules.map((rule) => (
                <option key={rule}>{rule}</option>
              ))}
            </select>
          )}
        </GraphEdgeContent>
        <InsertButtons onInsert={insertStep} />
        <GraphControls />
      </Graph>
      <output aria-label="Steps">{graph.nodes.length} steps</output>
    </>
  )
}
