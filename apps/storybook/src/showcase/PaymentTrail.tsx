import { useMemo, useState } from 'react'
import { findPaths, type FindPathsOptions } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

interface Payment {
  readonly day: number
  readonly amount: number
}

const accounts = {
  'Stolen card': [-300, 0],
  Kim: [-110, -105],
  Lou: [-110, 105],
  Noa: [90, -60],
  Max: [90, 125],
  'Cash desk': [290, 0]
} as const
// Invented payments: from, to, day of the week and euros.
const payments = [
  ['Stolen card', 'Kim', 1, 900],
  ['Kim', 'Noa', 0, 50],
  ['Kim', 'Noa', 2, 880],
  ['Noa', 'Cash desk', 3, 860],
  ['Noa', 'Cash desk', 4, 40],
  ['Stolen card', 'Lou', 2, 400],
  ['Lou', 'Noa', 1, 400],
  ['Lou', 'Max', 3, 60],
  ['Max', 'Cash desk', 4, 55]
] as const
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu']
const text = ({ day, amount }: Payment) => days[day] + ' €' + amount

// Phones are tall, so the picture is stretched there.
const stretch = window.innerWidth < 700 ? { x: 0.55, y: 1.7 } : { x: 1, y: 1 }

const graph = {
  nodes: Object.entries(accounts).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x: x * stretch.x, y: y * stretch.y }
  })),
  edges: payments.map(([source, target, day, amount], index) => ({
    id: 'payment-' + index,
    source,
    target,
    label: text({ day, amount }),
    data: { day, amount }
  }))
}
const snapshot = createGraphStore<unknown, Payment>(graph).snapshot()

type Condition = NonNullable<FindPathsOptions<Payment>['canContinue']>
const inOrder: Condition = (previous, next) =>
  next.data!.day >= previous.data!.day
const conditions = {
  any: undefined,
  order: inOrder,
  // At least 90 % of the money goes on.
  amount: ((previous, next) =>
    inOrder(previous, next) &&
    next.data!.amount <= previous.data!.amount &&
    next.data!.amount >= previous.data!.amount * 0.9) satisfies Condition
}

export function MoneyTrail() {
  const look = useLook()
  const [rule, setRule] = useState<keyof typeof conditions>('order')

  const paths = useMemo(
    () =>
      findPaths(snapshot, 'Stolen card', 'Cash desk', {
        canContinue: conditions[rule]
      })!.paths,
    [rule]
  )

  const styleRules = useMemo(() => {
    const nodes = new Set(paths.flatMap(({ nodeIds }) => nodeIds))
    const edges = new Set(paths.flatMap(({ edgeIds }) => edgeIds))
    return {
      nodes: [
        {
          id: 'trail',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[
                id === 'Stolen card' || id === 'Cash desk'
                  ? 'amber'
                  : nodes.has(id)
                    ? 'blue'
                    : 'gray'
              ],
              radius: 14
            }
          })
        }
      ],
      edges: [
        {
          id: 'trail',
          appearance: ({ id }: { id: string | number }) => {
            const used = edges.has(id)
            return {
              edge: {
                stroke: look.tones[used ? 'blue' : 'gray'].stroke,
                strokeWidth: used ? 3.5 : 1.5,
                opacity: used ? 1 : 0.4,
                arrow: { end: true }
              },
              label: { fill: look.tones[used ? 'blue' : 'gray'].stroke }
            }
          }
        }
      ]
    }
  }, [look, paths])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Payments"
          options={[
            { value: 'any', label: 'In any order' },
            { value: 'order', label: 'In time order' },
            { value: 'amount', label: 'With a similar amount too' }
          ]}
          value={rule}
          onChange={setRule}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Payments from the stolen card to the cash desk"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
      <p className="status" role="status">
        <strong>
          {paths.length} {paths.length === 1 ? 'path' : 'paths'}
        </strong>{' '}
        from the stolen card to the cash desk
        {paths.length === 1 &&
          ', via ' + paths[0]!.nodeIds.slice(1, -1).join(', ')}
      </p>
    </>
  )
}
