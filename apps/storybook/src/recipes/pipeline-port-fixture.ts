import { createGraphEngine } from '@graphspotlight/engine'
import { preflightElkLayout } from '@graphspotlight/layout-elk'
import {
  createHierarchicalLayout,
  createLayoutPipeline,
  createObstacleRouter,
  LayoutPipelineFailure,
  type GraphLayout,
  type ObstacleEdgeDiagnostic,
  type ObstaclePortSides
} from '@graphspotlight/layouts'
import {
  createViewport,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphRenderer
} from '@graphspotlight/renderer'

export type PipelineDirection = 'LR' | 'TB'
export type PipelinePortScenario = 'fixed' | 'allow-alternative' | 'blocked'

const stageSize = { width: 84, height: 36 }
const cabinetSize = { width: 60, height: 60 }
const nodes = [
  { id: 'intake', label: 'Intake', position: { x: -150, y: 0 } },
  { id: 'review', label: 'Review', position: { x: 0, y: 0 } },
  { id: 'archive', label: 'Archive', position: { x: 150, y: 0 } },
  { id: 'cabinet', label: 'Cabinet', position: { x: -90, y: 95 } }
] as const
const edges = [
  { id: 'payload', source: 'intake', target: 'review', directed: true },
  { id: 'retry', source: 'intake', target: 'review', directed: true },
  { id: 'archive-link', source: 'review', target: 'archive', directed: true }
] as const

export function createPipelinePortEngine(renderer?: GraphRenderer) {
  return createGraphEngine({
    ...(renderer ? { renderer } : {}),
    viewport: createViewport({ width: 640, height: 420 }),
    graph: {
      nodes: nodes.map((node) => ({
        ...node,
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]:
            node.id === 'cabinet' ? cabinetSize : stageSize
        }
      })),
      edges: [...edges]
    },
    theme: {
      node: {
        shape: 'square',
        fill: '#e2eef1',
        stroke: '#305c62',
        strokeWidth: 2
      },
      edge: { stroke: '#52716e', strokeWidth: 2, arrow: { end: true, size: 8 } }
    }
  })
}

export interface PipelinePortAttempt {
  readonly ports: Readonly<Record<string, ObstaclePortSides>>
  readonly edges: readonly ObstacleEdgeDiagnostic[]
}

export interface PipelinePortReport {
  readonly direction: PipelineDirection
  readonly scenario: PipelinePortScenario
  readonly status: 'applied' | 'no-path' | 'work-limit'
  readonly attempts: readonly PipelinePortAttempt[]
  readonly elkPortConstraints: ReturnType<typeof preflightElkLayout>
}

export async function qualifyPipelinePorts(
  engine: ReturnType<typeof createPipelinePortEngine>,
  direction: PipelineDirection,
  scenario: PipelinePortScenario
): Promise<PipelinePortReport> {
  const horizontal = direction === 'LR'
  // These are explicit, orientation-specific application requirements.
  // The placement stage receives none of the port assignments.
  const straight: ObstaclePortSides = horizontal
    ? { source: 'right', target: 'left' }
    : { source: 'bottom', target: 'top' }
  const payload: ObstaclePortSides = horizontal
    ? { source: 'bottom', target: 'left' }
    : { source: 'right', target: 'top' }
  const alternative: ObstaclePortSides = horizontal
    ? { source: 'top', target: 'left' }
    : { source: 'left', target: 'top' }
  const attempts: PipelinePortAttempt[] = []
  const elkPortConstraints = preflightElkLayout(engine.snapshot(), {
    ports: true
  })
  const hierarchy = createHierarchicalLayout({ direction, rankSpacing: 110 })
  const positions: GraphLayout = {
    name: 'pipeline-fixture-positions',
    async run(snapshot, context) {
      const placed = await hierarchy.run(snapshot, context)
      if (scenario === 'fixed') return placed

      // Keep the measured cabinet one unit from Intake's physical fill.
      // Their clearance rectangles overlap at the preferred exit only.
      const intake = placed.positions.find(({ id }) => id === 'intake')!
      const { x, y } = intake.position
      const cabinet = horizontal
        ? { x: x + (stageSize.width + cabinetSize.width) / 2 + 1, y }
        : { x, y: y + (stageSize.height + cabinetSize.height) / 2 + 1 }
      return {
        ...placed,
        positions: placed.positions.map((item) =>
          item.id === 'cabinet' ? { ...item, position: cabinet } : item
        )
      }
    }
  }

  let refusal: 'no-path' | 'work-limit' | undefined
  const routing: GraphLayout = {
    name: 'pipeline-fixture-routing',
    capabilities: { edgeRoutes: true, nodeGeometry: 'required' },
    async run(snapshot, context) {
      const retryPorts =
        scenario === 'allow-alternative' ? [straight, alternative] : [straight]
      for (const retry of retryPorts) {
        const ports = { payload, retry, 'archive-link': straight }
        const router = createObstacleRouter({
          clearance: 6,
          portSides: (id) => ports[id as keyof typeof ports]
        })
        try {
          const result = await router.run(snapshot, context)
          const diagnostics = router.getDiagnostics()!.edges
          attempts.push({ ports, edges: diagnostics })
          if (
            result.edgeRoutes?.mode === 'replace' &&
            result.edgeRoutes.items.length === snapshot.edges.length
          )
            return result
          if (diagnostics.some(({ status }) => status === 'work-limit')) {
            refusal = 'work-limit'
            throw new Error('Routing work limit reached.')
          }
        } finally {
          router.dispose()
        }
      }
      refusal = 'no-path'
      throw new Error('No complete route for the allowed port assignment.')
    }
  }

  const pipeline = createLayoutPipeline({
    positions: { layout: positions },
    routing
  })
  try {
    await engine.startLayout(pipeline, {
      ...(engine.getLayoutGeometry() === null
        ? { measureNodes: { padding: 4 } }
        : {}),
      output: { edgeRoutes: 'required' },
      fitToView: { extent: 'rendered', padding: 40 }
    }).finished
  } catch (error) {
    if (
      !(error instanceof LayoutPipelineFailure) ||
      error.stage !== 'routing' ||
      !refusal
    )
      throw error
  }
  return {
    direction,
    scenario,
    status: refusal ?? 'applied',
    attempts,
    elkPortConstraints
  }
}
