import { useMemo, useState } from 'react'
import { createLineageLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const feeds = {
  'Web shop': 'orders',
  'Card payments': 'payments',
  'Newsletter tool': 'signups',
  orders: 'clean orders',
  payments: 'clean orders, refunds',
  signups: 'customers',
  'clean orders': 'customers, daily sales',
  refunds: 'daily sales',
  customers: 'loyal customers',
  'daily sales': 'Sales report, Stock forecast',
  'loyal customers': 'Sales report, Coupon mail'
}
const edges = Object.entries(feeds).flatMap(([source, targets]) =>
  targets
    .split(', ')
    .map((target) => ({ id: source + ' ' + target, source, target }))
)
const graph = {
  nodes: [
    ...new Set(edges.flatMap(({ source, target }) => [source, target]))
  ].map((id) => card(id, undefined)),
  edges
}

/** Everything that can be reached in one direction. */
function reach(
  from: string,
  near: 'source' | 'target',
  far: 'source' | 'target'
) {
  const found = new Set([from])
  for (const id of found)
    for (const edge of edges) if (edge[near] === id) found.add(edge[far])
  found.delete(from)
  return found
}
const tall = window.innerWidth < 700
const rendererFactory = cardRenderer()

export function DataLineage() {
  const look = useLook()
  const [focus, setFocus] = useState('customers')
  const [before, after] = useMemo(
    () => [reach(focus, 'target', 'source'), reach(focus, 'source', 'target')],
    [focus]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'side',
          appearance: ({ id }: { id: string | number }) =>
            cardStyle(
              look.tones[
                id === focus
                  ? 'amber'
                  : before.has(String(id))
                    ? 'teal'
                    : after.has(String(id))
                      ? 'blue'
                      : 'gray'
              ]
            )
        }
      ],
      edges: [
        {
          id: 'soft',
          appearance: {
            edge: {
              shape: tall
                ? ('curve-vertical' as const)
                : ('curve-horizontal' as const)
            }
          }
        }
      ]
    }),
    [look, focus, before, after]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Where the data of a table comes from and where it goes"
        graph={graph}
        layout={createLineageLayout({
          focusId: focus,
          direction: tall ? 'TB' : 'LR',
          nodeGap: tall ? 12 : 28,
          levelGap: tall ? 60 : 70
        })}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false, selection: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setFocus(String(nodeId))}
      />
      <p className="status" role="status">
        <strong>{focus}</strong> uses data from {before.size}{' '}
        {before.size === 1 ? 'place' : 'places'}. A mistake in it would reach{' '}
        {after.size} more.
      </p>
    </>
  )
}
