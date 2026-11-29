import console from 'node:console'
import assert from 'node:assert/strict'
import {
  createGraphEngine,
  createLocalGroupLayoutController,
  groupViewNodeId
} from '@graphspotlight/engine'

const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'known', position: { x: -100, y: 0 } },
      { id: 'new' },
      { id: 'fixed', position: { x: 350, y: 0 } }
    ],
    edges: [{ id: 'external', source: 'known', target: 'fixed' }]
  },
  viewGroups: {
    groups: [{ id: 'group', nodeIds: ['known', 'new'] }],
    collapsedGroupIds: ['group']
  }
})
const controller = createLocalGroupLayoutController(engine, {
  groups: [
    {
      groupId: 'group',
      bounds: { minX: -250, minY: -200, maxX: 250, maxY: 200 }
    }
  ],
  fixedNodeIds: ['fixed'],
  queueMs: 0
})
engine.setSyntheticNodePositions([
  { id: groupViewNodeId('group'), position: { x: 10, y: 20 } }
])
const camera = engine.getViewport()
const opened = await controller.open('group').finished
assert.equal(opened.status, 'applied', opened.reason ?? '')
assert.deepEqual(engine.store.getNode('known').position, { x: -100, y: 0 })
assert.deepEqual(engine.store.getNode('fixed').position, { x: 350, y: 0 })
assert.ok(engine.store.getNode('new').position)
const positioned = engine.snapshot()
controller.close('group')
assert.equal((await controller.open('group').finished).status, 'no-op')
assert.deepEqual(engine.snapshot(), positioned)
assert.deepEqual(engine.getViewport(), camera)
assert.ok(
  !engine.snapshot().nodes.some((n) => n.key === groupViewNodeId('group'))
)
console.log(
  JSON.stringify({
    status: 'passed',
    entry: import.meta.resolve('@graphspotlight/engine'),
    opened: opened.status,
    sourceNodes: positioned.nodes.length,
    edges: positioned.edges.length
  })
)
controller.dispose()
engine.destroy()
