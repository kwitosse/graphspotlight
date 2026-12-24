import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  copySubgraph,
  createEditHistory,
  parseSubgraphClipboard,
  planPasteSubgraph,
  serializeSubgraphClipboard,
  snapToGrid
} from '@graphspotlight/editing'

const ports = [
  { id: 'in', side: 'left', direction: 'in' },
  { id: 'out', side: 'right', direction: 'out' }
]
function fixture(): RawGraph<{ secret: symbol } | undefined> {
  return {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, attributes: { ports } },
      {
        id: 'b',
        label: 'B',
        position: { x: 100, y: 0 },
        attributes: { ports }
      },
      { id: 'c', position: { x: 200, y: 0 } },
      { id: 'a-copy', position: { x: 0, y: 300 } }
    ],
    edges: [
      {
        id: 'ab',
        source: 'a',
        target: 'b',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in' }
      },
      { id: 'bc', source: 'b', target: 'c', directed: true }
    ]
  }
}

describe('subgraph clipboard', () => {
  it('copies internal edges, drops external ones and pastes with fresh ids', () => {
    const store = createGraphStore(fixture())
    const copied = copySubgraph(store, ['a', 'b', 'a'])
    expect(copied).toMatchObject({ ok: true })
    if (!copied.ok) return
    expect(copied.clipboard.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(copied.clipboard.edges.map((edge) => edge.id)).toEqual(['ab'])
    expect(copied.clipboard.droppedEdgeCount).toBe(1)
    const plan = planPasteSubgraph(store, copied.clipboard)
    // 'a-copy' is taken, so the next free id is used.
    expect([...plan.nodeIds]).toEqual([
      ['a', 'a-copy-2'],
      ['b', 'b-copy']
    ])
    const history = createEditHistory(store)
    history.apply('Paste', plan.operations)
    expect(store.getNode('b-copy')).toMatchObject({
      label: 'B',
      position: { x: 140, y: 40 }
    })
    expect(store.getEdge('ab-copy')).toMatchObject({
      source: 'a-copy-2',
      target: 'b-copy',
      attributes: { sourcePort: 'out', targetPort: 'in' }
    })
    // One paste is one undo step.
    history.undo()
    expect(store.getNode('a-copy-2')).toBeUndefined()
    expect(store.getEdge('ab-copy')).toBeUndefined()
    // Copies are independent of later source edits.
    store.updateNodeAttributes('a', { ports: [] }, 'replace')
    expect(copied.clipboard.nodes[0].attributes).toEqual({ ports })
  })

  it('rejects empty, missing or (optionally) external selections', () => {
    const store = createGraphStore(fixture())
    expect(copySubgraph(store, [])).toMatchObject({
      ok: false,
      reason: 'empty'
    })
    expect(copySubgraph(store, ['zz'])).toMatchObject({
      ok: false,
      reason: 'missing-node'
    })
    expect(
      copySubgraph(store, ['b'], { externalEdges: 'reject' })
    ).toMatchObject({ ok: false, reason: 'external-edges' })
    const copied = copySubgraph(store, ['a'])
    if (!copied.ok) throw new Error('copy failed')
    expect(() =>
      planPasteSubgraph(store, copied.clipboard, { createId: () => 'b' })
    ).toThrow('already used')
  })

  it('round-trips through JSON text and rejects foreign clipboard text', () => {
    const store = createGraphStore(fixture())
    const copied = copySubgraph(store, ['a', 'b'])
    if (!copied.ok) throw new Error('copy failed')
    const text = serializeSubgraphClipboard(copied.clipboard)
    expect(parseSubgraphClipboard(text)).toEqual(
      JSON.parse(JSON.stringify(copied.clipboard))
    )
    expect(parseSubgraphClipboard('hello')).toBeNull()
    expect(parseSubgraphClipboard('{"format":"other"}')).toBeNull()
    expect(
      parseSubgraphClipboard(
        JSON.stringify({
          format: 'graphora-subgraph',
          version: 1,
          nodes: [{ id: 'a' }],
          edges: [{ source: 'a', target: 'outside' }]
        })
      )
    ).toBeNull()
  })

  it('snaps positions to a zoom-independent world grid', () => {
    expect(snapToGrid({ x: 23, y: -26 }, 20)).toEqual({ x: 20, y: -20 })
    expect(snapToGrid({ x: 23, y: 26 }, { x: 10, y: 50 })).toEqual({
      x: 20,
      y: 50
    })
    expect(() => snapToGrid({ x: 0, y: 0 }, 0)).toThrow('positive')
  })
})

describe('clipboard input', () => {
  it('pastes edges that name a numeric node id as text', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ id: 'e', source: '1', target: '2' }]
    })
    const copied = copySubgraph(store, [1, 2])
    if (!copied.ok) throw new Error(copied.message)
    const plan = planPasteSubgraph(store, copied.clipboard)
    store.applyBatch(plan.operations)
    expect(plan.nodeIds.get(1)).toBe('1-copy')
    expect(store.getEdge('e-copy')).toMatchObject({
      source: '1-copy',
      target: '2-copy'
    })
  })

  it('refuses text with nodes that have no id', () => {
    const text = (nodes: unknown[]) =>
      JSON.stringify({
        format: 'graphora-subgraph',
        version: 1,
        nodes,
        edges: []
      })
    expect(parseSubgraphClipboard(text([null]))).toBeNull()
    expect(parseSubgraphClipboard(text([{ label: 'A' }]))).toBeNull()
    expect(parseSubgraphClipboard(text([{ id: 1 }]))).not.toBeNull()
  })
})
