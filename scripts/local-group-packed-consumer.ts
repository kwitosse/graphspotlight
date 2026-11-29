import {
  createGraphEngine,
  createLocalGroupLayoutController,
  groupViewNodeId,
  type LocalGroupLayoutController,
  type LocalGroupLayoutOptions,
  type LocalGroupLayoutState
} from '@graphspotlight/engine'

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function equal(actual: unknown, expected: unknown, message: string): void {
  check(JSON.stringify(actual) === JSON.stringify(expected), message)
}
const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, attributes: { businessX: 14 } },
      { id: 'b', position: { x: 160, y: 0 } },
      { id: 'outside', position: { x: 500, y: 0 } },
      { id: 'new' }
    ],
    edges: [{ id: 'external', source: 'a', target: 'outside' }]
  },
  viewGroups: {
    groups: [
      { id: 'parent', nodeIds: ['a', 'b'] },
      { id: 'child', parentId: 'parent', nodeIds: ['new'] }
    ],
    collapsedGroupIds: ['parent', 'child']
  }
})
const options: LocalGroupLayoutOptions = {
  groups: [
    {
      groupId: 'parent',
      bounds: { minX: -300, minY: -300, maxX: 350, maxY: 300 },
      releaseNodeIds: ['b']
    },
    {
      groupId: 'child',
      bounds: { minX: -300, minY: -300, maxX: 350, maxY: 300 }
    }
  ],
  fixedNodeIds: ['a'],
  controlledNodeIds: ['outside'],
  queueMs: 0,
  insertion: { maxLocalDisplacement: 100 }
}
const controller: LocalGroupLayoutController = createLocalGroupLayoutController(
  engine,
  options
)
const observed: LocalGroupLayoutState[] = []
const off = controller.subscribe((state) => observed.push(state))
try {
  engine.setSyntheticNodePositions([
    { id: groupViewNodeId('parent'), position: { x: 30, y: 40 } },
    { id: groupViewNodeId('child'), position: { x: 80, y: 150 } }
  ])
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['a']
  })
  const camera = engine.getViewport(),
    before = engine.snapshot()
  const parent = await controller.open('parent').finished
  check(
    parent.status === 'no-op',
    'Known parent opening must preserve positions'
  )
  equal(engine.snapshot(), before, 'Projection must not change source')
  const synthetic = engine
    .viewSnapshot()
    .provenance.nodes.find((n) => n.visibleKey === groupViewNodeId('child'))
  check(
    synthetic?.kind === 'group',
    'Synthetic child must carry group provenance'
  )
  equal(
    synthetic.sourceNodeKeys,
    ['new'],
    'Synthetic provenance source identity'
  )
  const child = await controller.open('child').finished
  check(
    child.status === 'applied',
    `Unknown child placement failed: ${child.reason}`
  )
  check(
    engine.store.getNode('new')?.position,
    'Unknown member needs accepted visual position'
  )
  check(
    !engine.snapshot().nodes.some((n) => n.key === groupViewNodeId('child')),
    'Synthetic node leaked into source'
  )
  const known = engine.snapshot()
  for (let i = 0; i < 3; i++) {
    controller.close('parent')
    check(
      (await controller.open('parent').finished).status === 'no-op',
      'Reopen changed known positions'
    )
    equal(engine.snapshot(), known, 'Repeated reopen changed source context')
  }
  engine.updateNodeMeasurements(
    engine
      .viewSnapshot()
      .nodes.map((n) => ({ id: n.id, width: 60, height: 40 }))
  )
  engine.updateNodeMeasurements([{ id: 'a', width: 300, height: 40 }])
  const repaired = await controller.repair('parent', ['a']).finished
  check(
    repaired.status === 'applied',
    `Measured resize repair failed: ${repaired.reason}`
  )
  const b = engine.store.getNode('b')!.position!
  check(
    Math.hypot(b.x - 160, b.y) <= 100 && (b.x !== 160 || b.y !== 0),
    'Released sibling movement was missing or unbounded'
  )
  equal(engine.store.getNode('a')!.position, { x: 0, y: 0 }, 'Hard pin moved')
  equal(
    engine.store.getNode('outside')!.position,
    { x: 500, y: 0 },
    'Controlled external neighbor moved'
  )
  equal(
    engine.store.getNode('a')!.attributes,
    { businessX: 14 },
    'Business coordinates changed'
  )
  const preConflict = engine.snapshot()
  engine.updateNodeMeasurements([{ id: 'a', width: 900, height: 40 }])
  const conflict = await controller.repair('parent', ['a']).finished
  check(
    conflict.status === 'conflict' && conflict.reason === 'region-too-small',
    'Oversized body must explain conflict'
  )
  equal(
    engine.snapshot(),
    preConflict,
    'Conflict partially published positions'
  )
  equal(engine.getViewport(), camera, 'Local workflow changed camera')
  equal(
    engine.getInteractionState().selectedNodeIds,
    ['a'],
    'Local workflow changed selection'
  )
  equal(
    engine.snapshot().edges.map((e) => e.id),
    ['external'],
    'External source edge changed'
  )
  console.log(
    JSON.stringify({
      status: 'passed',
      parent: parent.status,
      child: child.status,
      repeatOpenClose: 3,
      resize: repaired.status,
      displacement: Math.hypot(b.x - 160, b.y),
      conflict: conflict.reason,
      sourceNodes: engine.snapshot().nodes.length,
      syntheticProvenance: synthetic.kind,
      cameraPreserved: true,
      selectedIds: engine.getInteractionState().selectedNodeIds,
      observedStates: observed.length
    })
  )
} finally {
  off()
  controller.dispose()
  engine.destroy()
}
