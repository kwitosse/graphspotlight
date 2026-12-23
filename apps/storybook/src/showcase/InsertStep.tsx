import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphId,
  type Point
} from '@graphspotlight/core'
import {
  attachNodePalette,
  bindHistoryKeys,
  createEditHistory,
  planEdgeSplit
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'
import { useLook } from './look'

// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const step = (label: string, x: number, y: number) => ({
  id: label,
  label,
  position: tall ? { x: y, y: x } : { x, y },
  attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 112, height: 46 } }
})
const recipe = {
  nodes: [
    step('Mix dough', -380, -50),
    step('Shape loaf', -100, -50),
    step('Bake', 180, -50),
    step('Serve', 400, 30),
    step('Chop herbs', -240, 110),
    step('Whip butter', 60, 110)
  ],
  edges: [
    ['Mix dough', 'Shape loaf'],
    ['Shape loaf', 'Bake'],
    ['Bake', 'Serve'],
    ['Chop herbs', 'Whip butter'],
    ['Whip butter', 'Serve']
  ].map(([source, target]) => ({ id: source + target, source, target }))
}

export function InsertStep() {
  const look = useLook()
  const palette = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(recipe)
    return { store, history: createEditHistory(store) }
  })
  const [message, setMessage] = useState('Dough should rest before shaping.')

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: () => ({ minX: -56, minY: -23, maxX: 56, maxY: 23 }),
          draw(context, { node }) {
            context.font = '600 15px Inter, system-ui, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillStyle = look.theme.label.fill
            context.fillText(node.label ?? '', 0, 1)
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
        edge: { ...look.theme.edge, strokeWidth: 2.5 },
        label: { visible: false }
      },
      interactionStyles: look.interactionStyles,
      styleRules: {
        nodes: [
          {
            id: 'added',
            when: ({ id }) => !recipe.nodes.some((node) => node.id === id),
            appearance: { node: look.tones.amber }
          }
        ]
      }
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.5 })
    const detachInput = attachGraphInput(container, engine, renderer)
    const detachKeys = bindHistoryKeys(container, history, () =>
      setMessage('Took back the last change.')
    )

    const connectionAt = (point: Point): GraphId | null => {
      const hit = engine.pick(point)
      return hit?.type === 'edge' ? hit.edgeId : null
    }
    // Light up the connection below the dragged step.
    const highlight = (event: PointerEvent) => {
      const box = container.getBoundingClientRect()
      const at = { x: event.clientX - box.left, y: event.clientY - box.top }
      if (event.buttons)
        engine.setInteractionState({ hoveredEdgeId: connectionAt(at) })
    }
    document.addEventListener('pointermove', highlight)

    let edgeId: GraphId | null = null
    const detachPalette = attachNodePalette(palette.current!, {
      engine,
      container,
      createNode(label, position) {
        edgeId = connectionAt(worldToScreen(engine.getViewport(), position))
        return { ...step(label, 0, 0), position }
      },
      onAdd(id) {
        const { label, position, attributes } = store.getNode(id)!
        store.removeNode(id)
        engine.setInteractionState({})
        const edge = edgeId === null ? undefined : store.getEdge(edgeId)
        if (!edge) return setMessage('Drop it right on a line.')
        const split = planEdgeSplit(store, {
          edgeId: edge.id,
          node: { id, label, position: position!, attributes },
          upstream: { id: edge.id + ' before ' + id },
          downstream: { id: edge.id + ' after ' + id }
        })
        if (!split.ok) return setMessage(split.message)
        history.commitEdgeSplit(split.plan)
        setMessage(
          `${label} now sits between ${edge.source} and ${edge.target}.`
        )
      }
    })
    return () => {
      detachPalette()
      document.removeEventListener('pointermove', highlight)
      detachKeys()
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  return (
    <>
      <div ref={palette} className="toolbar">
        <span>Drag onto a line</span>
        <button type="button" data-graphora-palette-item="Let it rest">
          Let it rest
        </button>
        <button type="button" data-graphora-palette-item="Taste">
          Taste
        </button>
      </div>
      <div
        ref={host}
        className="surface"
        role="group"
        aria-label="Steps for baking bread"
        tabIndex={0}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
