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
    { id: 'repair', label: 'Repair it' },
    { id: 'ask', label: 'Ask the owner' },
    { id: 'ride', label: 'Test ride' },
    { id: 'collect', label: 'Owner collects it' }
  ],
  edges: [
    { id: 'arrive-look', source: 'arrive', target: 'look' },
    {
      id: 'look-repair',
      source: 'look',
      target: 'repair',
      data: { rule: 'under 50 €' }
    },
    {
      id: 'look-ask',
      source: 'look',
      target: 'ask',
      data: { rule: 'over 50 €' }
    },
    { id: 'ask-repair', source: 'ask', target: 'repair' },
    { id: 'repair-ride', source: 'repair', target: 'ride' },
    { id: 'ride-collect', source: 'ride', target: 'collect' }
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
const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 170,
  nodeSpacing: 90
})

const fit = { padding: 40, extent: 'rendered' } as const
const round = { width: 28, height: 28, padding: 0, borderRadius: 14 }

const hasRule = (edge: GraphEdgeContentItem<Way>) => Boolean(edge.data?.rule)
/** The buttons keep their size, and only one line shows them at a time. */
const tools: Omit<GraphEdgeContentProps<unknown, Way>, 'children'> = {
  when: (edge) => edge.selected || edge.hovered,
  at: 0.5,
  fixedSize: true,
  keepLabel: true,
  minZoom: 0.2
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
        <GraphEdgeContent<unknown, Way> when={hasRule} at={0.55}>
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
        <GraphEdgeContent<unknown, Way>
          {...tools}
          when={(edge) => !hasRule(edge) && tools.when!(edge)}
        >
          {(edge) => (
            <button
              type="button"
              style={round}
              aria-label={`Add a step between ${edge.sourceId} and ${edge.targetId}`}
              onClick={() => insertStep(edge.id)}
            >
              +
            </button>
          )}
        </GraphEdgeContent>
        <GraphControls />
      </Graph>
      <output aria-label="Steps">{graph.nodes.length} steps</output>
    </>
  )
}
