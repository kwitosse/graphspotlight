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
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const page = (label: string, x: number, y: number) => ({
  id: label,
  label,
  position: tall ? { x: y * 1.25, y: x * 0.6 } : { x, y },
  attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 116, height: 44 } }
})
const site = {
  nodes: [
    page('Home', 0, -130),
    page('Shop', -270, 0),
    page('Stories', 70, 0),
    page('About us', 340, 0),
    page('Bikes', -405, 130),
    page('Untitled page', -270, 130),
    page('Service', -135, 130),
    page('Tours', 0, 130),
    page('Repairs', 135, 130),
    page('Team', 270, 130),
    page('Contact', 405, 130)
  ],
  edges: [
    ['Home', 'Shop', 'Stories', 'About us'],
    ['Shop', 'Bikes', 'Untitled page', 'Service'],
    ['Stories', 'Tours', 'Repairs'],
    ['About us', 'Team', 'Contact']
  ].flatMap(([source, ...targets]) =>
    targets.map((target) => ({ id: target, source, target }))
  )
}

export function RenamePages() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(site)
    return { store, history: createEditHistory(store) }
  })
  const [message, setMessage] = useState('One page still needs a name.')

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: () => ({ minX: -58, minY: -22, maxX: 58, maxY: 22 }),
          draw(context, { node }) {
            context.font = '600 14px Inter, system-ui, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillStyle = look.theme.label.fill
            context.fillText(node.label ?? '', 0, 1, 104)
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
      styleRules: {
        nodes: [
          {
            id: 'unnamed',
            when: ({ label }) => !label || label.startsWith('Untitled'),
            appearance: { node: look.tones.amber }
          }
        ],
        edges: [
          {
            id: 'menu',
            appearance: {
              edge: {
                shape: tall ? 'curve-horizontal' : 'curve-vertical',
                endMarker: { shape: 'none' }
              }
            }
          }
        ]
      }
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.4 })
    const detachInput = attachGraphInput(container, engine, renderer)

    // A double click opens a text field on the label. Enter saves, Escape cancels.
    const tools = createDiagramTools({
      renderer,
      container,
      history,
      tools: { labels: true, resize: false, bends: false },
      onEdit: ({ id }) =>
        setMessage(`Renamed to “${store.getNode(id)?.label ?? 'no name'}”.`)
    })
    const extension = installGraphExtension(engine, tools)
    const detachKeys = bindHistoryKeys(container, history, () =>
      setMessage('Took back the last change.')
    )
    const renameSelected = (event: KeyboardEvent) => {
      const [id] = engine.getInteractionState().selectedNodeIds
      if (event.key === 'F2' && id !== undefined) tools.editLabel('node', id)
    }
    container.addEventListener('keydown', renameSelected)
    return () => {
      container.removeEventListener('keydown', renameSelected)
      detachKeys()
      extension.dispose()
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  return (
    <>
      <div
        ref={host}
        className="surface"
        role="group"
        aria-label="Pages of a bike shop website"
        tabIndex={0}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
