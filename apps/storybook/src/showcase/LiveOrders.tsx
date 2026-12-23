import { useMemo, useState } from 'react'
import { createRawGraphFromRecords } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

/** What a delivery service stores: who brings which order, and when. */
const orders = [
  { guest: 'Mia', kitchen: 'Pizzeria', rider: 'Tom', pickup: 5, done: 25 },
  { guest: 'Noah', kitchen: 'Sushi bar', rider: 'Lena', pickup: 0, done: 20 },
  { guest: 'Emil', kitchen: 'Pizzeria', rider: 'Tom', pickup: 10, done: 35 },
  {
    guest: 'Clara',
    kitchen: 'Curry house',
    rider: 'Ravi',
    pickup: 25,
    done: 45
  },
  { guest: 'Jonas', kitchen: 'Sushi bar', rider: 'Lena', pickup: 30, done: 50 },
  {
    guest: 'Ella',
    kitchen: 'Curry house',
    rider: 'Ravi',
    pickup: 35,
    done: 60
  },
  { guest: 'Paul', kitchen: 'Pizzeria', rider: 'Tom', pickup: 45, done: 60 }
]
const places: Record<string, readonly [number, number]> = {
  Tom: [-300, -120],
  Lena: [-300, 10],
  Ravi: [-300, 140],
  Mia: [-30, -180],
  Emil: [70, -125],
  Paul: [-30, -70],
  Noah: [70, -15],
  Jonas: [-30, 40],
  Clara: [70, 95],
  Ella: [-30, 150],
  Pizzeria: [330, -120],
  'Sushi bar': [330, 10],
  'Curry house': [330, 140]
}
// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const kitchens = ['Pizzeria', 'Sushi bar', 'Curry house']
const riders = ['Tom', 'Lena', 'Ravi']

function graphAt(minute: number) {
  const open = orders.filter(({ done }) => minute < done && minute >= done - 35)
  return createRawGraphFromRecords({
    nodes: [...kitchens, ...riders, ...open.map(({ guest }) => guest)],
    node: {
      id: (name) => name,
      label: (name) => name,
      position(name) {
        const [x, y] = places[name]
        return tall ? { x: y, y: x } : { x, y }
      }
    },
    edges: open.flatMap(({ guest, kitchen, rider, pickup }) =>
      minute < pickup
        ? [{ id: 'cook ' + guest, from: kitchen, to: guest, riding: false }]
        : [{ id: 'ride ' + guest, from: rider, to: guest, riding: true }]
    ),
    edge: {
      id: ({ id }) => id,
      source: ({ from }) => from,
      target: ({ to }) => to,
      data: ({ riding }) => ({ riding })
    }
  })
}

export function LiveOrders() {
  const look = useLook()
  const [minute, setMinute] = useState(15)
  const graph = useMemo(() => graphAt(minute), [minute])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'kitchen',
          when: ({ id }: { id: string | number }) =>
            kitchens.includes(String(id)),
          appearance: { node: { ...look.tones.amber, radius: 26 } }
        },
        {
          id: 'rider',
          when: ({ id }: { id: string | number }) =>
            riders.includes(String(id)),
          appearance: { node: look.tones.teal }
        }
      ],
      edges: [
        {
          id: 'riding',
          when: ({ data }: { data?: { riding: boolean } }) => data!.riding,
          appearance: {
            edge: { stroke: look.tones.teal.stroke, strokeWidth: 3.5 }
          }
        },
        {
          id: 'cooking',
          when: ({ data }: { data?: { riding: boolean } }) => !data!.riding,
          appearance: { edge: { strokeDash: [6, 5] } }
        }
      ]
    }),
    [look]
  )
  const riding = graph.edges!.filter(({ data }) => data!.riding).length
  const cooking = graph.edges!.length - riding

  return (
    <>
      <div className="toolbar">
        <label>
          Time
          <input
            type="range"
            min={0}
            max={55}
            step={5}
            value={minute}
            onChange={(event) => setMinute(event.target.valueAsNumber)}
          />
          <output>19:{String(minute).padStart(2, '0')}</output>
        </label>
        <ul className="legend end">
          {(
            [
              ['Rider', 'teal'],
              ['Guest', 'blue'],
              ['Kitchen', 'amber']
            ] as const
          ).map(([name, tone]) => (
            <li key={name}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Open food orders"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        {riding} on the way, {cooking} still in the kitchen.
      </p>
    </>
  )
}
