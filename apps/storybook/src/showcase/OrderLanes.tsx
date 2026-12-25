import { useMemo } from 'react'
import { createRegionLayer } from '@graphspotlight/engine'
import { createSwimlaneLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const teams = {
  Customer: 'Order, Pay, Unpack, Send back',
  Shop: 'Check stock, Confirm, Refund',
  Warehouse: 'Pick, Pack, Restock',
  Carrier: 'Collect, Deliver'
}
type Step = { team: string }
const graph = {
  nodes: Object.entries(teams).flatMap(([team, steps]) =>
    steps.split(', ').map((step) => card<Step>(step, { team }))
  ),
  edges: [
    'Order > Check stock > Pay > Confirm > Pick > Pack > Collect > Deliver > Unpack',
    'Unpack > Send back > Restock > Refund'
  ].flatMap((path) => {
    const steps = path.split(' > ')
    return steps.slice(1).map((target, index) => ({
      id: steps[index] + ' ' + target,
      source: steps[index],
      target
    }))
  })
}

const tones = {
  Customer: 'blue',
  Shop: 'violet',
  Warehouse: 'amber',
  Carrier: 'teal'
} as const
const tall = window.innerWidth < 700
const layout = createSwimlaneLayout<Step>({
  lane: 'team',
  laneOrder: Object.keys(teams),
  direction: tall ? 'TB' : 'LR',
  stepGap: tall ? 34 : 40,
  lanePadding: tall ? 26 : 30
})
const rendererFactory = cardRenderer<Step>(createRegionLayer({ layout }))

export function OrderLanes() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'team',
          appearance: ({ data }: { data?: Step }) =>
            cardStyle(look.tones[tones[data!.team as keyof typeof tones]])
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="The way of an order through four teams"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 16, extent: 'rendered' }}
      />
      <p className="status" role="status">
        A line that changes lanes is a handover between two teams.
      </p>
    </>
  )
}
