import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createGraphEngine } from '@graphspotlight/engine'

const size = 100
const edits = 40
let latest
const engine = createGraphEngine({
  graph: {
    nodes: Array.from({ length: size }, (_, i) => ({ id: i, position: { x: i * 12, y: 4 } })),
    edges: Array.from({ length: size - 1 }, (_, i) => ({ id: 'edge-' + i, source: i, target: i + 1 }))
  },
  renderer: { mount() {}, unmount() {}, resize() {}, pick: () => null, render(frame) { latest = frame } }
})
const counts = { nodes: { reused: 0, replaced: 0 }, edges: { reused: 0, replaced: 0 } }
const semantic = createHash('sha256')
const encode = frame => JSON.stringify({
  nodes: frame.nodes.map(n => [n.id, n.position.x, n.position.y]),
  edges: frame.edges.map(e => [e.id, e.sourcePoint.x, e.sourcePoint.y, e.targetPoint.x, e.targetPoint.y])
})
try {
  engine.render()
  for (let step = 0; step < edits; step++) {
    const before = latest
    const original = encode(before)
    const moved = 1 + ((step * 7) % (size - 2))
    engine.updateNodePosition(moved, { x: moved * 12 + 1, y: 20 + step })
    engine.render()
    const after = latest
    assert.equal(encode(before), original, 'previous frame mutated')
    assert.notEqual(encode(after), original)
    for (const kind of ['nodes', 'edges']) {
      const old = new Map(before[kind].map(record => [record.id, record]))
      for (const record of after[kind]) {
        assert.ok(old.has(record.id))
        counts[kind][old.get(record.id) === record ? 'reused' : 'replaced']++
      }
    }
    semantic.update(encode(after))
  }
  console.log(JSON.stringify({ size, edges: size - 1, edits, counts, semanticSha256: semantic.digest('hex') }))
} finally {
  engine.destroy()
}
