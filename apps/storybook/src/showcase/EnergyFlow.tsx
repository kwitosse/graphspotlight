import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

type Time = 'noon' | 'evening'
interface Device {
  tone: Tone
  icon: string
}
interface Power {
  power: number
}

// Icons are plain SVG paths, centered on 0, 0.
const icons = {
  sun: 'M-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M0-16v4M0 12v4M-16 0h4M12 0h4M-11.5-11.5l3 3M8.5 8.5l3 3M-11.5 11.5l3-3M8.5-8.5l3-3',
  battery: 'M-14-7h24v14h-24zM14-3v6M-9-2v4M-4-2v4M1-2v4',
  house: 'M-14 0L0-13L14 0M-10-3v15h20v-15M-3 12v-8h6v8',
  bolt: 'M3-15L-9 3h8L-3 15L9-3h-8z',
  car: 'M-14 6v-6l4-1l4-7h11l5 7l4 1v6zM-9 6a3 3 0 1 0 6 0M4 6a3 3 0 1 0 6 0',
  heat: 'M-9 12c-6-7 6-9 0-16c-2-3-1-6 1-8M1 12c-6-7 6-9 0-16c-2-3-1-6 1-8M11 12c-6-7 6-9 0-16c-2-3-1-6 1-8'
}
const node = (id: string, x: number, y: number, tone: Tone, icon: string) => ({
  id,
  label: id,
  position: { x, y },
  data: { tone, icon }
})
const nodes = [
  node('Solar roof', 0, -190, 'amber', icons.sun),
  node('Battery', -270, -20, 'teal', icons.battery),
  node('House', 0, 0, 'blue', icons.house),
  node('Power grid', 270, -20, 'violet', icons.bolt),
  node('Car', -150, 160, 'gray', icons.car),
  node('Heat pump', 150, 160, 'gray', icons.heat)
]
const kilowatts = {
  noon: [
    ['Solar roof', 'House', 3.1],
    ['Solar roof', 'Battery', 2.4],
    ['Solar roof', 'Power grid', 1.2],
    ['House', 'Heat pump', 0.9],
    ['House', 'Car', 1.6]
  ],
  evening: [
    ['Battery', 'House', 2.2],
    ['Power grid', 'House', 3.8],
    ['House', 'Heat pump', 1.8],
    ['House', 'Car', 3.4]
  ]
} as const

const graphAt = (time: Time) => ({
  nodes,
  edges: kilowatts[time].map(([source, target, power]) => ({
    id: source + ' to ' + target,
    source,
    target,
    label: power.toFixed(1) + ' kW',
    data: { power }
  }))
})
const graphs = { noon: graphAt('noon'), evening: graphAt('evening') }

const visual: CanvasNodeVisual<Device, Power> = {
  bounds: () => ({ minX: -34, minY: -34, maxX: 34, maxY: 34 }),
  draw(context, { node: { data, style } }) {
    context.beginPath()
    context.arc(0, 0, 34, 0, Math.PI * 2)
    context.fill()
    context.stroke()
    context.strokeStyle = style.stroke
    context.lineWidth = 2.2
    context.lineCap = context.lineJoin = 'round'
    context.stroke(new Path2D(data!.icon))
  },
  hitTest: ({ x, y }) => Math.hypot(x, y) <= 34
}

export function EnergyFlow() {
  const look = useLook()
  const [time, setTime] = useState<Time>('noon')
  const graph = graphs[time]
  const renderer = useRef<CanvasGraphRenderer<Device, Power>>()
  const view = useRef<GraphRef<Device, Power>>(null)
  const rendererFactory = useCallback(
    () =>
      (renderer.current = new CanvasGraphRenderer({
        visuals: { node: () => visual },
        labels: {
          mode: 'automatic',
          edgeMinZoom: 0.3,
          minZoom: 0.3,
          edgeLabelGap: 14
        }
      })),
    []
  )
  // Dots travel from source to target along every edge listed here.
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine) return
    renderer.current?.setEdgeFlow({
      enabled: true,
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      }),
      activeEdgeIds: graph.edges.map(({ id }) => id),
      dotColor: look.tones.amber.stroke,
      dotRadius: 4.5,
      spacing: 34,
      speed: 60
    })
  }, [graph, look])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'device',
          appearance: ({ data }: { data?: Device }) => ({
            node: { ...look.tones[data!.tone], radius: 34 }
          })
        }
      ],
      edges: [
        {
          id: 'power',
          appearance: ({ data }: { data?: Power }) => ({
            edge: {
              stroke: look.tones.amber.fill,
              strokeWidth: 6 + data!.power * 4,
              // The arrowhead gives the dots their direction.
              arrow: { end: true, size: 14 + data!.power * 6 }
            }
          })
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Time of day"
          options={[
            { value: 'noon', label: 'Sunny noon' },
            { value: 'evening', label: 'Evening' }
          ]}
          value={time}
          onChange={setTime}
        />
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Power flowing through a home"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {time === 'noon'
          ? 'The roof makes 6.7 kW. It runs the house, fills the battery and sells the rest.'
          : 'The sun is gone. The battery covers 2.2 kW and the grid delivers 3.8 kW.'}
      </p>
    </>
  )
}
