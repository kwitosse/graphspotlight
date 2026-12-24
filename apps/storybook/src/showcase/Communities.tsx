import { useMemo, useState } from 'react'
import { detectCommunities } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const dishes = [
  'Tomato Basil Mozzarella',
  'Tomato Garlic Olives Basil',
  'Basil Parmesan Garlic',
  'Mozzarella Parmesan Tomato',
  'Rice Nori Salmon',
  'Rice Ginger Soy Sesame',
  'Soy Ginger Salmon',
  'Nori Sesame Soy Rice',
  'Corn Beans Chili',
  'Avocado Lime Chili Corn',
  'Beans Avocado Coriander',
  'Lime Coriander Chili Corn',
  // Three dishes that borrow from another kitchen.
  'Avocado Rice',
  'Garlic Ginger',
  'Tomato Chili'
].map((dish) => dish.split(' '))

const pairs = new Set(
  dishes.flatMap((dish) =>
    dish.flatMap((a, i) => dish.slice(i + 1).map((b) => [a, b].sort().join()))
  )
)
const edges = [...pairs].map((pair) => {
  const [source, target] = pair.split(',')
  return { id: pair, source, target, directed: false }
})
const ingredients = [...new Set(dishes.flat())].map((id) => ({ id, label: id }))

const { communities } = detectCommunities(
  createGraphStore({ nodes: ingredients, edges }).snapshot(),
  { projection: 'undirected' }
)
const groupOf = new Map(
  communities.flatMap(({ nodeIds }, group) =>
    nodeIds.map((id) => [id, group] as const)
  )
)
const tones: Tone[] = ['red', 'teal', 'amber', 'violet', 'blue']

// Phones are tall, so the rings stack there.
const tall = window.innerWidth < 700

// One ring for each group that was found.
const graph = {
  edges,
  nodes: ingredients.map((node) => {
    const group = groupOf.get(node.id)!
    const ring = communities[group].nodeIds
    const angle = (ring.indexOf(node.id) / ring.length) * 2 * Math.PI
    const x = group * 155 + 52 * Math.cos(angle)
    const y = (group % 2) * -60 + 52 * Math.sin(angle)
    return { ...node, position: tall ? { x: y, y: x } : { x, y } }
  })
}

export function IngredientGroups() {
  const look = useLook()
  const [picked, setPicked] = useState<string | number | null>(null)
  const group = picked === null ? null : groupOf.get(picked)!

  const styleRules = useMemo(() => {
    const faded = (id: string | number) =>
      group !== null && groupOf.get(id) !== group
    return {
      nodes: [
        {
          id: 'group-color',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              radius: 11,
              ...look.tones[tones[groupOf.get(id)!]],
              opacity: faded(id) ? 0.2 : 1
            }
          })
        }
      ],
      edges: [
        {
          id: 'within-group',
          appearance: (edge: {
            source: string | number
            target: string | number
          }) => {
            const own = groupOf.get(edge.source)!
            const shared = own === groupOf.get(edge.target)
            return {
              edge: {
                stroke: look.tones[shared ? tones[own] : 'gray'].stroke,
                strokeDash: shared ? [] : [4, 5],
                opacity: faded(edge.source) || faded(edge.target) ? 0.1 : 0.55
              }
            }
          }
        }
      ]
    }
  }, [look, group])

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Ingredients that are used in the same dish"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false }}
        fitToViewOnLayout={{ padding: 36, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => setPicked(nodeId)}
        onCanvasClick={() => setPicked(null)}
      />
      <p className="status" role="status">
        {group === null
          ? communities.length + ' groups found in ' + dishes.length + ' dishes'
          : picked +
            ' goes with ' +
            communities[group].nodeIds.filter((id) => id !== picked).join(', ')}
      </p>
    </>
  )
}
