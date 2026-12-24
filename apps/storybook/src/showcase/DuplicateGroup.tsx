import { useEffect, useRef, useState } from 'react'
import { createGraphStore } from '@graphspotlight/core'
import {
  copySubgraph,
  createEditHistory,
  planPasteSubgraph,
  type SubgraphClipboard
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const device = (id: string, label: string, x: number, y: number) => ({
  id,
  label,
  position: tall ? { x: y, y: x } : { x, y }
})
const link = (source: string, target: string) => ({
  id: source + '-' + target,
  source,
  target,
  directed: false
})
const network = {
  nodes: [
    device('internet', 'Internet', -20, -200),
    device('router', 'Router', -20, -100),
    device('switch', 'Office switch', -240, -10),
    device('ana', 'Ana’s laptop', -370, 100),
    device('printer', 'Printer', -240, 155),
    device('phone', 'Desk phone', -120, 100),
    device('camera', 'Door camera', 140, -190),
    device('storage', 'Storage', 190, -90)
  ],
  edges: [
    link('internet', 'router'),
    link('router', 'switch'),
    link('switch', 'ana'),
    link('switch', 'printer'),
    link('switch', 'phone'),
    link('router', 'camera'),
    link('router', 'storage')
  ]
}
const office = ['switch', 'ana', 'printer', 'phone']

export function DuplicateGroup() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState(
    'The office switch and its devices are selected.'
  )
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(network)
    return { store, history: createEditHistory(store) }
  })
  const actions = useRef({ duplicate() {}, undo() {} })

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      store,
      renderer,
      theme: look.theme,
      interactionStyles: look.interactionStyles,
      interaction: { selectedNodeIds: office }
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.4 })
    const detachInput = attachGraphInput(container, engine, renderer, {
      policy: { modifiedClickSelection: 'toggle', dragSelectedNodes: true }
    })

    let clipboard: SubgraphClipboard | undefined
    let pasted = 0
    function copy() {
      const { selectedNodeIds } = engine.getInteractionState()
      const result = copySubgraph(store, selectedNodeIds)
      if (!result.ok) return setMessage('Select something to copy first.')
      clipboard = result.clipboard
      pasted = 0
      setMessage(`Copied ${clipboard.nodes.length} devices with their cables.`)
    }
    function paste() {
      if (!clipboard) return
      pasted += 1
      const plan = planPasteSubgraph(store, clipboard, {
        offset: tall
          ? { x: 60 * pasted, y: 400 * pasted }
          : { x: 400 * pasted, y: 60 * pasted }
      })
      history.apply('Paste', plan.operations)
      engine.setInteractionState({
        selectedNodeIds: [...plan.nodeIds.values()]
      })
      engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.4 })
      setMessage('Pasted the whole group. Drag it where you need it.')
    }
    function undo() {
      const result = history.undo()
      setMessage(result.ok ? 'Took back the last paste.' : 'Nothing to undo.')
    }
    actions.current = {
      duplicate() {
        copy()
        paste()
      },
      undo
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!event.ctrlKey && !event.metaKey) return
      const action = { c: copy, v: paste, z: undo }[event.key]
      if (!action) return
      event.preventDefault()
      action()
    }
    container.addEventListener('keydown', onKeyDown)
    return () => {
      container.removeEventListener('keydown', onKeyDown)
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => actions.current.duplicate()}>
          Duplicate
        </button>
        <button type="button" onClick={() => actions.current.undo()}>
          Undo
        </button>
      </div>
      <div
        ref={host}
        className="surface"
        role="group"
        aria-label="Office network"
        tabIndex={0}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
