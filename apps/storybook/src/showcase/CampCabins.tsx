import { useMemo, useState } from 'react'
import type { GraphId, Point } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

// Cabins stand side by side, or one below the other on a phone.
const wide = window.innerWidth > 700
const place = (offset: number) =>
  wide ? { x: offset * 270, y: 0 } : { x: 0, y: offset * 240 }
const cabins: Record<string, { tone: Tone; at: Point }> = {
  Birch: { tone: 'blue', at: place(-1) },
  Maple: { tone: 'violet', at: place(0) },
  Willow: { tone: 'teal', at: place(1) }
}

// Best friends. In this order they end up next to each other in a cabin.
const friends = [
  ['Mia', 'Noah'],
  ['Lea', 'Tom'],
  ['Aisha', 'Omar'],
  ['Emma', 'Paul'],
  ['Zoe', 'Finn'],
  ['Nina', 'Luca'],
  ['Clara', 'Ben']
]
const children: Record<string, string> = {
  Birch: 'Mia, Noah, Lea, Emma, Paul',
  Maple: 'Tom, Aisha, Zoe, Finn',
  Willow: 'Omar, Nina, Luca, Clara, Ben'
}
const firstPlan = Object.fromEntries(
  Object.entries(children).flatMap(([cabin, names]) =>
    names.split(', ').map((name) => [name, cabin])
  )
)

/** The children of a cabin share the circle around it evenly. */
function arrange(plan: Record<string, string>) {
  return {
    nodes: Object.entries(cabins).flatMap(([cabin, { at }]) => {
      const inside = friends.flat().filter((child) => plan[child] === cabin)
      return [
        { id: cabin, label: cabin, position: at },
        ...inside.map((child, index) => {
          // Keep the spot below the group free for its name.
          const turn = wide || inside.length % 2 === 0 ? 0.375 : 0.25
          const angle = (index / inside.length - turn) * Math.PI * 2
          const position = {
            x: at.x + Math.cos(angle) * (wide ? 100 : 185),
            y: at.y + Math.sin(angle) * (wide ? 100 : 82)
          }
          return { id: child, label: child, position }
        })
      ]
    }),
    edges: friends.map(([source, target]) => ({
      id: source + ' and ' + target,
      source,
      target,
      directed: false
    }))
  }
}

export function CampCabins() {
  const look = useLook()
  const [plan, setPlan] = useState(firstPlan)
  // A new plan gives a new graph, so every dropped child gets its own place.
  const graph = useMemo(() => arrange(plan), [plan])

  function drop(child: string, { x, y }: Point) {
    if (!(child in plan)) return setPlan({ ...plan })
    const distance = ({ at }: { at: Point }) => Math.hypot(at.x - x, at.y - y)
    const [[nearest]] = Object.entries(cabins).sort(
      ([, a], [, b]) => distance(a) - distance(b)
    )
    setPlan({ ...plan, [child]: nearest })
  }

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'child',
          when: ({ id }: { id: GraphId }) => id in plan,
          appearance: ({ id }: { id: GraphId }) => ({
            node: { ...look.tones[cabins[plan[id]].tone], radius: 20 }
          })
        },
        {
          id: 'cabin',
          when: ({ id }: { id: GraphId }) => id in cabins,
          appearance: ({ id }: { id: GraphId }) => {
            const { fill } = look.tones[cabins[id].tone]
            return { node: { fill, stroke: fill, radius: wide ? 46 : 28 } }
          }
        }
      ],
      edges: [
        {
          id: 'apart',
          when: ({ source, target }: { source: GraphId; target: GraphId }) =>
            plan[source] !== plan[target],
          appearance: {
            edge: {
              stroke: look.tones.red.stroke,
              strokeWidth: 2.5,
              strokeDash: [7, 5]
            }
          }
        }
      ]
    }),
    [look, plan]
  )

  const apart = friends.filter(([one, two]) => plan[one] !== plan[two])
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Children in three cabins"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        onNodeDragEnd={({ nodeId, position }) => drop(String(nodeId), position)}
      />
      <p className="status" role="status">
        {apart.length
          ? `Friends still apart: ${apart.map((pair) => pair.join(' and ')).join(', ')}.`
          : 'All friends share a cabin.'}
      </p>
    </>
  )
}
