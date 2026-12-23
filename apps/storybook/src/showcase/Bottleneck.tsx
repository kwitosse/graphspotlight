import { useMemo, useState } from 'react'
import { maximumFlow } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { createWaterpipeEdgeVisual } from '@graphspotlight/renderer'
import { useLook } from './look'

const places = [
  { id: 'lake', label: 'Lake', position: { x: -200, y: 0 } },
  { id: 'north', label: 'North works', position: { x: -100, y: -55 } },
  { id: 'south', label: 'South works', position: { x: -100, y: 55 } },
  { id: 'hill', label: 'Hill tank', position: { x: 15, y: -75 } },
  { id: 'mill', label: 'Mill station', position: { x: 5, y: 0 } },
  { id: 'port', label: 'Port tank', position: { x: 15, y: 75 } },
  { id: 'east', label: 'East station', position: { x: 105, y: 35 } },
  { id: 'city', label: 'City', position: { x: 200, y: -10 } }
]
// Phones are tall, so the same drawing runs from top to bottom there.
const tall = window.innerWidth < 700
const nodes = places.map(({ position: { x, y }, ...place }) => ({
  ...place,
  position: tall ? { x: -y, y: x } : { x, y }
}))

// Capacity in million litres per day.
const pipes = [
  ['lake', 'north', 60],
  ['lake', 'south', 30],
  ['north', 'hill', 40],
  ['north', 'mill', 40],
  ['south', 'mill', 20],
  ['south', 'port', 20],
  ['hill', 'city', 50],
  ['mill', 'east', 50],
  ['port', 'east', 30],
  ['east', 'city', 30]
] as const

type Pipe = { used: number; full: boolean }

export function WaterSupply() {
  const look = useLook()
  const [wide, setWide] = useState<readonly string[]>([])

  const { graph, supply, limits } = useMemo(() => {
    const edges = pipes.map(([source, target, size]) => {
      const id = source + '-' + target
      return { id, source, target, data: wide.includes(id) ? size * 2 : size }
    })
    const flow = maximumFlow(
      createGraphStore({ nodes, edges }).snapshot(),
      'lake',
      'city',
      { capacity: (pipe) => pipe.data ?? 0 }
    )!
    const limits = flow.minimumCut?.edgeIds ?? []
    return {
      supply: flow.value,
      limits,
      graph: {
        nodes,
        edges: edges.map(({ data: capacity, ...edge }) => {
          const used = flow.edgeFlows.find(({ edgeId }) => edgeId === edge.id)
          const share = ((used?.flow ?? 0) / capacity) * 100
          return {
            ...edge,
            label: (used?.flow ?? 0) + ' of ' + capacity,
            data: { used: share, full: limits.includes(edge.id) }
          }
        })
      }
    }
  }, [wide])

  const visuals = useMemo(() => {
    const { tones } = look
    return {
      edge: createWaterpipeEdgeVisual<unknown, Pipe>({
        utilization: 'used',
        widthUnit: 'world',
        getWidth: ({ id }) => (wide.includes(String(id)) ? 15 : 8.5),
        trackColor: (pipe) => tones[pipe.data?.full ? 'red' : 'blue'].fill,
        fillColor: (pipe) => tones[pipe.data?.full ? 'red' : 'blue'].stroke
      })
    }
  }, [look, wide])
  const styleRules = useMemo(
    () => ({
      nodes: [
        { id: 'stations', appearance: { node: { radius: 11 } } },
        {
          id: 'ends',
          when: ({ id }: { id: string | number }) =>
            id === 'lake' || id === 'city',
          appearance: { node: { ...look.tones.teal, radius: 16 } }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Water pipes from the lake to the city"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        visuals={visuals}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
        onEdgeClick={({ edgeId }) =>
          setWide((ids) =>
            ids.includes(String(edgeId))
              ? ids.filter((id) => id !== edgeId)
              : [...ids, String(edgeId)]
          )
        }
      />
      <p className="status" role="status">
        {supply} million litres reach the city each day.{' '}
        {limits.length === 1
          ? 'The red pipe is the limit.'
          : 'The ' + limits.length + ' red pipes are the limit.'}
      </p>
    </>
  )
}
