import { useMemo, useState } from 'react'
import { createFlowVisuals } from '@graphspotlight/engine'
import { createSankeyLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const tones: Record<string, Tone> = {
  Salary: 'blue',
  'Side job': 'teal',
  Income: 'blue',
  Home: 'violet',
  Savings: 'teal',
  Food: 'amber',
  Fun: 'red',
  Travel: 'gray',
  Rent: 'violet',
  Energy: 'violet',
  Groceries: 'amber',
  'Eating out': 'amber'
}
const payments: [from: string, to: string, euros: number][] = [
  ['Salary', 'Income', 3200],
  ['Side job', 'Income', 800],
  ['Income', 'Home', 1450],
  ['Income', 'Savings', 1000],
  ['Income', 'Food', 750],
  ['Income', 'Fun', 420],
  ['Income', 'Travel', 380],
  ['Home', 'Rent', 1200],
  ['Home', 'Energy', 250],
  ['Food', 'Groceries', 520],
  ['Food', 'Eating out', 230]
]
const euros = (value: number) => '€' + value.toLocaleString('en')
const sum = (end: 0 | 1, name: string) =>
  payments.reduce((all, item) => all + (item[end] === name ? item[2] : 0), 0)
const total = (name: string) => Math.max(sum(0, name), sum(1, name))

const graph = {
  nodes: Object.entries(tones).map(([id, tone]) => ({
    id,
    label: `${id} ${euros(total(id))}`,
    data: { tone }
  })),
  edges: payments.map(([source, target, euros]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    data: { euros }
  }))
}

const layout = createSankeyLayout({ value: 'euros', align: 'start' })
// A band has the color of the smaller side, so that Income splits into colors.
const visuals = createFlowVisuals({ layout, color: 'target' })

export function MoneyFlow() {
  const look = useLook()
  const [active, setActive] = useState<string | null>(null)
  const theme = useMemo(
    () => ({
      ...look.theme,
      label: { ...look.theme.label, placement: 'outside' as const }
    }),
    [look]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'bar',
          appearance: ({ data }: { data?: { tone: Tone } }) => ({
            node: { fill: look.tones[data!.tone].stroke, strokeWidth: 0 }
          })
        }
      ]
    }),
    [look]
  )
  const payment = graph.edges.find(({ id }) => id === active)
  const amount = payment?.data.euros ?? (active ? total(active) : 0)
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Where the monthly income goes"
        graph={graph}
        layout={layout}
        visuals={visuals}
        theme={theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout
        onNodeClick={({ nodeId }) => setActive(String(nodeId))}
        onHoverChange={(target) =>
          setActive(
            target &&
              String(target.type === 'node' ? target.nodeId : target.edgeId)
          )
        }
      />
      <p className="status" role="status">
        {active
          ? `${active}: ${euros(amount)}, ${Math.round(amount / 40)}% of the income`
          : 'A quarter of the income goes into savings.'}
      </p>
    </>
  )
}
