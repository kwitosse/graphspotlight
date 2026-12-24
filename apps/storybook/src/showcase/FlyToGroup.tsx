import { useMemo, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { fitWorldRectangle } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const teams = {
  Search: {
    tone: 'blue',
    at: [-330, -70],
    services: 'Search page, Query API, Ranking, Index, Crawler'
  },
  Sales: {
    tone: 'violet',
    at: [0, 70],
    services: 'Cart, Orders, Payments, Invoices, Fraud check'
  },
  Stock: {
    tone: 'teal',
    at: [330, -70],
    services: 'Warehouse, Shipping, Tracking, Returns, Inventory'
  }
} as const satisfies Record<
  string,
  { tone: Tone; at: readonly number[]; services: string }
>
type Team = keyof typeof teams
type Focus = Team | 'All'

const between =
  'Ranking>Cart, Orders>Inventory, Returns>Payments, Query API>Inventory'
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.55, 3.6] : [1, 1]
const graph = {
  nodes: Object.entries(teams).flatMap(([team, { at, services }]) =>
    services.split(', ').map((id, index, all) => {
      const angle = (index / all.length) * 2 * Math.PI - Math.PI / 2
      return {
        id,
        label: id,
        position: {
          x: at[0] * wide + 105 * Math.cos(angle),
          y: at[1] * tall + 90 * Math.sin(angle) * (tall > 1 ? -1.9 : 1)
        },
        attributes: { team }
      }
    })
  ),
  edges: [
    ...Object.values(teams).flatMap(({ services }) => {
      const names = services.split(', ')
      return names.map(
        (name, index) => name + '>' + names[(index + 1) % names.length]
      )
    }),
    ...between.split(', ')
  ].map((id) => {
    const [source, target] = id.split('>')
    return { id, source, target }
  })
}

export function FlyToGroup() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [focus, setFocus] = useState<Focus>('All')
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(teams).map(([team, { tone }]) => ({
        id: team,
        when: ({ attributes }: { attributes: { team?: unknown } }) =>
          attributes.team === team,
        appearance: { node: look.tones[tone] }
      }))
    }),
    [look]
  )

  function flyTo(next: Focus) {
    setFocus(next)
    const engine = view?.getEngine()
    if (!engine) return
    const spots = graph.nodes
      .filter(({ attributes }) => next === 'All' || attributes.team === next)
      .map(({ position }) => position)
    const xs = spots.map(({ x }) => x)
    const ys = spots.map(({ y }) => y)
    const target = fitWorldRectangle(
      engine.getViewport(),
      {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys)
      },
      { padding: 80 }
    )
    engine.animateViewport(target, { durationMs: 700 })
  }

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Show"
          options={(['All', 'Search', 'Sales', 'Stock'] as const).map(
            (value) => ({ value, label: value })
          )}
          value={focus}
          onChange={flyTo}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Services of an online shop"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={setView}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
    </>
  )
}
