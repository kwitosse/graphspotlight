import assert from 'node:assert/strict'
import { createGraphEngine } from '@graphspotlight/engine'
import { createStableIncrementalLayout } from '@graphspotlight/layouts'

const engine = createGraphEngine({ graph: {
  nodes: [
    { id: 'anchor', position: { x: 12, y: 18 } },
    { id: 'owned', position: { x: 490, y: 95 } },
    { id: 'local', position: { x: 220, y: 31 } },
    { id: 'remove', position: { x: 100, y: 180 } }
  ],
  edges: [{ id: 'a', source: 'anchor', target: 'local' },
    { id: 'b', source: 'local', target: 'owned' }, { id: 'c', source: 'local', target: 'remove' }]
} })
function current() {
  return new Map(engine.viewSnapshot().nodes.map(n => [n.id, { id: n.id, key: n.key, position: n.position }]))
}
const original = current()
engine.setViewFilters([{ id: 'visible', kind: 'node-filter', predicate: () => true }])
engine.setViewport({ width: 721, height: 513, zoom: 1.75 })
const camera = structuredClone(engine.getViewport())
const run = async (baseline, view) => {
  const layout = createStableIncrementalLayout({
    fixedNodeKeys: ['anchor'], controlledNodeKeys: ['owned'], movableNodeKeys: ['local', 'new'],
    maxDisplacement: 9, iterations: 16, baseline: { positions: baseline, view }
  })
  try {
    await engine.startLayout(layout, { fitToView: false }).finished
  } finally {
    layout.dispose()
  }
}
const measurements = []
const check = stage => {
  const graph = current()
  for (const name of ['owned', 'anchor']) assert.deepEqual(graph.get(name).position, original.get(name).position)
  assert.deepEqual(engine.getViewport(), camera)
  const a = graph.get('local').position, b = original.get('local').position
  const displacement = Math.hypot(a.x-b.x, a.y-b.y)
  assert.ok(displacement <= 9 + 1e-8)
  assert.ok(Number.isFinite(graph.get('new').position.x) && Number.isFinite(graph.get('new').position.y))
  measurements.push({stage, displacement, nodes:graph.size})
}
try {
  engine.store.addNode({ id: 'new' })
  engine.store.addEdge({ id: 'neighbor', source: 'local', target: 'new' })
  await run([...original.values()], engine.viewSnapshot().view)
  check('add + local layout')
  const first = current()
  const beforeDeletion = engine.viewSnapshot().view
  engine.store.removeNode('remove')
  assert.equal(engine.store.getEdge('c'), undefined)
  const retained = [...original.values()].filter(n => n.id !== 'remove').concat(first.get('new'))
  const preAttempt = current()
  await assert.rejects(run(retained,beforeDeletion), /baseline-view/)
  assert.deepEqual(current(), preAttempt)
  const afterDeletion = engine.viewSnapshot().view
  await run(retained, afterDeletion)
  check('remove + authorized relayout')
  await run(retained, engine.viewSnapshot().view)
  check('repeated bounded relayout')
  assert.equal(current().has('remove'), false)
  console.log(JSON.stringify({measurements, cameraPreserved:true, pinsPreserved:true, staleRejected:true}))
} finally {
  engine.destroy()
}
