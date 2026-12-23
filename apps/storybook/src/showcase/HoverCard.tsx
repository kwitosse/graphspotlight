import { Graph, type GraphTooltipRender } from '@graphspotlight/react'
import { useLook } from './look'

interface Deity {
  role: string
}
/** Name, role, and a place by generation: grandparents, siblings, children. */
const deities: [name: string, role: string, x: number, y: number][] = [
  ['Kronos', 'Ruler of the Titans', -90, -190],
  ['Rhea', 'Mother of the Olympians', 90, -190],
  ['Hestia', 'Goddess of the hearth', -400, -40],
  ['Demeter', 'Goddess of the harvest', -240, -40],
  ['Zeus', 'King of the gods', -80, -40],
  ['Hera', 'Goddess of marriage', 80, -40],
  ['Poseidon', 'God of the sea', 240, -40],
  ['Hades', 'God of the underworld', 400, -40],
  ['Persephone', 'Goddess of spring', -240, 130],
  ['Athena', 'Goddess of wisdom', -80, 130],
  ['Ares', 'God of war', 80, 130],
  ['Triton', 'Messenger of the sea', 240, 130]
]
const parents: Record<string, string[]> = {
  Hestia: ['Kronos', 'Rhea'],
  Demeter: ['Kronos', 'Rhea'],
  Zeus: ['Kronos', 'Rhea'],
  Hera: ['Kronos', 'Rhea'],
  Poseidon: ['Kronos', 'Rhea'],
  Hades: ['Kronos', 'Rhea'],
  Persephone: ['Demeter', 'Zeus'],
  Athena: ['Zeus'],
  Ares: ['Zeus', 'Hera'],
  Triton: ['Poseidon']
}
// A phone shows the generations from left to right.
const narrow = matchMedia('(max-width: 42rem)').matches
const graph = {
  nodes: deities.map(([id, role, x, y]) => ({
    id,
    label: id,
    data: { role },
    position: narrow ? { x: y, y: x * 0.6 } : { x, y }
  })),
  edges: Object.entries(parents).flatMap(([target, sources]) =>
    sources.map((source) => ({ id: `${source}-${target}`, source, target }))
  )
}
const fit = { padding: 36, extent: 'rendered' } as const

const card: GraphTooltipRender<Deity> = (item) => {
  if (item.type === 'edge:tooltip')
    return `${item.edge.targetId} is a child of ${item.edge.sourceId}`
  return (
    <>
      <strong>{item.node.label}</strong>
      <br />
      {item.node.data?.role}
    </>
  )
}

export function HoverCard() {
  const look = useLook()
  return (
    <Graph<Deity>
      className="surface"
      ariaLabel="Family of the Greek gods"
      graph={graph}
      fitToViewOnLayout={fit}
      theme={look.theme}
      interactionStyles={look.interactionStyles}
      tooltip={card}
      highlightNeighbors
      cursorFeedback
    />
  )
}
