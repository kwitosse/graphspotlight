import { useMemo, useRef, useState } from 'react'
import {
  createHierarchicalLayout,
  findLayoutRuleConflicts,
  type LayoutRuleConflict
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import type { GraphEngine } from '@graphspotlight/engine'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const usualWay = ['Order', 'Check', 'Pay', 'Pack', 'Ship', 'Delivered']
const endings = ['Delivered', 'Cancelled', 'Refunded']
const steps: Record<string, string[]> = {
  Order: ['Gift card', 'Check'],
  'Gift card': ['Pay'],
  Check: ['Cancelled', 'Pay', 'Ask customer'],
  'Ask customer': ['Check'],
  Pay: ['Reminder', 'Pack'],
  Reminder: ['Pay', 'Cancelled'],
  Pack: ['Restock', 'Ship'],
  Restock: ['Refunded'],
  Ship: ['Delivered', 'Lost'],
  Lost: ['Refunded']
}
const graph = {
  nodes: [...new Set(Object.entries(steps).flat(2))].map((id) => card(id, {})),
  edges: Object.entries(steps).flatMap(([source, targets]) =>
    targets.map((target) => ({
      id: `${source} to ${target}`,
      source,
      target,
      directed: true
    }))
  )
}
const rendererFactory = cardRenderer()
const narrow = window.matchMedia('(max-width: 40rem)').matches
const wholeGraph = { padding: 28, extent: 'rendered' } as const

export function LayerRules() {
  const look = useLook()
  const [straight, setStraight] = useState(true)
  const [atTheEnd, setAtTheEnd] = useState(true)
  const [inOrder, setInOrder] = useState(true)
  const [impossible, setImpossible] = useState(false)
  const [conflicts, setConflicts] = useState<readonly LayoutRuleConflict[]>([])

  const layout = useMemo(
    () =>
      createHierarchicalLayout({
        direction: narrow ? 'TB' : 'LR',
        rankSpacing: narrow ? 50 : 60,
        nodeSpacing: narrow ? 20 : 36,
        edgeRouting: 'orthogonal',
        mainPath: straight
          ? // Both ends are in the last layer, so no line leads through all.
            [...usualWay, ...(impossible ? ['Cancelled'] : [])]
          : [],
        lastLayer: atTheEnd ? endings : [],
        nodeOrder: inOrder ? [['Refunded', 'Delivered', 'Cancelled']] : []
      }),
    [straight, atTheEnd, inOrder, impossible]
  )
  // The layout may have changed since the engine was created.
  const current = useRef(layout)
  current.current = layout
  const watch = (engine: GraphEngine | null) =>
    engine?.onLifecycle('layout:completed', () => {
      const positions = engine
        .snapshot()
        .nodes.flatMap(({ id, key, position }) =>
          position ? [{ id, key, position }] : []
        )
      setConflicts(findLayoutRuleConflicts(current.current.options, positions))
    })
  const styleRules = useMemo(
    () => ({
      nodes: [
        { id: 'step', appearance: cardStyle(look.tones.gray) },
        {
          id: 'usual',
          when: ({ id }: { id: string | number }) =>
            usualWay.includes(String(id)),
          appearance: cardStyle(look.tones.teal)
        },
        {
          id: 'ending',
          when: ({ id }: { id: string | number }) =>
            endings.includes(String(id)) && id !== 'Delivered',
          appearance: cardStyle(look.tones.amber)
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={straight}
            onChange={(event) => setStraight(event.target.checked)}
          />
          Usual way straight
        </label>
        <label>
          <input
            type="checkbox"
            checked={atTheEnd}
            onChange={(event) => setAtTheEnd(event.target.checked)}
          />
          Endings in the last layer
        </label>
        <label>
          <input
            type="checkbox"
            checked={inOrder}
            onChange={(event) => setInOrder(event.target.checked)}
          />
          Refunded first
        </label>
        <label>
          <input
            type="checkbox"
            checked={impossible}
            onChange={(event) => setImpossible(event.target.checked)}
          />
          Cancelled on the usual way too
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Steps of an order in an online shop"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={(view) => watch(view.getEngine())}
      />
      <p className="status" role="status">
        {conflicts.map(({ message }) => message).join(' ') ||
          (straight
            ? 'The usual way is one straight line.'
            : 'The usual way bends.')}{' '}
        {atTheEnd
          ? 'Every order ends in the last layer.'
          : 'Endings come right after their last step.'}
      </p>
    </>
  )
}
