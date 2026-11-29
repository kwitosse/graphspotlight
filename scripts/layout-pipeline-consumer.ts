import { createGraphEngine } from '@graphspotlight/engine'
import {
  createLayoutPipeline,
  createObstacleRouter,
  type GraphLayout,
  type LayoutPipelineContext,
  type LayoutResult
} from '@graphspotlight/layouts'

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function host() {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } },
        { id: 'c', position: { x: 400, y: 0 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', label: 'calls' }]
    }
  })
  const geometry = engine.createLayoutGeometry()
  engine.setLayoutGeometry({
    ...geometry,
    labels: [
      {
        id: 'edge:ab:label',
        ownerType: 'edge',
        ownerId: 'ab',
        ownerKey: 'ab',
        size: { width: 30, height: 12 },
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      }
    ]
  })
  return engine
}
const labels: GraphLayout = {
  name: 'consumer-labels',
  capabilities: { labelPlacements: true },
  run(snapshot, context?: LayoutPipelineContext) {
    assert(context, 'pipeline stage context required')
    const routes = context.edgeRoutes
    assert(routes?.mode === 'replace', 'labels require candidate routes')
    assert(
      context.candidateRevision === 4,
      'positions/repair/packing/routes revisions'
    )
    const p = routes.items[0].points,
      first = p[0],
      last = p[p.length - 1]
    return {
      positions: [],
      bounds: snapshot.bounds,
      provenance: context.geometry!.provenance,
      labelPlacements: {
        mode: 'replace',
        items: [
          {
            id: 'edge:ab:label',
            ownerType: 'edge',
            ownerId: 'ab',
            ownerKey: 'ab',
            center: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }
          }
        ]
      }
    }
  }
}
const positioner: GraphLayout = {
  name: 'consumer-partial',
  run: (s) => ({
    positions: [{ id: 'b', key: 'b', position: { x: 250, y: 40 } }],
    bounds: s.bounds
  })
}
const output = { edgeRoutes: 'required', labelPlacements: 'required' } as const
const engine = host(),
  version = engine.snapshot().version,
  camera = JSON.stringify(engine.getViewport())
const pipeline = createLayoutPipeline({
  positions: { layout: positioner, supportsConstraints: ['fixed'] },
  constraints: { fixedNodeKeys: ['a'] },
  repair: {},
  packing: {},
  routing: createObstacleRouter(),
  labels
})
let publications = 0
const off = engine.store.on('node:positions-updated', () => {
  publications++
})
const successful = await engine.startLayout(pipeline, {
  output,
  fitToView: false
}).finished
assert(successful, 'Engine applied final candidate')
assert(publications === 1, 'exactly one position publication')
assert(engine.snapshot().version === version + 1, 'single source revision')
assert(engine.store.getNode('a')!.position!.x === 0, 'hard pin retained')
assert(engine.getLayoutArtifacts().edgeRoutes?.length === 1, 'accepted routes')
assert(
  engine.getLayoutArtifacts().labelPlacements?.length === 1,
  'accepted dependent labels'
)
assert(JSON.stringify(engine.getViewport()) === camera, 'camera retained')
const baseline = JSON.stringify(engine.snapshot()),
  artifacts = JSON.stringify(engine.getLayoutArtifacts())
const failed = createLayoutPipeline({
  positions: { layout: positioner },
  routing: createObstacleRouter(),
  labels: {
    ...labels,
    run() {
      throw new Error('late consumer failure')
    }
  }
})
let failedStage = ''
try {
  await engine.startLayout(failed, { output }).finished
} catch (error) {
  failedStage = (error as { stage: string }).stage
}
assert(failedStage === 'labels', 'late failure identifies labels')
assert(
  JSON.stringify(engine.snapshot()) === baseline,
  'late failure retains complete source'
)
assert(
  JSON.stringify(engine.getLayoutArtifacts()) === artifacts,
  'late failure retains old artifacts'
)
off()
engine.destroy()

const races = []
for (const kind of ['cancel', 'source', 'geometry', 'drag'] as const) {
  const current = host(),
    original = JSON.stringify(current.snapshot())
  let entered!: () => void, resolve!: (value: LayoutResult) => void
  const ready = new Promise<void>((r) => {
      entered = r
    }),
    pending = new Promise<LayoutResult>((r) => {
      resolve = r
    })
  const deferred: GraphLayout = {
    name: 'late-label',
    capabilities: { labelPlacements: true },
    run() {
      entered()
      return pending
    }
  }
  const work = current.startLayout(
    createLayoutPipeline({
      positions: { layout: positioner },
      routing: createObstacleRouter(),
      labels: deferred
    }),
    { output }
  )
  const outcome = work.finished.then(
    () => false,
    () => true
  )
  await ready
  assert(
    JSON.stringify(current.snapshot()) === original,
    'no intermediate publication'
  )
  if (kind === 'cancel') work.cancel()
  if (kind === 'source') current.store.updateNodePosition('a', { x: 9, y: 8 })
  if (kind === 'geometry')
    current.setLayoutGeometry(current.createLayoutGeometry())
  if (kind === 'drag') {
    current.setInteractionState({
      ...current.getInteractionState(),
      draggingNodeId: 'a'
    })
    current.setInteractionState({
      ...current.getInteractionState(),
      draggingNodeId: null
    })
  }
  assert(await outcome, `${kind} rejects old job`)
  resolve({ positions: [], bounds: null, labelPlacements: { mode: 'clear' } })
  await Promise.resolve()
  await Promise.resolve()
  assert(
    current.store.getNode('b')!.position!.x === 200,
    `${kind} cannot publish half positions`
  )
  assert(
    current.store.getNode('a')!.position!.x === (kind === 'source' ? 9 : 0),
    `${kind} preserves owner`
  )
  races.push(kind)
  current.destroy()
}
console.log(
  JSON.stringify({
    singlePublication: true,
    measuredRepairPackingRoutingLabels: true,
    lateFailureAtomic: true,
    races,
    packageConsumer: true
  })
)
