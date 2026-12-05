import {
  createWorkbenchGraph,
  DEFAULT_PERFORMANCE_FIXTURE_SEED,
  type WorkbenchFixtureShape
} from './medium-graph/src/fixture'

export async function readWorkbenchFixture(
  query: URLSearchParams,
  nodeCount: number
) {
  const shape = query.get('fixture')
  if (shape === null) return undefined
  if (shape !== 'grid' && shape !== 'tree' && shape !== 'dense-hubs')
    throw new RangeError('Workbench fixture must be grid, tree or dense-hubs.')
  if (nodeCount < 4 || nodeCount > 5000)
    throw new RangeError('Workbench fixture requires 4–5000 nodes.')
  const seed = Number(query.get('seed') ?? DEFAULT_PERFORMANCE_FIXTURE_SEED)
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError(
      'Workbench fixture seed must be an unsigned 32-bit integer.'
    )

  const graph = createWorkbenchGraph(shape, nodeCount, seed)
  const bytes = new TextEncoder().encode(JSON.stringify(graph))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const sha256 = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
  const fixture = {
    shape: shape as WorkbenchFixtureShape,
    seed,
    sha256,
    nodeCount,
    edgeCount: graph.edges.length,
    labeledNodes: graph.nodes.filter((node) => node.label).length
  }
  return { graph, fixture }
}

export function comparisonForceOptions(iterations: number) {
  return {
    iterations,
    linkDistance: 36,
    chargeStrength: -55,
    collisionRadius: 6,
    centerStrength: 0.05,
    seed: 82
  }
}
