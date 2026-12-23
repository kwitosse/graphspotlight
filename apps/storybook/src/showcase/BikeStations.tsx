import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import type { CanvasNodeVisual } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

type Chart = 'ring' | 'bars'
interface Station {
  bikes: number
  electric: number
  empty: number
}
const parts = [
  { key: 'bikes', name: 'Bikes', tone: 'blue' },
  { key: 'electric', name: 'E-bikes', tone: 'teal' },
  { key: 'empty', name: 'Empty docks', tone: 'gray' }
] as const satisfies { key: keyof Station; name: string; tone: Tone }[]

// A phone shows the map upright.
const upright = window.innerWidth < 600

const station = (
  id: string,
  x: number,
  y: number,
  bikes: number,
  electric: number,
  empty: number
) => ({
  id,
  label: id,
  position: upright ? { x: y * 1.3, y: x } : { x, y },
  data: { bikes, electric, empty }
})
const graph = {
  nodes: [
    station('Harbor', -330, -60, 14, 8, 2),
    station('Old Town', -170, 40, 3, 2, 19),
    station('Museum', -150, -140, 9, 3, 8),
    station('Central Station', 10, -50, 1, 0, 35),
    station('Market', 20, 130, 10, 9, 5),
    station('University', 180, -140, 18, 6, 4),
    station('Park', 200, 40, 8, 12, 6),
    station('Stadium', 350, -50, 20, 4, 0)
  ],
  edges: [
    ['Harbor', 'Old Town'],
    ['Harbor', 'Museum'],
    ['Museum', 'Central Station'],
    ['Old Town', 'Central Station'],
    ['Old Town', 'Market'],
    ['Market', 'Central Station'],
    ['Central Station', 'University'],
    ['Central Station', 'Park'],
    ['Market', 'Park'],
    ['University', 'Stadium'],
    ['Park', 'Stadium']
  ].map(([source, target]) => ({
    id: source + ' to ' + target,
    source,
    target,
    directed: false
  }))
}

const radius = 36

export function BikeStations() {
  const look = useLook()
  const [chart, setChart] = useState<Chart>('ring')

  const visuals = useMemo(() => {
    const colors = {
      bikes: look.tones.blue.stroke,
      electric: look.tones.teal.stroke,
      empty: look.mode === 'dark' ? '#3a485c' : '#d5dce6'
    }
    // Draw around 0, 0. The picture grows and shrinks with the node.
    const visual: CanvasNodeVisual<Station> = {
      bounds: () => ({
        minX: -radius,
        minY: -radius,
        maxX: radius,
        maxY: radius
      }),
      draw(context, { node }) {
        const data = node.data!
        const docks = data.bikes + data.electric + data.empty
        context.beginPath()
        context.arc(0, 0, radius, 0, Math.PI * 2)
        context.fill()
        if (chart === 'ring') {
          let angle = -Math.PI / 2
          context.lineWidth = 9
          for (const { key } of parts) {
            const end = angle + (data[key] / docks) * Math.PI * 2
            context.strokeStyle = colors[key]
            context.beginPath()
            context.arc(0, 0, radius - 4.5, angle, end)
            context.stroke()
            angle = end
          }
          context.fillStyle = look.theme.label.fill
          context.font = '700 20px Inter, system-ui, sans-serif'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillText(String(data.bikes + data.electric), 0, 1)
        } else {
          parts.forEach(({ key }, index) => {
            const height = Math.max(2, (data[key] / docks) * 42)
            context.fillStyle = colors[key]
            context.fillRect(-20 + index * 14, 20 - height, 11, height)
          })
        }
      },
      hitTest: ({ x, y }) => Math.hypot(x, y) <= radius
    }
    return { node: () => visual }
  }, [look, chart])

  const theme = useMemo(
    () => ({
      ...look.theme,
      node: {
        ...look.theme.node,
        radius,
        fill: look.mode === 'dark' ? '#18212e' : '#ffffff'
      }
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Chart"
          options={[
            { value: 'ring', label: 'Rings' },
            { value: 'bars', label: 'Bars' }
          ]}
          value={chart}
          onChange={setChart}
        />
        <ul className="legend end">
          {parts.map(({ name, tone, key }) => (
            <li key={key}>
              <i
                style={{
                  color: look.tones[tone].stroke,
                  background:
                    key === 'empty'
                      ? look.tones.gray.fill
                      : look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Bike sharing stations"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={theme}
        interactionStyles={look.interactionStyles}
        visuals={visuals}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        Central Station has one bike left. Harbor and Stadium can spare some.
      </p>
    </>
  )
}
