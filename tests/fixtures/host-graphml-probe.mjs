import assert from 'node:assert/strict'
import process from 'node:process'
import { parseGraphMl, serializeGraphMl } from '@graphspotlight/adapter-graphml'

const namespace = 'http://graphml.graphdrawing.org/xmlns'
const xml = (content, keys = '') =>
  `<graphml xmlns="${namespace}">${keys}<graph edgedefault="directed">${content}</graph></graphml>`
const key = (id, domain, type) =>
  `<key id="${id}" for="${domain}" attr.name="${id}" attr.type="${type}"/>`
const data = (id, value) => `<data key="${id}">${value}</data>`
const read = (source) => {
  const result = parseGraphMl(source)
  assert.equal(result.ok, true, JSON.stringify(result.issues))
  return result.document
}
const write = (document) => {
  const result = serializeGraphMl(document)
  assert.equal(result.ok, true, JSON.stringify(result.issues))
  return result.xml
}
const rejectStructure = (source) => {
  const result = parseGraphMl(source)
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((issue) => issue.code === 'GRAPHML_UNSUPPORTED'))
  assert.ok(!('document' in result))
}

assert.match(
  import.meta.resolve('@graphspotlight/adapter-graphml'),
  /node_modules/
)
assert.equal(typeof globalThis.document, 'undefined')

const versionKey = key('profileVersion', 'graph', 'int')
const fields = [
  ['width', 'double', 80.25],
  ['height', 'int', 40],
  ['group', 'string', 'region-01'],
  ['fill', 'string', '#345678'],
  ['label', 'string', 'Gateway']
]
const keys =
  versionKey +
  fields.map(([id, type]) => key(id, 'node', type)).join('') +
  key('labelEdge', 'edge', 'string')
const topology = `<node id="001">${fields.map(([id, , value]) => data(id, value)).join('')}</node>
  <node id="002"/><edge id="wire" source="001" target="002">${data('labelEdge', 'Depends on')}</edge>`
const profile = read(xml(data('profileVersion', 1) + topology, keys))
assert.deepEqual(read(write(profile)), profile)
assert.deepEqual(
  { ...profile.graph.nodes[0].data },
  Object.fromEntries(fields.map(([id, , value]) => [id, value]))
)
assert.equal(profile.graphData.profileVersion, 1)
assert.equal(profile.graph.nodes[0].id, '001')
assert.equal(profile.graph.nodes[0].label, undefined)
assert.equal(profile.graph.nodes[0].position, undefined)
assert.equal(profile.graph.nodes[0].attributes, undefined)
assert.equal(profile.graph.edges[0].data.labelEdge, 'Depends on')
assert.equal(profile.graph.edges[0].label, undefined)
assert.equal(profile.graph.edges[0].directed, true)

const legacy = read(
  xml(
    '<node id="001"/><node id="002"/><edge id="wire" source="001" target="002"/>'
  )
)
assert.deepEqual(read(write(legacy)), legacy)
assert.equal(legacy.graphData.profileVersion, undefined)
const future = read(
  xml(data('profileVersion', 99) + '<node id="001"/>', versionKey)
)
assert.equal(read(write(future)).graphData.profileVersion, 99)

for (const extra of [
  { label: 'Gateway' },
  { position: { x: 10, y: 20 } },
  { attributes: { 'graphora:nodeSize': { width: 80, height: 40 } } },
  { attributes: { fill: '#345678' } }
]) {
  const result = serializeGraphMl({
    ...profile,
    graph: {
      ...profile.graph,
      nodes: [{ ...profile.graph.nodes[0], ...extra }, profile.graph.nodes[1]]
    }
  })
  assert.equal(result.ok, false)
  assert.equal(result.issues[0].code, 'GRAPHML_UNSUPPORTED')
  assert.ok(!('xml' in result))
}
const withEdgeLabel = serializeGraphMl({
  ...profile,
  graph: {
    ...profile.graph,
    edges: [{ ...profile.graph.edges[0], label: 'Depends on' }]
  }
})
assert.equal(withEdgeLabel.ok, false)
assert.equal(withEdgeLabel.issues[0].code, 'GRAPHML_UNSUPPORTED')
assert.ok(!('xml' in withEdgeLabel))
rejectStructure(
  xml(
    '<node id="group"><graph edgedefault="directed"><node id="child"/></graph></node>'
  )
)
rejectStructure(xml('<node id="001"><port name="out"/></node>'))
rejectStructure(
  xml(
    '<node id="001"/><node id="002"/><edge id="wire" source="001" target="002" sourceport="missing"/>'
  )
)

process.stdout.write(
  'Packed GraphML preserved flat topology, typed labels, sizes, styles and profile scalars. Compound graphs, ports and unmapped Core visuals failed atomically. Legacy and future profile values received no implicit migration.\n'
)
