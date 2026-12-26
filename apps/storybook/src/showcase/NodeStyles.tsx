import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createActivityRingsVisual,
  createAvatarVisual,
  createBarsVisual,
  createCardVisual,
  createFieldCardVisual,
  createFillLevelVisual,
  createGaugeVisual,
  createHeatTilesVisual,
  createMetricCardVisual,
  createPieVisual,
  createProgressCardVisual,
  createProgressRingVisual,
  createPulseVisual,
  createRadarVisual,
  createSparklineVisual
} from '@graphspotlight/renderer'
import { useLook } from './look'

const week = [32, 41, 38, 52, 47, 66, 78]

// Each style reads its values from the node. Here they are fixed.
const styles = {
  createCardVisual: createCardVisual({
    title: () => 'Checkout',
    subtitle: () => 'Team Payments',
    status: () => 'good'
  }),
  createMetricCardVisual: createMetricCardVisual({
    title: () => 'Orders today',
    value: () => 12840,
    change: () => 0.12,
    history: () => week
  }),
  createProgressCardVisual: createProgressCardVisual({
    title: () => 'Migration',
    value: () => 0.64
  }),
  createFieldCardVisual: createFieldCardVisual({
    title: () => 'customers',
    fields: () => [
      { name: 'id', value: 'uuid' },
      { name: 'email', value: 'text' },
      { name: 'created', value: 'date' }
    ]
  }),
  createAvatarVisual: createAvatarVisual({
    name: () => 'Ada Lovelace',
    status: () => 'good'
  }),
  createProgressRingVisual: createProgressRingVisual({ value: () => 0.72 }),
  createActivityRingsVisual: createActivityRingsVisual({
    values: () => [0.86, 0.6, 0.42]
  }),
  createPieVisual: createPieVisual({
    values: () => [48, 27, 15, 10],
    text: () => '100'
  }),
  createGaugeVisual: createGaugeVisual({ value: () => 68, max: 100 }),
  createFillLevelVisual: createFillLevelVisual({
    value: () => 0.58,
    animated: true
  }),
  createBarsVisual: createBarsVisual({ values: () => week }),
  createSparklineVisual: createSparklineVisual({ values: () => week }),
  createRadarVisual: createRadarVisual({
    values: () => [0.9, 0.6, 0.75, 0.5, 0.8]
  }),
  createHeatTilesVisual: createHeatTilesVisual({
    values: () => Array.from({ length: 16 }, (_, i) => ((i * 7) % 16) / 15)
  }),
  createPulseVisual: createPulseVisual()
}
type Name = keyof typeof styles

const names: [Name, label: string, size?: [number, number]][] = [
  ['createCardVisual', 'Card', [196, 56]],
  ['createMetricCardVisual', 'Key figure', [176, 84]],
  ['createProgressCardVisual', 'Progress card', [176, 56]],
  ['createFieldCardVisual', 'Table', [150, 96]],
  ['createAvatarVisual', 'Person'],
  ['createProgressRingVisual', 'Progress ring'],
  ['createActivityRingsVisual', 'Activity rings'],
  ['createPieVisual', 'Donut'],
  ['createGaugeVisual', 'Gauge'],
  ['createFillLevelVisual', 'Fill level'],
  ['createBarsVisual', 'Bars'],
  ['createSparklineVisual', 'Trend line'],
  ['createRadarVisual', 'Radar'],
  ['createHeatTilesVisual', 'Heat tiles'],
  ['createPulseVisual', 'Pulse']
]
// A phone gets a tighter grid. The line below it names the style.
const phone = window.innerWidth < 600
const columns = phone ? 3 : 4
const cardScale = phone ? 0.62 : 1
const graph = {
  nodes: names.map(([id, label, size], i) => ({
    id,
    label,
    position: {
      x: (i % columns) * (phone ? 135 : 220),
      y: Math.floor(i / columns) * (phone ? 100 : 140)
    },
    // Cards are rectangles with a size of their own. The rest are circles.
    attributes: size
      ? {
          'graphora:nodeSize': {
            width: size[0] * cardScale,
            height: size[1] * cardScale
          }
        }
      : undefined
  })),
  edges: []
}
const fit = { padding: 24, extent: 'rendered' } as const

export function NodeStyles() {
  const look = useLook()
  const [name, setName] = useState<Name>('createCardVisual')
  const theme = useMemo(
    () => ({
      ...look.theme,
      node: { ...look.theme.node, shape: 'rounded-rect' as const },
      label: { ...look.theme.label, visible: !phone }
    }),
    [look]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'circles',
          when: ({ attributes }: { attributes: object }) =>
            !('graphora:nodeSize' in attributes),
          appearance: { node: { shape: 'circle' as const, radius: 42 } }
        }
      ]
    }),
    []
  )
  const visuals = useMemo(
    () => ({ node: ({ id }: { id: string | number }) => styles[id as Name] }),
    []
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Ready-made node styles"
        graph={graph}
        theme={theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        visuals={visuals}
        fitToViewOnLayout={fit}
        onNodeClick={({ nodeId }) => setName(nodeId as Name)}
      />
      <p className="status" role="status">
        {names.find(([id]) => id === name)?.[1]}: <code>{name}</code>
      </p>
    </>
  )
}
