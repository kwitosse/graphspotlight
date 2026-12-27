import { useMemo, useRef, useState } from 'react'
import {
  createEditHistory,
  type EditHistory,
  type EditTransaction
} from '@graphspotlight/editing'
import type { GraphViewGroup } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  type HierarchicalLayoutDirection
} from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const places: Record<string, { tone: Tone; steps: string[] }> = {
  Phone: { tone: 'violet', steps: ['Call', 'Address', 'Order'] },
  Kitchen: { tone: 'amber', steps: ['Dough', 'Sauce', 'Cheese', 'Oven'] },
  Street: { tone: 'teal', steps: ['Pack', 'Ride', 'Doorbell'] }
}
const flow = [
  ['Call', 'Address'],
  ['Call', 'Order'],
  ['Order', 'Dough'],
  ['Dough', 'Sauce'],
  ['Dough', 'Cheese'],
  ['Sauce', 'Oven'],
  ['Cheese', 'Oven'],
  ['Oven', 'Pack'],
  ['Pack', 'Ride'],
  ['Address', 'Ride'],
  ['Ride', 'Doorbell']
]
const graph = {
  nodes: Object.values(places).flatMap(({ steps }) =>
    steps.map((id) => ({ id, label: id }))
  ),
  edges: flow.map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}
// One object, so that a new render does not change the input options.
const interactive = { dragGroups: true }

export function PizzaNight() {
  const look = useLook()
  const view = useRef<GraphRef>(null)
  const history = useRef<EditHistory>()
  const step = useRef<EditTransaction>()
  const [kitchen, setKitchen] = useState<HierarchicalLayoutDirection>('LR')
  const [message, setMessage] = useState('Nothing moved yet.')
  // The evening runs from top to bottom. Only the kitchen has its own way.
  const layout = useMemo(
    () =>
      createHierarchicalLayout({
        direction: 'TB',
        groupDirections: { Kitchen: kitchen },
        // Leave room for the labels.
        nodeSpacing: 90,
        rankSpacing: 90
      }),
    [kitchen]
  )
  const groups = useMemo(
    () =>
      Object.entries(places).map(([id, { tone, steps }]): GraphViewGroup => ({
        id,
        label: id,
        nodeIds: steps,
        style: { color: look.tones[tone].stroke }
      })),
    [look]
  )

  function undo() {
    const result = history.current?.undo()
    setMessage(result?.ok ? 'Moved back in one step.' : 'Nothing to undo.')
  }

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Kitchen"
          value={kitchen}
          onChange={setKitchen}
          options={[
            { value: 'LR', label: 'Left to right' },
            { value: 'TB', label: 'Top to bottom' }
          ]}
        />
        <button type="button" onClick={undo}>
          Undo
        </button>
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="A pizza order, from the call to the doorbell"
        graph={graph}
        groups={groups}
        layout={layout}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        interactive={interactive}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered', maxZoom: 1.2 }}
        onNodeDragLifecycle={({ phase, nodeId, group }) => {
          if (phase === 'started') {
            history.current ??= createEditHistory(
              view.current!.getEngine()!.store
            )
            step.current = history.current.begin('Move', {
              nodeIds: group?.members.map(({ id }) => id) ?? [nodeId]
            })
          } else {
            step.current?.end()
            setMessage(`Moved ${group?.groupId ?? nodeId}.`)
          }
        }}
      />
      <p className="status" role="status">
        {message}
      </p>
    </>
  )
}
