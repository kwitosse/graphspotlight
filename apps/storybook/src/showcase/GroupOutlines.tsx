import { useEffect, useMemo, useRef, useState } from 'react'
import { createOutlineLayer, type GraphOutline } from '@graphspotlight/engine'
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

const nothing: never[] = []
/** The box around all nodes, with room for their names. */
function box(nodes: readonly { position: WorldPoint }[], room = 46) {
  const xs = nodes.map(({ position }) => position.x)
  const ys = nodes.map(({ position }) => position.y)
  const [left, top] = [Math.min(...xs) - room, Math.min(...ys) - room]
  return {
    x: left,
    y: top,
    width: Math.max(...xs) + room - left,
    height: Math.max(...ys) + room - top
  }
}

export function GroupOutlines() {
  const look = useLook()
  const [shape, setShape] = useState<'soft' | 'box'>('soft')
  const view = useRef<GraphRef>(null)
  const outlines = useMemo(
    () =>
      Object.entries(habitats).map(([habitat, { tone, animals }]) => ({
        id: habitat,
        label: habitat,
        nodeIds: Object.keys(animals),
        style: {
          fill: look.tones[tone].fill,
          stroke: look.tones[tone].stroke,
          strokeWidth: 1.5,
          label: {
            color: look.tones[tone].stroke,
            fontSize: 17,
            fontWeight: 700
          }
        }
      })),
    [look]
  )
  // Both layers read this on every frame, so they follow a drag.
  const shown = useRef<{ soft: readonly GraphOutline[]; box: typeof outlines }>(
    { soft: [], box: [] }
  )
  shown.current = {
    soft: shape === 'soft' ? outlines : nothing,
    box: shape === 'box' ? outlines : nothing
  }
  useEffect(() => view.current?.render(), [shape, outlines])

  const rendererFactory = useMemo(() => {
    const boxes: CanvasGraphLayer = {
      id: 'boxes',
      type: 'canvas',
      coordinates: 'world',
      order: 'background',
      draw(context, { snapshot, viewport }) {
        for (const { id, style } of shown.current.box) {
          const { x, y, width, height } = box(
            snapshot.nodes.filter((node) => habitatOf[node.id] === id)
          )
          context.fillStyle = style.fill
          context.fillRect(x, y, width, height)
          context.strokeStyle = style.stroke
          context.lineWidth = style.strokeWidth
          context.strokeRect(x, y, width, height)
          const size = 17 / viewport.zoom
          context.font = `700 ${size}px ${snapshot.theme.label.fontFamily}`
          context.fillStyle = style.stroke
          context.textAlign = 'center'
          context.fillText(id, x + width / 2, y - size / 2)
        }
      }
    }
    return () => {
      const renderer = new CanvasGraphRenderer()
      renderer.addLayer(
        createOutlineLayer({
          outlines: () => shown.current.soft,
          padding: 28
        })
      )
      renderer.addLayer(boxes)
      return renderer
    }
  }, [])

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
          onChange={setShape}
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
