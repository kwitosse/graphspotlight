import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createChevronEdgeVisual,
  createCometEdgeVisual,
  createDoubleEdgeVisual,
  createFlowEdgeVisual,
  createGradientEdgeVisual,
  createNeonEdgeVisual,
  createProgressEdgeVisual,
  createRailEdgeVisual,
  createRoadEdgeVisual,
  createTaperedEdgeVisual,
  createWaveEdgeVisual
} from '@graphspotlight/renderer'
import { useLook } from './look'

const styles = {
  createGradientEdgeVisual: createGradientEdgeVisual({
    from: '#3f63f2',
    to: '#e0601a',
    width: 4
  }),
  createFlowEdgeVisual: createFlowEdgeVisual({ width: 2.5 }),
  createCometEdgeVisual: createCometEdgeVisual({ width: 2 }),
  createChevronEdgeVisual: createChevronEdgeVisual({ width: 2, speed: 24 }),
  createTaperedEdgeVisual: createTaperedEdgeVisual({ width: 12 }),
  createProgressEdgeVisual: createProgressEdgeVisual({ value: () => 0.65 }),
  createDoubleEdgeVisual: createDoubleEdgeVisual({ width: 2 }),
  createWaveEdgeVisual: createWaveEdgeVisual({ width: 2 }),
  createRoadEdgeVisual: createRoadEdgeVisual({
    color: '#ffd666',
    rim: '#8a6d1d',
    centerLine: '#8a6d1d'
  }),
  createRailEdgeVisual: createRailEdgeVisual({ width: 2 }),
  createNeonEdgeVisual: createNeonEdgeVisual({ color: '#d63bd0', width: 2.5 })
}
type Name = keyof typeof styles

const names: [Name, label: string][] = [
  ['createGradientEdgeVisual', 'Gradient'],
  ['createFlowEdgeVisual', 'Moving dashes'],
  ['createCometEdgeVisual', 'Comets'],
  ['createChevronEdgeVisual', 'Arrows along the line'],
  ['createTaperedEdgeVisual', 'Tapered'],
  ['createProgressEdgeVisual', 'Progress'],
  ['createDoubleEdgeVisual', 'Double line'],
  ['createWaveEdgeVisual', 'Wave'],
  ['createRoadEdgeVisual', 'Road'],
  ['createRailEdgeVisual', 'Railway'],
  ['createNeonEdgeVisual', 'Neon']
]
// A phone shows one column. The line below it names the style.
const phone = window.innerWidth < 600
const columns = phone ? 1 : 2
const width = 300
const place = (i: number) => ({
  x: (i % columns) * (width + 130),
  y: Math.floor(i / columns) * (phone ? 46 : 76)
})
const graph = {
  nodes: names.flatMap(([id, label], i) => {
    const { x, y } = place(i)
    return [
      { id: id + ' start', label, position: { x, y } },
      { id: id + ' end', position: { x: x + width, y: y + 14 } }
    ]
  }),
  edges: names.map(([id]) => ({
    id,
    source: id + ' start',
    target: id + ' end'
  }))
}
const visuals = {
  edge: ({ id }: { id: string | number }) => styles[id as Name]
}
const fit = { padding: 28, extent: 'rendered' } as const

export function EdgeStyles() {
  const look = useLook()
  const [name, setName] = useState<Name>('createGradientEdgeVisual')
  const theme = useMemo(
    () => ({
      ...look.theme,
      node: { ...look.theme.node, radius: 9 },
      edge: {
        ...look.theme.edge,
        stroke: look.tones.blue.stroke,
        curved: true
      },
      label: { ...look.theme.label, visible: !phone }
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Ready-made line styles"
        graph={graph}
        theme={theme}
        interactionStyles={look.interactionStyles}
        visuals={visuals}
        fitToViewOnLayout={fit}
        onEdgeClick={({ edgeId }) => setName(edgeId as Name)}
      />
      <p className="status" role="status">
        {names.find(([id]) => id === name)?.[1]}: <code>{name}</code>
      </p>
    </>
  )
}
