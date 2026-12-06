import type {
  Simulation,
  SimulationLinkDatum,
  SimulationNodeDatum
} from 'd3-force'

/** Install after the ordinary forces, before d3 integrates velocity into position. */
export function createProfileTick<
  N extends SimulationNodeDatum,
  L extends SimulationLinkDatum<N>
>(solver: Simulation<N, L>, masses: readonly number[] | undefined): () => void {
  if (!masses || masses.every((mass) => mass === 1)) return () => solver.tick()
  const nodes = solver.nodes()
  const incoming = new Float64Array(nodes.length * 2)
  solver.force('mass', () => {
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index]
      const mass = masses[index]
      if (mass === 1) continue
      const vx = incoming[index * 2]
      const vy = incoming[index * 2 + 1]
      node.vx = vx + (node.vx! - vx) / mass
      node.vy = vy + (node.vy! - vy) / mass
    }
  })
  return () => {
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index]
      incoming[index * 2] = node.vx!
      incoming[index * 2 + 1] = node.vy!
    }
    solver.tick()
  }
}
