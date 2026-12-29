import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import {
  bindHistoryKeys,
  createDiagramTools,
  createEditHistory,
  createHandleKeys,
  createPortAnchorResolver,
  createPortModel
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

const step = (label: string, x: number, y: number) => ({
  id: label,
  label,
  position: { x, y },
  attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 120, height: 60 } }
})
const process = {
  nodes: [
    step('Order', -240, 0),
    step('Payment', 0, -90),
    step('Invoice', 0, 90),
    step('Shipping', 240, 0)
  ],
  edges: [
    { id: 'pay', source: 'Order', target: 'Payment', directed: true },
    { id: 'bill', source: 'Order', target: 'Invoice', directed: true },
    { id: 'ship', source: 'Payment', target: 'Shipping', directed: true }
  ]
}

// Lines keep right angles, also after a node has moved.
const ports = createPortModel({ rightAngles: true })

export function MoveLines() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(process)
    return { store, history: createEditHistory(store) }
  })

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      store,
      renderer,
      edgeAnchors: createPortAnchorResolver(ports),
      theme: {
        ...look.theme,
        node: { ...look.theme.node, shape: 'rounded-rect' },
        label: { ...look.theme.label, placement: 'inside' }
      },
      interactionStyles: look.interactionStyles,
      interaction: { selectedEdgeIds: ['pay'] }
    })
    engine.mount(container)
    engine.fitToView({ padding: 40, extent: 'rendered', maxZoom: 1.5 })
    const detachInput = attachGraphInput(container, engine, renderer)
    const detachList = attachGraphItemList(container, engine, {
      onSelectionChange: (selection) => engine.setInteractionState(selection)
    })
    const tools = createDiagramTools({
      renderer,
      container,
      history,
      ports,
      tools: { resize: false }
    })
    const extensions = [tools, createHandleKeys({ container, tools })].map(
      (extension) => installGraphExtension(engine, extension)
    )
    const detachKeys = bindHistoryKeys(container, history)
    return () => {
      detachKeys()
      for (const extension of extensions.reverse()) extension.dispose()
      detachList()
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  return (
    <div
      ref={host}
      className="surface"
      role="group"
      aria-label="Order process"
      tabIndex={0}
    />
  )
}
