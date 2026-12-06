import { createGraphStore } from '@graphspotlight/core'
import {
  createForceSimulation,
  type ForceSimulationOptions
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceSimulation } from '@graphspotlight/layouts/browser'

const anchor = { id: 'Anchor', key: 'Anchor', position: { x: -90, y: -45 } }
const graph = createGraphStore({
  nodes: [
    anchor,
    { id: 'Priority', position: { x: -54, y: -18 } },
    { id: 'Peer', position: { x: 90, y: 90 } }
  ],
  edges: [
    { id: 'resting', source: 'Anchor', target: 'Priority' },
    { id: 'spring', source: 'Priority', target: 'Peer' }
  ]
}).snapshot()

/** One tick isolates the initial spring impulse before changed geometry feeds back. */
export async function runPriorityForce(
  mass: number,
  spring: number,
  backend: 'cpu' | 'worker',
  signal?: AbortSignal
) {
  const options: ForceSimulationOptions = {
    seed: 182,
    chargeStrength: 0,
    centerStrength: 0,
    collisionRadius: 0,
    linkDistance: 45,
    accessors: {
      nodeMass: (node) => (node.id === 'Priority' ? mass : 1),
      linkStrength: (edge) => (edge.id === 'spring' ? spring : 0.35)
    }
  }
  const source =
    backend === 'cpu'
      ? createForceSimulation(options)
      : createBrowserWorkerForceSimulation(options)
  const session = await source.createSession(graph, {
    fixedNodes: [anchor],
    ...(signal && { signal })
  })
  try {
    const { positions } = await session.step({
      sequence: 1,
      ticks: 1,
      pins: [],
      positionUpdates: []
    })
    return {
      edges: graph.edges.map(({ id, source, target }) => ({
        id,
        source,
        target
      })),
      nodes: positions.map(({ id, position }, index) => {
        const start = graph.nodes[index].position!
        return {
          id,
          label: String(id),
          position,
          start,
          moved: Math.hypot(position.x - start.x, position.y - start.y)
        }
      })
    }
  } finally {
    session.dispose()
  }
}
