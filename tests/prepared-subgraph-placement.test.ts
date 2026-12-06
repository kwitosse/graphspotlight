import { describe, expect, it } from 'vitest'
import {
  createPlacementGraph,
  createPreparedPlacement,
  initialAnchor
} from '../apps/storybook/src/recipes/prepared-subgraph-placement.js'

describe('prepared subgraph placement', () => {
  it('snaps the whole local kit, publishes once, and undoes or redoes one step', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const original = store.snapshot()
    const publications: string[] = []
    store.on('graph:batch-applied', ({ batchId }) => publications.push(batchId))
    recipe.propose({ x: 7, y: -61 })

    expect(store.snapshot()).toEqual(original)
    expect(publications).toEqual([])
    expect(recipe.inspect().original).toEqual({
      nodes: ['relay-in', 'relay-out', 'relay-log'],
      edges: ['kit-transfer', 'kit-record']
    })
    expect(recipe.preview()).toMatchObject({
      state: 'ready',
      geometry: {
        anchor: initialAnchor,
        nodes: [
          { id: 'relay-in-copy', position: { x: 0, y: -64 } },
          { id: 'relay-out-copy', position: { x: 64, y: -64 } },
          { id: 'relay-log-copy', position: { x: 64, y: 0 } }
        ],
        edges: [
          {
            id: 'kit-transfer-copy',
            source: 'relay-in-copy',
            target: 'relay-out-copy'
          },
          {
            id: 'kit-record-copy',
            source: 'relay-out-copy',
            target: 'relay-log-copy'
          }
        ]
      }
    })

    expect(recipe.confirm()).toBe('placed')
    expect(recipe.confirm()).toBe('empty')
    expect(publications).toHaveLength(1)
    expect(store.getVersion()).toBe(original.version + 1)
    expect(store.getNode('relay-in')).toBeUndefined()
    for (const node of original.nodes) expect(store.getNode(node.id)).toBe(node)
    for (const edge of original.edges) expect(store.getEdge(edge.id)).toBe(edge)
    expect(store.getEdge('kit-record-copy')).toMatchObject({
      source: 'relay-out-copy',
      target: 'relay-log-copy',
      directed: true
    })
    expect(recipe.history.getState()).toMatchObject({
      undoCount: 1,
      redoCount: 0
    })
    const placed = recipe.inspect().live

    // A later unrelated host edit must survive undo and redo.
    store.updateNodePosition('archive', { x: 168, y: 80 })
    expect(recipe.history.undo().ok).toBe(true)
    expect(store.getNodes().map(({ id }) => id)).toEqual([
      'supply',
      'gate',
      'archive'
    ])
    expect(store.getEdges().map(({ id }) => id)).toEqual([
      'feed',
      'keep-record'
    ])
    expect(store.getNode('archive')?.position).toEqual({ x: 168, y: 80 })
    expect(recipe.history.undo().ok).toBe(false)
    expect(recipe.history.redo().ok).toBe(true)
    expect(recipe.inspect().live.edges).toEqual(placed.edges)
    expect(store.getNode('archive')?.position).toEqual({ x: 168, y: 80 })
    recipe.history.dispose()
  })

  it('rejects occupied, out-of-bounds, nonfinite and stale targets without consuming history', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    const before = store.snapshot()
    for (const [point, state] of [
      [{ x: -64, y: -32 }, 'occupied'],
      [{ x: 160, y: 64 }, 'outside'],
      [{ x: NaN, y: 0 }, 'invalid']
    ] as const) {
      recipe.propose(point)
      expect(recipe.preview()?.state).toBe(state)
      expect(recipe.confirm()).toBe(state)
      expect(store.snapshot()).toEqual(before)
    }
    recipe.propose(initialAnchor)
    recipe.cancel()
    expect(recipe.confirm()).toBe('empty')
    expect(store.getVersion()).toBe(before.version)

    recipe.propose(initialAnchor)
    store.updateNodePosition('gate', initialAnchor)
    expect(recipe.preview()?.state).toBe('stale')
    expect(recipe.confirm()).toBe('stale')
    expect(store.getVersion()).toBe(before.version + 1)
    expect(store.getNodes()).toHaveLength(3)
    expect(recipe.history.getState()).toMatchObject({
      undoCount: 0,
      redoCount: 0
    })
    recipe.propose(initialAnchor)
    expect(recipe.preview()?.state).toBe('occupied')
    recipe.propose({ x: 32, y: -64 })
    expect(recipe.confirm()).toBe('placed')
    recipe.history.dispose()
  })

  it('uses fresh ids for a second kit and commits the ids actually previewed', () => {
    const store = createPlacementGraph()
    const recipe = createPreparedPlacement(store)
    recipe.propose(initialAnchor)
    expect(recipe.confirm()).toBe('placed')
    recipe.propose({ x: -128, y: 0 })
    expect(recipe.preview()).toMatchObject({
      state: 'ready',
      geometry: {
        nodes: [
          { id: 'relay-in-copy-2' },
          { id: 'relay-out-copy-2' },
          { id: 'relay-log-copy-2' }
        ],
        edges: [{ id: 'kit-transfer-copy-2' }, { id: 'kit-record-copy-2' }]
      }
    })
    expect(recipe.confirm()).toBe('placed')
    expect(store.getEdge('kit-transfer-copy-2')).toMatchObject({
      source: 'relay-in-copy-2',
      target: 'relay-out-copy-2'
    })
    expect(recipe.history.getState().undoCount).toBe(2)
    recipe.history.dispose()
  })
})
