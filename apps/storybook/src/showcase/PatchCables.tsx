import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import {
  bindHistoryKeys,
  createEdgeEditing,
  createEditHistory,
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

const device = (
  label: string,
  x: number,
  y: number,
  inputs: number,
  outputs: number
) => ({
  id: label,
  label,
  position: { x, y },
  attributes: {
    [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 120, height: 64 },
    ports: [
      // An input takes one cable. An output can feed several devices.
      ...Array.from({ length: inputs }, (_, i) => ({
        id: 'in' + i,
        side: 'left',
        offset: (i + 1) / (inputs + 1),
        direction: 'in',
        maxConnections: 1
      })),
      ...Array.from({ length: outputs }, (_, i) => ({
        id: 'out' + i,
        side: 'right',
        offset: (i + 1) / (outputs + 1),
        direction: 'out'
      }))
    ]
  }
})
const cable = (from: string, to: string, input: string) => ({
  id: from + ' to ' + to,
  source: from,
  target: to,
  attributes: { sourcePort: 'out0', targetPort: input }
})
const stage = {
  nodes: [
    device('Singer', -285, -110, 0, 1),
    device('Guitar', -285, 44, 0, 1),
    device('Keyboard', -285, 150, 0, 1),
    device('Effects', -95, 44, 1, 1),
    device('Mixer', 95, 24, 3, 2),
    device('Speakers', 285, -60, 1, 0),
    device('Recorder', 285, 60, 1, 0)
  ],
  edges: [
    cable('Singer', 'Mixer', 'in0'),
    cable('Guitar', 'Effects', 'in0'),
    cable('Effects', 'Mixer', 'in1'),
    cable('Mixer', 'Speakers', 'in0')
  ]
}

export function PatchCables() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(stage)
    return { store, history: createEditHistory(store) }
  })
  const [message, setMessage] = useState('The keyboard is not plugged in yet.')

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: () => ({ minX: -60, minY: -32, maxX: 60, maxY: 32 }),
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
    const ports = createPortModel()
    const engine = createGraphEngine({
      store,
      renderer,
      edgeAnchors: createPortAnchorResolver(ports),
      theme: {
        ...look.theme,
        node: { ...look.theme.node, shape: 'rounded-rect' },
        edge: {
          ...look.theme.edge,
          shape: 'curve-horizontal',
          strokeWidth: 3,
          endMarker: { shape: 'none' }
        },
        label: { visible: false }
      },
      interactionStyles: look.interactionStyles
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.5 })
    const detachInput = attachGraphInput(container, engine, renderer)
    const editing = installGraphExtension(
      engine,
      createEdgeEditing({
        renderer,
        container,
        ports,
        history,
        handleRadius: 7,
        hitRadius: 14,
        touchHitRadius: 22,
        colors: {
          portFill: look.mode === 'dark' ? '#101924' : '#ffffff',
          portIn: look.tones.teal.stroke,
          portOut: look.tones.blue.stroke,
          preview: look.tones.blue.stroke
        },
        onEdit: ({ kind }) => {
          const { source, target } = store.getEdges().at(-1)!
          setMessage(
            kind === 'create'
              ? `${source} now plays through the ${String(target).toLowerCase()}.`
              : 'Cable changed.'
          )
        },
        onCancel: ({ reason, rejection }) => {
          if (reason === 'invalid-target')
            setMessage(
              rejection === 'capacity'
                ? 'That input is taken. Pick a free one.'
                : 'Those two do not fit. Connect an output to an input.'
            )
        }
      })
    )
    const detachKeys = bindHistoryKeys(container, history, () =>
      setMessage('Took back the last change.')
    )
    return () => {
      detachKeys()
      editing.dispose()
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
        aria-label="Stage equipment and cables"
        tabIndex={0}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
