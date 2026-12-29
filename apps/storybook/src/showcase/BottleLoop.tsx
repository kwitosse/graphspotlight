import { useMemo, useState } from 'react'
import { createFlowVisuals } from '@graphspotlight/engine'
import { createSankeyLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const tones: Record<string, Tone> = {
  'New material': 'gray',
  Factory: 'blue',
  Shops: 'blue',
  Restaurants: 'violet',
  Homes: 'amber',
  Collection: 'teal',
  Recycling: 'teal',
  Refill: 'teal',
  Waste: 'red'
}
/** Of every 100 bottles. */
const ways: [from: string, to: string, bottles: number][] = [
  ['New material', 'Factory', 28],
  ['Factory', 'Shops', 74],
  ['Factory', 'Restaurants', 26],
  ['Shops', 'Homes', 74],
  ['Homes', 'Waste', 18],
  ['Homes', 'Collection', 56],
  ['Restaurants', 'Collection', 24],
  ['Restaurants', 'Waste', 2],
  ['Collection', 'Refill', 32],
  ['Collection', 'Recycling', 48],
  ['Recycling', 'Waste', 8],
  ['Refill', 'Factory', 32],
  ['Recycling', 'Factory', 40]
]
const graph = {
  nodes: Object.entries(tones).map(([id, tone]) => ({
    id,
    label: id,
    data: { tone }
  })),
  edges: ways.map(([source, target, bottles]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    data: { bottles }
  }))
}
const layout = createSankeyLayout({ value: 'bottles', breadth: 320 })
const visuals = createFlowVisuals({ layout })

export function BottleLoop() {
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
  const way = graph.edges.find(({ id }) => id === active)
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="The way of 100 glass bottles, with refill and recycling"
        graph={graph}
        layout={layout}
        visuals={visuals}
        theme={theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        fitToViewOnLayout
        onHoverChange={(target) =>
          setActive(target?.type === 'edge' ? String(target.edgeId) : null)
        }
      />
      <p className="status" role="status">
        {way
          ? `${way.id}: ${way.data.bottles} of 100 bottles`
          : 'Of 100 bottles, 72 start again from refill and recycling.'}
      </p>
    </>
  )
}
