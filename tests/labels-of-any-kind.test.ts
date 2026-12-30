// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import {
  createGraphStore,
  reconcileGraph,
  validateRawGraph,
  type GraphLabel,
  type RawGraph
} from '@graphspotlight/core'
import { parseGexf, serializeGexf } from '@graphspotlight/adapter-gexf'

import { mounts, useFrameworks } from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

/** Data often comes from a database, where a name can be missing or a number. */
const graph = (first: GraphLabel, second: GraphLabel): RawGraph => ({
  nodes: [
    { id: 'a', label: first, position: { x: 0, y: 0 } },
    { id: 'b', label: second, position: { x: 90, y: 0 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', label: first },
    { id: 'ba', source: 'b', target: 'a', label: second }
  ]
})
const labels = (store: {
  getNodes(): readonly { label?: string }[]
  getEdges(): readonly { label?: string }[]
}) => [...store.getNodes(), ...store.getEdges()].map(({ label }) => label)

describe('labels that are no text', () => {
  it('loads numbers as text and null as no label', () => {
    expect(() => validateRawGraph(graph(null, 0))).not.toThrow()
    const store = createGraphStore(graph(null, 0))
    expect(labels(store)).toEqual([undefined, '0', undefined, '0'])
  })

  it('takes them in every change', () => {
    const store = createGraphStore(graph('A', 'B'))
    store.applyBatch([
      { type: 'update-node-label', id: 'a', label: null },
      { type: 'update-node-label', id: 'b', label: 12 },
      { type: 'update-edge-label', id: 'ab', label: null },
      { type: 'update-edge-label', id: 'ba', label: 1.5 }
    ])
    expect(labels(store)).toEqual([undefined, '12', undefined, '1.5'])
    store.addNode({ id: 'c', label: 3 })
    store.addEdge({ id: 'ac', source: 'a', target: 'c', label: null })
    expect(store.getNode('c')!.label).toBe('3')
    expect(store.getEdge('ac')!.label).toBeUndefined()
  })

  it('sees no change in the same data', () => {
    const store = createGraphStore(graph(null, 7))
    const version = store.getVersion()
    reconcileGraph(store, graph(null, 7))
    reconcileGraph(store, graph(undefined as never, '7'))
    expect(store.getVersion()).toBe(version)
    reconcileGraph(store, graph(8, null))
    expect(labels(store)).toEqual(['8', undefined, '8', undefined])
  })

  it('names the item and the kinds that work for anything else', () => {
    expect(() => validateRawGraph(graph({ text: 'A' } as never, 'B'))).toThrow(
      'Node label must be text, a number or null, at index 0.'
    )
  })

  it('writes them to files', () => {
    const empty = parseGexf(
      '<gexf xmlns="http://gexf.net/1.3" version="1.3"><graph><nodes/><edges/></graph></gexf>'
    )
    if (!empty.ok) throw new Error(JSON.stringify(empty.issues))
    const { nodes, edges = [] } = graph(null, 7)
    const file = serializeGexf({
      ...empty.document,
      graph: {
        nodes: nodes.map(({ id, label }) => ({ id, label })),
        edges: [edges[1]]
      }
    } as never)
    expect(file).toMatchObject({ ok: true })
    expect(JSON.stringify(file).match(/label=\\"[^"]*"/g)).toEqual(
      Array(2).fill('label=\\"7\\"')
    )
  })
})

describe.each(mounts)('%s', (_name, mountGraph) => {
  it('shows a graph with names from a database', async () => {
    const view = await mountGraph({ graph: graph(null, 7) })
    const read = () => {
      const { nodes, edges } = view.engine().snapshot()
      return [...nodes, ...edges].map(({ label }) => label)
    }
    expect(read()).toEqual([undefined, '7', undefined, '7'])
    await view.update({ graph: graph(8, null) })
    expect(read()).toEqual(['8', undefined, '8', undefined])
  })
})
