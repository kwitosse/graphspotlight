import { useMemo } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createCometEdgeVisual,
  createMetricCardVisual
} from '@graphspotlight/renderer'
import { useLook } from './look'

type Step = { visitors: number; change: number; history: number[] }

// A phone shows the shop from top to bottom.
const upright = window.innerWidth < 600
const step = (
  id: string,
  column: number,
  row: number,
  visitors: number,
  change: number,
  history: number[]
) => ({
  id,
  label: id,
  position: upright
    ? { x: row * 105, y: column * 130 }
    : { x: column * 270, y: row * 75 },
  data: { visitors, change, history },
  attributes: { 'graphora:nodeSize': { width: 190, height: 88 } }
})
const graph = {
  nodes: [
    step('Search', 0, -1, 48200, 0.08, [31, 34, 33, 38, 41, 44, 48]),
    step('Newsletter', 0, 1, 12900, 0.31, [6, 7, 7, 9, 8, 11, 13]),
    step('Product page', 1, 0, 36400, 0.05, [30, 33, 31, 32, 35, 34, 36]),
    step('Cart', 2, 0, 9100, -0.04, [10, 9.8, 9.9, 9.6, 9.2, 9.4, 9.1]),
    step('Paid', 3, -1, 5600, 0.02, [5.2, 5.4, 5.3, 5.5, 5.4, 5.5, 5.6]),
    step('Left the shop', 3, 1, 3500, -0.12, [4.4, 4.3, 4, 4.1, 3.8, 3.6, 3.5])
  ],
  edges: [
    ['Search', 'Product page'],
    ['Newsletter', 'Product page'],
    ['Product page', 'Cart'],
    ['Cart', 'Paid'],
    ['Cart', 'Left the shop']
  ].map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!
  }))
}

const figures = {
  title: (node: { label?: string }) => node.label ?? '',
  value: (node: { data?: Step }) => node.data?.visitors,
  change: (node: { data?: Step }) => node.data?.change,
  history: (node: { data?: Step }) => node.data?.history
}
const card = createMetricCardVisual<Step>(figures)
// Fewer people who leave is good news, so a falling number is green here.
const lossCard = createMetricCardVisual<Step>({ ...figures, better: 'down' })
const visuals = {
  node: ({ id }: { id: string | number }) =>
    id === 'Left the shop' ? lossCard : card,
  edge: () => comets
}
const comets = createCometEdgeVisual<Step>({ width: 2 })
const fit = { padding: 24, extent: 'rendered' } as const

export function ShopFigures() {
  const look = useLook()
  const theme = useMemo(
    () => ({
      ...look.theme,
      node: { ...look.theme.node, shape: 'rounded-rect' as const },
      edge: { ...look.theme.edge, stroke: look.tones.blue.stroke },
      // The card shows the name itself.
      label: { ...look.theme.label, visible: false }
    }),
    [look]
  )
  return (
    <Graph
      className="surface"
      ariaLabel="Visitors of an online shop today, from search to payment"
      graph={graph}
      theme={theme}
      interactionStyles={look.interactionStyles}
      visuals={visuals}
      fitToViewOnLayout={fit}
    />
  )
}
