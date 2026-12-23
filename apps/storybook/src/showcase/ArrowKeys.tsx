import { useMemo, useState, type KeyboardEvent } from 'react'
import { Graph, type GraphId } from '@graphspotlight/react'
import { useLook } from './look'

/** Name, x, y and what the god stands for. */
const gods = [
  ['Cronus', 0, -150, 'the harvest'],
  ['Hestia', -330, -20, 'the hearth'],
  ['Hades', -220, -20, 'the underworld'],
  ['Demeter', -110, -20, 'the fields'],
  ['Zeus', 40, -20, 'the sky'],
  ['Hera', 170, -20, 'marriage'],
  ['Poseidon', 330, -20, 'the sea'],
  ['Persephone', -165, 120, 'the spring'],
  ['Athena', -60, 120, 'wisdom'],
  ['Apollo', 15, 120, 'music'],
  ['Artemis', 90, 120, 'the hunt'],
  ['Ares', 165, 120, 'war'],
  ['Hebe', 240, 120, 'youth'],
  ['Triton', 330, 120, 'the waves']
] as const
const children =
  'Cronus>Hestia Hades Demeter Zeus Hera Poseidon, Hades>Persephone, Demeter>Persephone, Zeus>Athena Apollo Artemis Ares Hebe, Hera>Ares Hebe, Poseidon>Triton'
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.62, 1.5] : [1, 1]
const graph = {
  nodes: gods.map(([id, x, y, realm]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall },
    data: { realm }
  })),
  edges: children.split(', ').flatMap((family) => {
    const [source, names] = family.split('>')
    return names
      .split(' ')
      .map((target) => ({ id: source + ' to ' + target, source, target }))
  })
}
const directions: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
}

/** The closest node within 45 degrees of the pressed direction. */
function neighborTowards(from: GraphId, [x, y]: readonly [number, number]) {
  const start = graph.nodes.find(({ id }) => id === from)!.position
  return graph.nodes
    .map(({ id, position }) => {
      const dx = position.x - start.x
      const dy = position.y - start.y
      const ahead = dx * x + dy * y
      const aside = Math.abs(dx * y - dy * x)
      return { id, fits: ahead > 0 && aside <= ahead, far: ahead + aside }
    })
    .filter(({ fits }) => fits)
    .sort((a, b) => a.far - b.far)[0]?.id
}

export function ArrowKeys() {
  const look = useLook()
  const [current, setCurrent] = useState<GraphId>('Zeus')
  const selection = useMemo(() => ({ selectedNodeIds: [current] }), [current])
  const god = graph.nodes.find(({ id }) => id === current)!

  function move(event: KeyboardEvent) {
    const direction = directions[event.key]
    if (!direction || event.shiftKey) return
    event.preventDefault()
    event.stopPropagation()
    setCurrent((from) => neighborTowards(from, direction) ?? from)
  }

  return (
    <>
      <div onKeyDownCapture={move}>
        <Graph
          className="surface"
          ariaLabel="Family tree of the Greek gods"
          graph={graph}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          selection={selection}
          onSelectionChange={({ selectedNodeIds }) => {
            if (selectedNodeIds.length) setCurrent(selectedNodeIds.at(-1)!)
          }}
          fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        />
      </div>
      <p className="status" role="status">
        {god.label} stands for {god.data.realm}.
      </p>
    </>
  )
}
