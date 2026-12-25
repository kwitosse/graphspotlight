import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import {
  bindHistoryKeys,
  createEditHistory,
  planNodeArrangement
} from '@graphspotlight/editing'
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

const size = { width: 118, height: 50 }
const card = (label: string, x: number, y: number) => ({
  id: label,
  label,
  position: { x, y },
  attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size }
})
const board = {
  nodes: [
    card('Order', -350, -8),
    card('Payment', -196, 44),
    card('Packing', 16, -46),
    card('Courier', 152, 26),
    card('Delivery', 350, -30),
    card('Refund', -110, 178),
    card('Return', 206, 178)
  ],
  edges: [
    ['Order', 'Payment'],
    ['Payment', 'Packing'],
    ['Packing', 'Courier'],
    ['Courier', 'Delivery'],
    ['Delivery', 'Return'],
    ['Return', 'Refund'],
    ['Refund', 'Payment']
  ].map(([source, target]) => ({ id: source + target, source, target }))
}
const mainRow = ['Order', 'Payment', 'Packing', 'Courier', 'Delivery']

const commands = [
  {
    label: 'Align left',
    axis: 'x',
    align: 'start',
    icon: 'M3 2v16M6 5h11v4H6zM6 12h7v4H6z'
  },
  {
    label: 'Align middle',
    axis: 'y',
    align: 'center',
    icon: 'M2 10h16M4 4h4v12H4zM12 6h4v8h-4z'
  },
  {
    label: 'Space evenly across',
    axis: 'x',
    icon: 'M2 2v16M18 2v16M7.5 5h5v10h-5z'
  },
  {
    label: 'Space evenly down',
    axis: 'y',
    icon: 'M2 2h16M2 18h16M5 7.5h10v5H5z'
  }
] as const

export function AlignCards() {
  const look = useLook()
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<GraphEngine>()
  const [{ store, history }] = useState(() => {
    const store = createGraphStore(board)
    return { store, history: createEditHistory(store) }
  })
  const [selected, setSelected] =
    useState<readonly (string | number)[]>(mainRow)

  useEffect(() => {
    const container = host.current!
    const renderer = new CanvasGraphRenderer({
      visuals: {
        node: () => ({
          bounds: () => ({ minX: -59, minY: -25, maxX: 59, maxY: 25 }),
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
        node: { ...look.theme.node, ...look.tones.blue, shape: 'rounded-rect' },
        label: { visible: false }
      },
      interactionStyles: look.interactionStyles,
      interaction: { selectedNodeIds: mainRow }
    })
    engine.mount(container)
    engine.fitToView({ padding: 24, extent: 'rendered', maxZoom: 1.5 })
    editor.current = engine
    let drag: ReturnType<typeof history.begin> | undefined
    const detachInput = attachGraphInput(container, engine, renderer, {
      policy: { modifiedClickSelection: 'toggle', dragSelectedNodes: true },
      onSelectionChange: ({ selectedNodeIds }) => setSelected(selectedNodeIds),
      onDragStart: ({ nodeId, group }) => {
        const nodeIds = group?.members.map(({ id }) => id) ?? [nodeId]
        drag = history.begin('Move', { nodeIds })
      },
      onDragEnd: () => drag?.end()
    })
    const detachKeys = bindHistoryKeys(container, history)
    return () => {
      detachKeys()
      detachInput()
      engine.destroy()
    }
  }, [look, store, history])

  function arrange({ axis, ...command }: (typeof commands)[number]) {
    const plan = planNodeArrangement(
      editor.current!,
      'align' in command
        ? {
            kind: 'align',
            axis,
            align: command.align,
            anchorId: selected[0],
            nodeIds: selected
          }
        : { kind: 'distribute', axis, nodeIds: selected }
    )
    if (plan.ok) history.commitNodeArrangement(plan.plan)
    host.current!.focus({ preventScroll: true })
  }

  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Arrange">
        {commands.map((command) => (
          <button
            key={command.label}
            type="button"
            aria-label={command.label}
            title={command.label}
            disabled={selected.length < ('align' in command ? 2 : 3)}
            onClick={() => arrange(command)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path
                d={command.icon}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </button>
        ))}
        <span className="value">
          {selected.length === 1 ? '1 card' : selected.length + ' cards'}{' '}
          selected
        </span>
      </div>
      <div
        ref={host}
        className="surface"
        role="group"
        aria-label="Order process"
        tabIndex={0}
      />
    </>
  )
}
