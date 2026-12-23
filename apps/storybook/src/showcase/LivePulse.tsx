import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type GraphLayerContext
} from '@graphspotlight/renderer'
import { useLook } from './look'

const sensors: [id: string, x: number, y: number, event: string][] = [
  ['Hub', 0, 0, 'The hub checked all sensors'],
  ['Front door', -210, -110, 'Front door opened'],
  ['Doorbell', -260, 30, 'Someone rang the bell'],
  ['Hallway', -110, 130, 'Movement in the hallway'],
  ['Kitchen', 70, 150, 'Kitchen light switched on'],
  ['Garage', 240, 70, 'Garage door closed'],
  ['Garden', 230, -90, 'Movement in the garden'],
  ['Bedroom', 20, -150, 'Bedroom window opened']
]
// A phone shows the home upright.
const upright = window.innerWidth < 600
const graph = {
  nodes: sensors.map(([id, x, y]) => ({
    id,
    label: id,
    position: upright ? { x: y, y: x } : { x, y }
  })),
  edges: sensors.slice(1).map(([id]) => ({
    id: id + ' to hub',
    source: id,
    target: 'Hub',
    directed: false
  }))
}
const eventOf = new Map(sensors.map(([id, , , event]) => [id, event]))
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const styles = (look: ReturnType<typeof useLook>) => ({
  nodes: [
    {
      id: 'sensor',
      appearance: ({ id }: { id: string | number }) => ({
        node:
          id === 'Hub'
            ? { ...look.tones.violet, radius: 34 }
            : { ...look.tones.teal, radius: 24 }
      })
    }
  ]
})

/** Rings that grow out of a node and fade. They let the pointer through. */
function createPulses() {
  let root: HTMLElement | undefined
  let latest: GraphLayerContext | undefined
  const place = (ring: HTMLElement) => {
    const node = latest?.snapshot.nodes.find(({ id }) => id === ring.dataset.on)
    if (!node || !latest) return
    const { x, y } = latest.worldToScreen(node.position)
    const size = node.radius * 2 * latest.viewport.zoom
    ring.style.width = ring.style.height = size + 'px'
    ring.style.translate = `${x - size / 2}px ${y - size / 2}px`
  }
  return {
    layer: {
      id: 'pulses',
      type: 'html' as const,
      input: 'pass-through' as const,
      mount(element: HTMLElement) {
        root = element
      },
      update(element: HTMLElement, context: GraphLayerContext) {
        latest = context
        for (const ring of element.children) place(ring as HTMLElement)
      }
    },
    pulse(on: string, color: string) {
      for (const delay of calm() ? [0] : [0, 350, 700]) {
        const ring = document.createElement('div')
        ring.dataset.on = on
        ring.style.cssText = `position:absolute;box-sizing:border-box;border:4px solid ${color};border-radius:50%;opacity:0`
        root?.append(ring)
        place(ring)
        ring.animate(
          calm()
            ? { opacity: [1, 0], scale: [1.35, 1.35] }
            : { opacity: [0.9, 0], scale: [1, 2.8] },
          { duration: 1500, delay, easing: 'ease-out' }
        ).onfinish = () => ring.remove()
      }
    }
  }
}

export function LivePulse() {
  const look = useLook()
  const [live, setLive] = useState(true)
  const [message, setMessage] = useState('Waiting for the first message.')
  const pulses = useRef<ReturnType<typeof createPulses>>()
  const rendererFactory = useCallback(() => {
    const renderer = new CanvasGraphRenderer()
    pulses.current = createPulses()
    renderer.addLayer(pulses.current.layer)
    return renderer
  }, [])

  const styleRules = useMemo(() => styles(look), [look])
  const color = look.tones.teal.stroke
  const receive = useCallback(
    (id: string) => {
      pulses.current?.pulse(id, color)
      setMessage(eventOf.get(id)!)
    },
    [color]
  )
  useEffect(() => {
    if (!live) return
    let turn = 0
    const next = () => receive(sensors[1 + ((turn++ * 3) % 7)][0])
    const start = setTimeout(next, 400)
    const timer = setInterval(next, 2400)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
    }
  }, [live, receive])

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={live}
            onChange={(event) => setLive(event.target.checked)}
          />
          Receive live messages
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Sensors in a smart home"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 48, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => receive(String(nodeId))}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
