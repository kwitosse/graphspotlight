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
const rejectStructure = (
  source,
  { message, itemId, options, code = 'GRAPHML_UNSUPPORTED' }
) => {
  const result = parseGraphMl(source, options)
  assert.equal(result.ok, false)
  assert.equal(result.issues[0].code, code)
  if (message !== undefined) assert.match(result.issues[0].message, message)
  if (itemId !== undefined) assert.equal(result.issues[0].itemId, itemId)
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
const compounds = xml(
  `<node id="gateway"/><node id="region-01">
    <graph id="region-members" edgedefault="directed">
      <node id="team-02">
        <graph id="team-members" edgedefault="undirected">
          <node id="sender"><port name="out"/></node>
          <node id="receiver"><port name="in"/></node>
          <edge id="request" source="sender" target="receiver"
            sourceport="out" targetport="in" directed="true"/>
        </graph>
      </node>
    </graph>
  </node>`
)
rejectStructure(compounds, { message: /Nested graphs/, itemId: 'region-01' })
rejectStructure(compounds, {
  code: 'GRAPHML_LIMIT',
  options: { maxDepth: 3 }
})
rejectStructure(xml('<node id="001"><port name="out"/></node>'), {
  message: /Port declarations/,
  itemId: '001'
})
rejectStructure(
  xml(
    '<node id="001"/><node id="002"/><edge id="wire" source="001" target="002" targetport="missing"/>'
  ),
  { message: /Edge port references/, itemId: 'wire' }
)

process.stdout.write(
  'Packed GraphML preserved flat topology, typed labels, sizes, styles and profile scalars. Compound graphs, ports and unmapped Core visuals failed atomically. Legacy and future profile values received no implicit migration.\n'
)
