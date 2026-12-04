import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { maximumFlow } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual,
  GRAPHORA_STYLE_ATTRIBUTE,
  resolveEdgeMarkerGeometries,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasVisualsOptions,
  type RenderThemeInput
} from '@graphspotlight/renderer'

const nodes = [
  { id: 'S', label: 'S', position: { x: -108, y: 0 } },
  { id: 'A', label: 'A', position: { x: 0, y: -66 } },
  { id: 'B', label: 'B', position: { x: 0, y: 66 } },
  { id: 'T', label: 'T', position: { x: 108, y: 0 } }
]

const links = [
  { id: 'sa', source: 'S', target: 'A', capacity: 6 },
  { id: 'sb', source: 'S', target: 'B', capacity: 5 },
  { id: 'at', source: 'A', target: 'T', capacity: 4 },
  { id: 'bt', source: 'B', target: 'T', capacity: 3 },
  { id: 'ab', source: 'A', target: 'B', capacity: 2 }
] as const

type LinkId = (typeof links)[number]['id']
type CapacityOverrides = Partial<Record<LinkId, number>>
type PipeData = { utilization: number }

const cutColor = '#ffb66e'
const pipeColor = '#768fa4'
const arrowColor = '#f0f7fa'

export function computeCapacityScene(overrides: CapacityOverrides = {}) {
  const edges = links.map(({ id, source, target, capacity }) => ({
    id,
    source,
    target,
    directed: true,
    data: { capacity: overrides[id] ?? capacity }
  }))
  const snapshot = createGraphStore({ nodes, edges }).snapshot()
  const result = maximumFlow(snapshot, 'S', 'T', {
    projection: 'directed',
    capacity: (edge) => edge.data?.capacity ?? 0
  })
  if (!result?.minimumCut) {
    throw new Error('Expected a complete flow and cut for the capacity scene.')
  }

  // Analytics lists only edges with positive flow. Empty pipes still render.
  const flowById = new Map(
    result.edgeFlows.map(({ edgeId, flow }) => [edgeId, flow])
  )
  // The directed boundary includes closed pipes with zero capacity.
  const sourceSide = new Set(result.minimumCut.sourceSideNodeIds)
  const sinkSide = new Set(result.minimumCut.sinkSideNodeIds)
  const pipes = edges.map(({ data: { capacity }, ...edge }) => {
    const flow = flowById.get(edge.id) ?? 0
    return {
      ...edge,
      name: edge.source + '→' + edge.target,
      flow,
      capacity,
      utilization: capacity === 0 ? 0 : (flow / capacity) * 100,
      inCut: sourceSide.has(edge.source) && sinkSide.has(edge.target)
    }
  })
  return {
    nodes,
    pipes,
    totalFlow: result.value,
    cutCapacity: result.minimumCut.capacity
  }
}

function pipeArrows({
  edge,
  geometry
}: CanvasEdgeVisualContext<unknown, PipeData>) {
  return resolveEdgeMarkerGeometries(edge, geometry).filter(
    (marker) => marker.kind === 'polygon'
  )
}

function capacityVisuals(
  directional = false
): CanvasVisualsOptions<unknown, PipeData> {
  const resolvePipe = createWaterpipeEdgeVisual<unknown, PipeData>({
    utilization: 'utilization',
    width: 16,
    ...(directional
      ? {
          fillDirection: 'source-to-target',
          trackColor: (_edge, value) =>
            value === null ? '#67788b' : '#0d2638',
          fillColor: (_edge, value) => (value >= 90 ? '#ffb66e' : '#22d3ee')
        }
      : {})
  })
  return {
    edge(edge, snapshot) {
      const pipe = resolvePipe(edge, snapshot)
      if (!pipe) return pipe
      const directedPipe: CanvasEdgeVisual<unknown, PipeData> = {
        ...pipe,
        draw(context, entry) {
          pipe.draw(context, entry)
          // Custom strokes own their marker paint. Reuse the renderer's clipped
          // arrow geometry so the direction stays visible even at zero flow.
          context.fillStyle = arrowColor
          for (const {
            points: [tip, left, right]
          } of pipeArrows(entry)) {
            context.beginPath()
            context.moveTo(tip.x, tip.y)
            context.lineTo(left.x, left.y)
            context.lineTo(right.x, right.y)
            context.closePath()
            context.fill()
          }
        },
        svg(entry) {
          return [
            ...(pipe.svg?.(entry) ?? []),
            ...pipeArrows(entry).map(({ points }) => ({
              type: 'polygon' as const,
              points: points.map(({ x, y }) => [x, y] as const),
              fill: arrowColor
            }))
          ]
        }
      }
      return { ...directedPipe, simplified: directedPipe }
    }
  }
}

export const waterpipeCapacityVisuals = capacityVisuals()

