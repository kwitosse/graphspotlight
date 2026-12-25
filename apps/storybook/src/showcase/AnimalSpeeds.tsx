import { useMemo } from 'react'
import { createScatterLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer
} from '@graphspotlight/renderer'
import { useLook } from './look'

type Animal = { kg: number; speed: number; hunts: string }
// Rounded weights in kilograms and top speeds in kilometers per hour.
const animals: Record<string, Animal> = {
  Cheetah: { kg: 50, speed: 100, hunts: 'Gazelle, Hare' },
  Lion: { kg: 190, speed: 75, hunts: 'Zebra, Buffalo, Warthog' },
  Hyena: { kg: 60, speed: 60, hunts: 'Zebra, Gazelle' },
  Wolf: { kg: 40, speed: 57, hunts: 'Moose, Hare' },
  Fox: { kg: 6, speed: 48, hunts: 'Rabbit, Mouse' },
  Gazelle: { kg: 25, speed: 85, hunts: '' },
  Zebra: { kg: 320, speed: 65, hunts: '' },
  Buffalo: { kg: 700, speed: 56, hunts: '' },
  Moose: { kg: 450, speed: 48, hunts: '' },
  Warthog: { kg: 80, speed: 47, hunts: '' },
  Hare: { kg: 4, speed: 70, hunts: '' },
  Rabbit: { kg: 1.5, speed: 40, hunts: '' },
  Mouse: { kg: 0.02, speed: 13, hunts: '' },
  Elephant: { kg: 5000, speed: 38, hunts: '' }
}
const graph = {
  nodes: Object.entries(animals).map(([id, data]) => ({ id, label: id, data })),
  edges: Object.entries(animals).flatMap(([source, { hunts }]) =>
    hunts
      .split(', ')
      .filter(Boolean)
      .map((target) => ({ id: source + ' ' + target, source, target }))
  )
}

const narrow = window.innerWidth < 700
const layout = createScatterLayout<Animal>({
  x: 'kg',
  // From a mouse to an elephant, each step is ten times as heavy.
  xScale: 'log',
  y: 'speed',
  width: narrow ? 420 : 1000,
  height: narrow ? 480 : 420
})
/** Marks some values. `positionOf` tells where they are. */
const axes: CanvasGraphLayer<Animal> = {
  id: 'axes',
  type: 'canvas',
  coordinates: 'world',
  order: 'background',
  bounds: () => {
    const { x, y } = layout.positionOf(0.02, 5)!
    return [{ x: x - 40, y, width: 40, height: 24 }]
  },
  draw(context, { snapshot }) {
    // On a phone, the picture is smaller, so its text is larger.
    context.font =
      `500 ${narrow ? 17 : 13}px ` + snapshot.theme.label.fontFamily
    context.fillStyle = snapshot.theme.label.fill
    context.strokeStyle = 'rgba(120,140,170,0.35)'
    const line = (from: [number, number], to: [number, number]) => {
      const start = layout.positionOf(...from)!
      const end = layout.positionOf(...to)!
      context.beginPath()
      context.moveTo(start.x, start.y)
      context.lineTo(end.x, end.y)
      context.stroke()
      return start
    }
    context.textAlign = 'center'
    for (const kg of [0.1, 1, 10, 100, 1000]) {
      const { x, y } = line([kg, 5], [kg, 105])
      context.fillText(kg + ' kg', x, y + 18)
    }
    context.textAlign = 'left'
    for (const speed of [25, 50, 75, 100]) {
      const { x, y } = line([0.02, speed], [5000, speed])
      context.fillText(speed + ' km/h', x - 30, y - 6)
    }
  }
}
const rendererFactory = () => {
  const renderer = new CanvasGraphRenderer<Animal>({ labels: { minZoom: 0 } })
  renderer.addLayer(axes)
  return renderer
}

export function AnimalSpeeds() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'hunter',
          appearance: ({ data }: { data?: Animal }) => ({
            node: {
              ...look.tones[data!.hunts ? 'red' : 'teal'],
              radius: narrow ? 9 : 12
            },
            label: { fontSize: narrow ? 10 : 14 }
          })
        }
      ],
      edges: [{ id: 'soft', appearance: { edge: { opacity: 0.5 } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {(['red', 'teal'] as const).map((tone) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {tone === 'red' ? 'Hunts others' : 'Eats plants and seeds'}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Animals by weight and top speed, and who hunts whom"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
      <p className="status" role="status">
        Further right is heavier, further up is faster. Arrows show who hunts
        whom.
      </p>
    </>
  )
}
