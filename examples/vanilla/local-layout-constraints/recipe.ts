import type { GraphBounds, GraphSnapshot, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createLayoutPipeline,
  createLocalInsertionLayout,
  createObstacleRouter,
  LayoutPipelineFailure,
  LocalInsertionFailure,
  type GraphLayout,
  type LayoutEdgeRoute,
  type LayoutSize,
  type ObstacleEdgeDiagnostic,
  type ObstacleRouterOptions
} from '@graphspotlight/layouts'

type Card = {
  readonly group: 'west' | 'east' | 'site'
  readonly size: LayoutSize
}
type Graph = RawGraph<Card>

export interface ConstraintFrame {
  readonly snapshot: GraphSnapshot<Card>
  readonly routes: readonly LayoutEdgeRoute[]
}

export type ConstraintScenario =
  'replace' | 'placement-conflict' | 'routing-conflict'

const bounded = (
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): GraphBounds => ({
  minX,
  minY,
  maxX,
  maxY,
  width: maxX - minX,
  height: maxY - minY
})

const west = bounded(-180, -65, -30, 65)
const east = bounded(84, -65, 168, 65)
const crossGroup = 'cross-group'
const fixedNodeKeys = ['west-terminal', 'east-terminal', 'fixed-guard']
const incomingSize = { width: 32, height: 80 }

function initialGraph(): Graph {
  return {
    nodes: [
      {
        id: 'west-terminal',
        position: { x: -150, y: 0 },
        data: { group: 'west', size: { width: 28, height: 28 } }
      },
      {
        id: 'fixed-guard',
        position: { x: -112, y: 0 },
        data: { group: 'site', size: { width: 32, height: 24 } }
      },
      {
        id: 'retiring',
        position: { x: -52, y: 0 },
        data: { group: 'west', size: { width: 18, height: 18 } }
      },
      {
        id: 'east-terminal',
        position: { x: 120, y: 0 },
        data: { group: 'east', size: { width: 30, height: 26 } }
      }
    ],
    edges: [
      {
        id: crossGroup,
        source: 'west-terminal',
        target: 'east-terminal',
        directed: true
      },
      {
        id: 'retiring-link',
        source: 'west-terminal',
        target: 'retiring',
        directed: true
      }
    ]
  }
}

class MissingRequiredRoute extends Error {
  constructor(readonly diagnostic: ObstacleEdgeDiagnostic) {
    super(`Route ${diagnostic.id}: ${diagnostic.status}.`)
  }
}

function requireCompleteRoutes(
  router: ReturnType<typeof createObstacleRouter<Card>>
): GraphLayout<Card> {
  return {
    name: 'complete-obstacle-routes',
    capabilities: router.capabilities,
    async run(snapshot, context) {
      const result = await router.run(snapshot, context)
      const blocked = router
        .getDiagnostics()
        ?.edges.find(
          ({ status }) => status === 'no-path' || status === 'work-limit'
        )
      if (blocked) throw new MissingRequiredRoute(blocked)
      if (
        result.edgeRoutes?.mode !== 'replace' ||
        result.edgeRoutes.items.length !== snapshot.edges.length
      )
        throw new Error('The candidate requires a route for every edge.')
      return result
    }
  }
}

async function prepareFrame(
  graph: Graph,
  layout: GraphLayout<Card>
): Promise<ConstraintFrame> {
  // Topology and measurements belong to a detached candidate until publication.
  const engine = createGraphEngine({ graph })
  try {
    const cards = new Map(graph.nodes.map(({ id, data }) => [id, data!.size]))
    const geometry = engine.createLayoutGeometry({ padding: 0 })
    engine.setLayoutGeometry({
      ...geometry,
      nodes: geometry.nodes.map((node) => ({
        ...node,
        size: cards.get(node.id)!
      }))
    })
    await engine.startLayout(layout, { output: { edgeRoutes: 'required' } })
      .finished
    const routes = engine.getLayoutArtifacts().edgeRoutes
    if (routes === null)
      throw new Error('The staged engine did not publish routes.')
    return Object.freeze({ snapshot: engine.snapshot(), routes })
  } finally {
    engine.destroy()
  }
}

export async function createConstraintFrame(): Promise<ConstraintFrame> {
  const router = createObstacleRouter<Card>()
  try {
    return await prepareFrame(initialGraph(), requireCompleteRoutes(router))
  } finally {
    router.dispose()
  }
}

export async function attemptLocalReplacement(
  published: ConstraintFrame,
  scenario: ConstraintScenario = 'replace'
): Promise<
  | { readonly status: 'applied'; readonly frame: ConstraintFrame }
  | {
      readonly status: 'conflict'
      readonly frame: ConstraintFrame
      readonly stage: 'positions' | 'routing'
      readonly reason: string
      readonly edgeId?: ObstacleEdgeDiagnostic['id']
    }
> {
  const vacancy = published.snapshot.nodes.find(
    ({ id }) => id === 'retiring'
  )?.position
  if (!vacancy) throw new Error('Start the fixture with the retiring card.')

  const graph: Graph = {
    nodes: [
      ...published.snapshot.nodes
        .filter(({ id }) => id !== 'retiring')
        .map(({ id, data, position }) => ({ id, data, position: position! })),
      { id: 'incoming', data: { group: 'west', size: incomingSize } }
    ],
    edges: [
      ...published.snapshot.edges
        .filter(
          ({ source, target }) => source !== 'retiring' && target !== 'retiring'
        )
        .map(({ id, source, target, directed }) => ({
          id,
          source,
          target,
          directed
        })),
      {
        id: 'incoming-link',
        source: 'west-terminal',
        target: 'incoming',
        directed: true
      }
    ]
  }
  const { x, y } = vacancy
  const slot = bounded(
    x - incomingSize.width / 2 + (scenario === 'placement-conflict' ? 1 : 0),
    y - incomingSize.height / 2,
    x + incomingSize.width / 2,
    y + incomingSize.height / 2
  )
  const constraints = {
    fixedNodeKeys,
    movableNodeKeys: ['incoming'],
    regions: [
      { nodeKeys: ['west-terminal', 'incoming'], bounds: west },
      { nodeKeys: ['east-terminal'], bounds: east },
      { nodeKeys: ['incoming'], bounds: slot }
    ]
  }
  const insertion = createLocalInsertionLayout<Card>({
    ...constraints,
    addedNodeKeys: ['incoming']
  })
  const routeOptions: ObstacleRouterOptions =
    scenario === 'routing-conflict'
      ? {
          portSides: (id) =>
            id === crossGroup ? { source: 'right' } : undefined
        }
      : {}
  const router = createObstacleRouter<Card>(routeOptions)
  try {
    const layout = createLayoutPipeline({
      constraints,
      positions: {
        layout: insertion,
        supportsConstraints: ['fixed', 'movable', 'regions']
      },
      routing: requireCompleteRoutes(router)
    })
    const frame = await prepareFrame(graph, layout)
    return { status: 'applied', frame }
  } catch (error) {
    if (error instanceof LayoutPipelineFailure) {
      if (
        error.cause instanceof LocalInsertionFailure &&
        error.cause.report.status === 'conflict'
      ) {
        return {
          status: 'conflict',
          frame: published,
          stage: 'positions',
          reason: error.cause.report.reason ?? error.cause.message
        }
      }
      if (error.cause instanceof MissingRequiredRoute) {
        return {
          status: 'conflict',
          frame: published,
          stage: 'routing',
          reason: error.cause.diagnostic.status,
          edgeId: error.cause.diagnostic.id
        }
      }
    }
    throw error
  } finally {
    insertion.dispose()
    router.dispose()
  }
}
