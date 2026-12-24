import { useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer,
  type WorldPoint
} from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const habitats: Record<
  string,
  { tone: Tone; animals: Record<string, [number, number]> }
> = {
  Forest: {
    tone: 'teal',
    animals: {
      Owl: [-250, -120],
      Fox: [-120, -75],
      Mouse: [-215, -10],
      Berries: [-285, 85],
      Deer: [-135, 95]
    }
  },
  Shore: {
    tone: 'amber',
    animals: { Gull: [35, -120], Crab: [20, 20], Mussel: [55, 125] }
  },
  Sea: {
    tone: 'blue',
    animals: {
      Orca: [300, -115],
      Seal: [190, -60],
      Cod: [310, 15],
      Shrimp: [200, 60],
      Plankton: [270, 130]
    }
  }
}
const meals =
  'Owl Mouse, Fox Mouse, Fox Berries, Mouse Berries, Deer Berries, Fox Gull, Gull Crab, Gull Cod, Crab Mussel, Orca Seal, Seal Cod, Cod Shrimp, Shrimp Plankton, Mussel Plankton'
const habitatOf = Object.fromEntries(
  Object.entries(habitats).flatMap(([habitat, { animals }]) =>
    Object.keys(animals).map((animal) => [animal, habitat])
  )
)
const wide = window.innerWidth > 700
const graph = {
  nodes: Object.values(habitats).flatMap(({ animals }) =>
    Object.entries(animals).map(([id, [x, y]]) => ({
      id,
      label: id,
      // On a phone the habitats lie below each other.
      position: wide ? { x, y } : { x: y * 1.1, y: x }
    }))
  ),
  // The arrow points from the food to the animal that eats it.
  edges: meals.split(', ').map((meal) => {
    const [target, source] = meal.split(' ')
    return { id: meal, source, target, directed: true }
  })
}

/** The corners of the smallest convex shape around all points. */
function hull(points: WorldPoint[]) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (list: WorldPoint[]) => {
    const kept: WorldPoint[] = []
    for (const p of list) {
      for (;;) {
        const [a, b] = kept.slice(-2)
        if (!b || (b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break
        kept.pop()
      }
      kept.push(p)
    }
    return kept.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}
function box(points: WorldPoint[]) {
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom }
  ]
}

export function GroupOutlines() {
  const look = useLook()
  const [shape, setShape] = useState<'soft' | 'box'>('soft')
  const currentShape = useRef(shape)
  const view = useRef<GraphRef>(null)

  const rendererFactory = useMemo(() => {
    // The layer reads the current positions on every frame, so it follows a drag.
    const outlines: CanvasGraphLayer = {
      id: 'habitats',
      type: 'canvas',
      coordinates: 'world',
      order: 'background',
      draw(context, { snapshot, viewport }) {
        const size = 17 / Math.min(1, viewport.zoom)
        for (const [habitat, { tone }] of Object.entries(habitats)) {
          const members = snapshot.nodes.filter(
            ({ id }) => habitatOf[id] === habitat
          )
          const points = members.map(({ position }) => position)
          const corners =
            currentShape.current === 'soft' ? hull(points) : box(points)
          const { fill, stroke } = look.tones[tone]
          context.beginPath()
          for (const { x, y } of corners) context.lineTo(x, y)
          context.closePath()
          // Two wide strokes: the border color, then the fill on top of it.
          context.lineJoin = currentShape.current === 'soft' ? 'round' : 'miter'
          for (const [color, width] of [
            [stroke, 95],
            [fill, 92]
          ] as const) {
            context.strokeStyle = color
            context.lineWidth = width
            context.stroke()
          }
          context.fillStyle = fill
          context.fill()
          context.font = `700 ${size}px ${look.theme.label.fontFamily}`
          context.fillStyle = stroke
          context.textAlign = 'center'
          const top = corners.reduce((a, b) => (b.y < a.y ? b : a))
          context.fillText(habitat, top.x, top.y - 56)
        }
      }
    }
    return () => {
      const renderer = new CanvasGraphRenderer()
      renderer.addLayer(outlines)
      return renderer
    }
  }, [look])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'habitat',
          appearance: ({ id }: { id: string | number }) => {
            const { fill, stroke } = look.tones[habitats[habitatOf[id]].tone]
            return {
              node: { fill: stroke, stroke: fill, strokeWidth: 2, radius: 14 },
              label: { backgroundFill: fill }
            }
          }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Outline"
          options={[
            { value: 'soft', label: 'Soft' },
            { value: 'box', label: 'Box' }
          ]}
          value={shape}
          onChange={(next) => {
            currentShape.current = next
            setShape(next)
            view.current?.render()
          }}
        />
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Who eats whom in the forest, on the shore and in the sea"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        onReady={(ready) => {
          // Leave room for the outlines and their names.
          const [x, y] = wide ? [365, 215] : [200, 400]
          const room = { minX: -x, maxX: x, minY: -y, maxY: y - 20 }
          ready.getEngine()?.zoomToRectangle(room, { padding: 4 })
        }}
      />
    </>
  )
}
