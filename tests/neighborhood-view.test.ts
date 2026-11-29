import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'

import { buildNeighborhoodView } from '../examples/performance/neighborhood-view/src/neighborhood'

function source() {
  const store = createGraphStore()
  store.loadGraph({
    nodes: ['root', 'p1', 'p2', 's1', 's2', 's3', 's4', 'far'].map((id) => ({
      id,
      label: id === 'root' ? 'Root' : undefined,
      position: { x: 0, y: 0 }
    })),
    edges: [
      { id: 'e1', source: 'p1', target: 'root', directed: true },
      { id: 'e2', source: 'p2', target: 'p1', directed: true },
      { id: 'e3', source: 'root', target: 's1', directed: true },
      { id: 'e4', source: 'root', target: 's2', directed: true },
      { id: 'e5', source: 's1', target: 's3', directed: true },
      { id: 'e6', source: 's3', target: 'far', directed: true },
      { id: 'e7', source: 'root', target: 's4', directed: true }
    ]
  })
  return store.snapshot()
}

describe('neighborhood view recipe (GAP-I09)', () => {
  it('splits predecessors and successors with original ids and bounded depth', () => {
    const view = buildNeighborhoodView(source(), 'root', {
      direction: 'both',
      depth: 2,
      maxNodes: 40
    })!
    expect(view.anchorId).toBe('root')
    expect(view.items.map((item) => [item.id, item.side, item.depth])).toEqual([
      ['root', 'anchor', 0],
      ['p1', 'predecessor', 1],
      ['p2', 'predecessor', 2],
      ['s1', 'successor', 1],
      ['s2', 'successor', 1],
      ['s4', 'successor', 1],
      ['s3', 'successor', 2]
    ])
    expect(view.truncated).toBe(false)
    expect(view.graph.nodes.map((node) => node.id)).toContain('s3')
    expect(view.graph.edges.map((edge) => edge.id).sort()).toEqual([
      'e1',
      'e2',
      'e3',
      'e4',
      'e5',
      'e7'
    ])
    expect(view.summary).toBe(
      'Root: 2 predecessors and 4 successors within 2 hops.'
    )
    const anchor = view.graph.nodes.find((node) => node.id === 'root')!
    expect(anchor.position).toEqual({ x: 0, y: 0 })
    const p1 = view.graph.nodes.find((node) => node.id === 'p1')!
    const s1 = view.graph.nodes.find((node) => node.id === 's1')!
    expect(p1.position!.x).toBeLessThan(0)
    expect(s1.position!.x).toBeGreaterThan(0)
  })

  it('is deterministic and reports truncation', () => {
    const options = {
      direction: 'successors' as const,
      depth: 3,
      maxNodes: 3
    }
    const first = buildNeighborhoodView(source(), 'root', options)!
    expect(buildNeighborhoodView(source(), 'root', options)).toEqual(first)
    expect(first.truncated).toBe(true)
    expect(first.limitReasons).toContain('nodes')
    expect(first.items).toHaveLength(3)
    expect(first.summary).toContain('Truncated at 3 nodes')
  })

  it('returns null for a missing anchor and validates limits', () => {
    expect(
      buildNeighborhoodView(source(), 'gone', {
        direction: 'both',
        depth: 1,
        maxNodes: 10
      })
    ).toBeNull()
    expect(() =>
      buildNeighborhoodView(source(), 'root', {
        direction: 'both',
        depth: 0,
        maxNodes: 10
      })
    ).toThrow(RangeError)
    expect(() =>
      buildNeighborhoodView(source(), 'root', {
        direction: 'both',
        depth: 1,
        maxNodes: 1
      })
    ).toThrow(RangeError)
  })
})
