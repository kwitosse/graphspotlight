import { expect, it, vi } from 'vitest'
import { parseCsvGraph } from '@graphspotlight/adapter-csv'
import { parseGexf, serializeGexf } from '@graphspotlight/adapter-gexf'
import { createGraphStore, createNeighborLoader } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  installGraphExtension,
  parseSavedView,
  restoreSavedView,
  type GraphExtension
} from '@graphspotlight/engine'

it('Q1 preserves a long annotation through GEXF import, edit and export', () => {
  const notes = 'réseau & <alerts> "routed"\t'.repeat(61)
  const escaped = notes
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\t', '&#9;')
  const options = { maxIdCharacters: 64, maxValueCharacters: 4096 }
  const imported = parseGexf(
    '<gexf xmlns="http://gexf.net/1.3" version="1.3"><graph>' +
      '<attributes class="node"><attribute id="notes" title="Notes" type="string"/></attributes>' +
      '<nodes><node id="service"><attvalues><attvalue for="notes" value="' +
      escaped +
      '"/></attvalues></node></nodes><edges/></graph></gexf>',
    options
  )
  expect(imported).toMatchObject({
    ok: true,
    document: { graph: { nodes: [{ id: 'service', data: { notes } }] } }
  })
  if (!imported.ok) return
  const document = imported.document
  const updated = notes + '\r\nAcknowledged.'
  const exported = serializeGexf(
    {
      ...document,
      graph: {
        ...document.graph,
        nodes: [{ ...document.graph.nodes[0], data: { notes: updated } }]
      }
    },
    options
  )
  expect(exported).toMatchObject({ ok: true })
  if (!exported.ok) return
  expect(parseGexf(exported.xml, options)).toMatchObject({
    ok: true,
    document: {
      graph: { nodes: [{ id: 'service', data: { notes: updated } }] }
    }
  })
})

it('Q3 retries a queued neighbor request immediately with one transport slot', async () => {
  const store = createGraphStore({ nodes: [{ id: 'service' }] })
  const transport = vi.fn(() => ({
    nodes: [{ id: 'dependency' }],
    edges: [{ id: 'calls', source: 'service', target: 'dependency' }]
  }))
  const loader = createNeighborLoader({ store, transport, maxConcurrent: 1 })
  try {
    const original = loader.load('service')
    const replacement = loader.retry('service')
    expect(await original).toMatchObject({
      status: 'cancelled',
      reason: 'superseded',
      dataCommitted: false
    })
    expect(await replacement).toMatchObject({
      status: 'success',
      dataCommitted: true,
      requestId: 2
    })
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 2, nodeId: 'service' })
    )
    expect(store.getEdge('calls')).toMatchObject({
      source: 'service',
      target: 'dependency'
    })
    expect(loader.getPendingCount()).toBe(0)
  } finally {
    loader.dispose()
  }
})

it('C1 rejects a malformed quoted CSV record without returning a partial graph', () => {
  const result = parseCsvGraph({
    nodes: {
      text: 'id,label\r\nservice,API\r\nworker,"Unclosed',
      columns: { id: 'id', label: 'label' }
    }
  })
  expect(result).toMatchObject({
    ok: false,
    issues: [
      expect.objectContaining({ code: 'CSV_SYNTAX', table: 'nodes', line: 3 })
    ]
  })
  expect(result).not.toHaveProperty('graph')
})

it('C2 restores a version-1 checkpoint against changed source data', () => {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 17, position: { x: 8, y: 13 }, data: { owner: 'old' } },
        { id: 'removed' }
      ]
    }
  })
  try {
    engine.setInteractionState({ selectedNodeIds: [17, 'removed'] })
    const view = parseSavedView(JSON.stringify(captureSavedView(engine)))
    expect(view.version).toBe(1)

    engine.store.removeNode('removed')
    engine.store.updateNodeData(17, { owner: 'current' })
    engine.store.addNode({
      id: 'later',
      position: { x: 21, y: 34 },
      data: { owner: 'new' }
    })
    const result = restoreSavedView(engine, view)

    expect(result.missingNodeIds).toEqual(['removed'])
    expect(engine.getInteractionState().selectedNodeIds).toEqual([17])
    expect(engine.store.getNode(17)?.data).toEqual({ owner: 'current' })
    expect(engine.store.getNode('later')).toMatchObject({
      position: { x: 21, y: 34 },
      data: { owner: 'new' }
    })
  } finally {
    engine.destroy()
  }
})

it('C4 releases third-party subscriptions when an app-owned store outlives its engine', () => {
  const store = createGraphStore()
  const first = createGraphEngine({ store })
  const replacement = createGraphEngine({ store })
  const calls = vi.fn()
  const cleanup = vi.fn()
  const signals: AbortSignal[] = []
  const extension: GraphExtension = {
    id: 'inspector-observer',
    category: 'behavior',
    activate({ engine, signal, onCleanup }) {
      signals.push(signal)
      onCleanup(engine.store.on('graph:changed', calls))
      onCleanup(cleanup)
    }
  }
  try {
    const previous = installGraphExtension(first, extension)
    store.addNode({ id: 'initial' })
    expect(calls).toHaveBeenCalledTimes(1)

    first.destroy()
    store.addNode({ id: 'while-detached' })
    expect(calls).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(previous.disposed).toBe(true)
    expect(signals[0].aborted).toBe(true)

    installGraphExtension(replacement, extension)
    store.addNode({ id: 'after-reattach' })
    expect(calls).toHaveBeenCalledTimes(2)
    expect(signals[1].aborted).toBe(false)
  } finally {
    first.destroy()
    replacement.destroy()
  }
  expect(cleanup).toHaveBeenCalledTimes(2)
  expect(signals[1].aborted).toBe(true)
})
