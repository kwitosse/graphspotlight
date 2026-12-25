import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import {
  bindHistoryKeys,
  createDiagramTools,
  createEditHistory
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, type RenderNode } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const grid = 20 // Half a meter on the plan.
const area = ({ width, height }: { width: number; height: number }) =>
  (width / 40) * (height / 40) + ' m²'

// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const stand = (
  label: string,
  tone: Tone,
  x: number,
  y: number,
  width: number,
  height: number
) => ({
  id: label,
  label,
  data: tone,
  position: tall ? { x: y, y: x } : { x, y },
  attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height } }
})
const plan = {
  nodes: [
    stand('Coffee', 'amber', -270, -110, 140, 100),
    stand('Bakery', 'amber', -270, 90, 140, 140),
    stand('Stage', 'violet', 0, -100, 200, 120),
    stand('Flowers', 'teal', 0, 100, 160, 120),
    stand('Ceramics', 'blue', 270, -110, 140, 100),
    stand('Books', 'blue', 270, 90, 180, 140)
  ],
  edges: []
}

export function FloorPlan() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(plan)
    return { store, history: createEditHistory(store) }
  })

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: ({ size: { width, height } }: RenderNode) => ({
            minX: -width / 2,
            minY: -height / 2,
            maxX: width / 2,
            maxY: height / 2
          }),
          draw(context, { node }) {
            context.textAlign = 'center'
            context.fillStyle = look.theme.label.fill
            context.font = '600 15px Inter, system-ui, sans-serif'
            context.fillText(node.label ?? '', 0, -3)
            context.font = '13px Inter, system-ui, sans-serif'
            context.fillText(area(node.size), 0, 17)
          },
          hitTest: () => false
        })
      }
    })
    const engine = createGraphEngine({
      store,
      renderer,
      theme: {
        ...look.theme,
        node: { ...look.theme.node, shape: 'rounded-rect' },
        label: { visible: false }
      },
      interactionStyles: look.interactionStyles,
      interaction: { selectedNodeIds: ['Stage'] },
      styleRules: {
        nodes: (['amber', 'violet', 'teal', 'blue'] as const).map((tone) => ({
          id: tone,
          when: ({ data }: { data?: unknown }) => data === tone,
          appearance: { node: look.tones[tone] }
        }))
      }
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.5 })
    let drag: ReturnType<typeof history.begin> | undefined
    const detachInput = attachGraphInput(container, engine, renderer, {
      onDragStart: ({ nodeId }) =>
        (drag = history.begin('Move', { nodeIds: [nodeId] })),
      onDragEnd: () => drag?.end()
    })
    const tools = installGraphExtension(
      engine,
      createDiagramTools({
        renderer,
        container,
        history,
        tools: { labels: false, bends: false },
        rectangles: { minWidth: 100, minHeight: 60, maxWidth: 400 },
        grid: () => grid,
        touchHitRadius: 22
      })
    )
    const detachKeys = bindHistoryKeys(container, history)
    return () => {
      detachKeys()
      tools.dispose()
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  return (
    <div
      ref={host}
      className="surface"
      role="group"
      aria-label="Market hall floor plan"
      tabIndex={0}
    />
  )
}