const theme: RenderThemeInput = {
  backgroundColor: '#142130',
  node: { radius: 17, fill: '#233c50', stroke: '#9ab9ca', strokeWidth: 1.5 },
  edge: { arrow: { end: true, size: 10 } },
  label: { fill: '#f0f7fa', fontWeight: '650' }
}

export function WaterpipeCapacity() {
  const [selected, setSelected] = useState<LinkId>('sa')
  const [overrides, setOverrides] = useState<CapacityOverrides>({})
  const [directional, setDirectional] = useState(false)
  const visuals = useMemo(() => capacityVisuals(directional), [directional])
  const renderer = useRef<CanvasGraphRenderer<unknown, PipeData> | null>(null)
  const rendererFactory = useCallback(() => {
    const canvas = new CanvasGraphRenderer({
      visuals: waterpipeCapacityVisuals,
      labels: { mode: 'all' }
    })
    renderer.current = canvas
    return canvas
  }, [])
  useEffect(() => renderer.current?.setVisuals(visuals), [visuals])
  const scene = useMemo(() => computeCapacityScene(overrides), [overrides])
  const graph = useMemo(
    () => ({
      nodes: scene.nodes,
      edges: scene.pipes.map(
        ({
          id,
          source,
          target,
          directed,
          flow,
          capacity,
          utilization,
          inCut
        }) => ({
          id,
          source,
          target,
          directed,
          label: (inCut ? 'Cut · ' : '') + flow + ' / ' + capacity,
          data: { utilization },
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: inCut ? cutColor : pipeColor,
              label: {
                fill: inCut ? cutColor : '#f0f7fa',
                backgroundFill: '#142130',
                backgroundStroke: id === selected ? '#f0f7fa' : '#526a80',
                backgroundPadding: 4
              }
            }
          }
        })
      )
    }),
    [scene, selected]
  )
  const sliderId = useId()
  const pipe = scene.pipes.find(({ id }) => id === selected)!
  const cutNames = scene.pipes
    .filter(({ inCut }) => inCut)
    .map(({ name }) => name)
  function selectPipe(id: unknown) {
    const link = links.find((link) => link.id === id)
    if (link) setSelected(link.id)
  }

  return (
    <div style={{ maxWidth: '37rem' }}>
      <p>
        Pick a pipe or choose a link below. Set S→A to 2 and watch the
        bottleneck move.
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem 1rem',
          alignItems: 'end'
        }}
      >
        <label>
          Link{' '}
          <select
            value={selected}
            onChange={(event) => selectPipe(event.currentTarget.value)}
          >
            {scene.pipes.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={sliderId} style={{ flex: '1 1 10rem', minWidth: 0 }}>
          Capacity for {pipe.name} <span>({pipe.capacity})</span>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={10}
            step={1}
            value={pipe.capacity}
            aria-label={'Capacity for ' + pipe.name}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber
              setOverrides((current) => ({ ...current, [selected]: value }))
            }}
            style={{
              display: 'block',
              width: '100%',
              margin: 0,
              height: '2.45rem'
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setOverrides({})
            setSelected('sa')
          }}
        >
          Reset capacities
        </button>
        <label>
          <input
            type="checkbox"
            checked={directional}
            onChange={(event) => setDirectional(event.currentTarget.checked)}
          />{' '}
          Show flow direction
        </label>
      </div>
      <p role="status">
        <strong>Maximum flow from S to T is {scene.totalFlow}</strong> units.
        <br />
        Minimum cut{' '}
        {cutNames.length ? cutNames.join(', ') : 'has no crossing links'} (
        {scene.cutCapacity} units).
      </p>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={theme}
        rendererFactory={rendererFactory}
        ariaLabel="Directed capacity network from S to T"
        interactive={{
          selection: false,
          drag: false,
          pan: false,
          zoom: false,
          hover: false,
          touchOwnership: 'graph'
        }}
        focusOnPointerDown={false}
        onEdgeClick={({ edgeId }) => selectPipe(edgeId)}
        // Let the graph recognize taps while the browser keeps native scrolling.
        style={{
          height: 216,
          borderRadius: 8,
          overflow: 'hidden',
          touchAction: 'auto'
        }}
      />
      <p>
        Each pipe shows flow / capacity. Flow is how much it carries and
        capacity is its limit. Fill shows the share used. Pipes marked Cut form
        the lowest-capacity boundary separating S from T, including pipes with
        zero capacity.
      </p>
      <table
        aria-label="Flow and capacity by link"
        style={{ width: '100%', textAlign: 'left' }}
      >
        <thead>
          <tr>
            <th scope="col">Link</th>
            <th scope="col">Flow</th>
            <th scope="col">Capacity</th>
            <th scope="col">Cut</th>
          </tr>
        </thead>
        <tbody>
          {scene.pipes.map(({ id, name, flow, capacity, inCut }) => (
            <tr key={id}>
              <th scope="row">{name}</th>
              <td>{flow}</td>
              <td>{capacity}</td>
              <td>{inCut ? 'Yes' : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
