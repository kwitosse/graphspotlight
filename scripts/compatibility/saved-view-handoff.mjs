// Execute this file in two isolated consumers, each installed from SDK tarballs.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const [, , scope, mode, file] = process.argv
assert.ok(['graphora', 'graphspotlight'].includes(scope))
assert.ok(['capture', 'restore'].includes(mode) && file)
const { createGraphStore } = await import(`@${scope}/core`)
const { createGraphEngine, captureSavedView, restoreSavedView } = await import(
  `@${scope}/engine`
)

const codec = {
  id: 'exclude-node',
  encode: () => ({ exclude: 'muted' }),
  decode: (config, descriptor) => ({
    id: descriptor.id,
    kind: 'node-filter',
    predicate: (node) => node.id !== config.exclude
  })
}
const filter = codec.decode({ exclude: 'muted' }, { id: 'hide-muted' })
const options = {
  codecs: [codec],
  filterCodecIds: { [filter.id]: codec.id },
  layoutIds: ['host-layout'],
  layoutId: 'host-layout'
}
const camera = { center: { x: 50, y: 75 }, zoom: 2 }
const selectedNodeIds = ['gateway']
const expectedPosition = { x: 22, y: 41 }
const engine = createGraphEngine({
  store: createGraphStore({
    nodes: [
      {
        id: 'gateway',
        position: mode === 'capture' ? expectedPosition : { x: 900, y: 700 }
      },
      { id: 'payments', position: { x: 100, y: 100 } },
      { id: 'muted', position: { x: 150, y: 150 } }
    ],
    edges: [{ id: 'link', source: 'gateway', target: 'payments' }]
  })
})

try {
  if (mode === 'capture') {
    engine.setViewport(camera)
    engine.setInteractionState({ selectedNodeIds })
    engine.setViewFilters([filter])
    writeFileSync(
      file,
      JSON.stringify(captureSavedView(engine, options), null, 2) + '\n'
    )
  } else {
    const state = JSON.parse(readFileSync(file, 'utf8'))
    const result = restoreSavedView(engine, state, options)
    assert.equal(result.state.version, 1)
    assert.equal(result.layoutId, options.layoutId)
    assert.deepEqual(result.missingNodeIds, [])
    assert.deepEqual(result.missingEdgeIds, [])
    assert.deepEqual(engine.store.getNode('gateway').position, expectedPosition)
    assert.deepEqual(engine.getViewport().center, camera.center)
    assert.equal(engine.getViewport().zoom, camera.zoom)
    assert.deepEqual(
      engine.getInteractionState().selectedNodeIds,
      selectedNodeIds
    )
    assert.equal(engine.getViewConfiguration().filters[0].id, filter.id)
    assert.equal(
      engine.viewSnapshot().nodes.some(({ id }) => id === 'muted'),
      false
    )
  }
} finally {
  engine.destroy()
}
