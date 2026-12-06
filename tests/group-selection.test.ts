import { describe, expect, it } from 'vitest'
import {
  GraphError,
  GraphStore,
  reconcileGraph,
  type GraphBatchOperation,
  type GraphBatchOptions
} from '@graphspotlight/core'
import {
  createGroupAssignment,
  createGroupAssignmentExample
} from '../apps/storybook/src/recipes/group-selection.js'

describe('group assignment recipe', () => {
  it('previews two original IDs and changes only membership in one history step', () => {
    const { store, assignment } = createGroupAssignmentExample()
    const original = store.snapshot()
    const publications: unknown[] = []
    store.on('graph:batch-applied', (event) =>
      publications.push(event.affectedNodeIds)
    )
    assignment.select(['1', 'cache', 1])
    const proposed = assignment.propose('billing')
    expect(proposed).toEqual({
      status: 'preview',
      preview: {
        target: 'billing',
        moves: [
          { id: 1, from: null },
          { id: 'cache', from: 'staging' }
        ]
      }
    })
    expect(store.snapshot()).toEqual(original)
    expect(
      Object.isFrozen(proposed.status === 'preview' && proposed.preview.moves)
    ).toBe(true)
    expect(assignment.getHistory().undoCount).toBe(0)
    expect(assignment.confirm().status).toBe('applied')
    expect(publications).toEqual([[1, 'cache']])
    expect(store.getVersion()).toBe(original.version + 1)
    expect(store.getNode(1)?.attributes).toEqual({ parent: 'billing' })
    expect(store.getNode('cache')?.attributes).toEqual({
      parent: 'billing',
      tier: 'warm'
    })
    expect(store.getNodes().map(({ position }) => position)).toEqual(
      original.nodes.map(({ position }) => position)
    )
    expect(store.getEdges()).toEqual(original.edges)
    expect(assignment.selection()).toEqual({
      source: [1, 'cache'],
      visible: [1, 'cache']
    })
    expect(assignment.getHistory()).toMatchObject({
      undoCount: 1,
      redoCount: 0
    })

    expect(assignment.undo().ok).toBe(true)
    expect(store.getNodes()).toEqual(original.nodes)
    expect(store.getEdges()).toEqual(original.edges)
    expect(assignment.getHistory()).toMatchObject({
      undoCount: 0,
      redoCount: 1
    })
    expect(assignment.redo().ok).toBe(true)
    expect(store.getNode(1)?.attributes.parent).toBe('billing')
    expect(store.getNode('ledger')?.attributes.parent).toBe('billing')
    expect(publications).toHaveLength(3)
    assignment.dispose()
  })

  it('cancels or reports a no-op without writing or consuming redo', () => {
    const { store, assignment } = createGroupAssignmentExample()
    assignment.select([1, 'cache'])
    assignment.propose('billing')
    assignment.cancel()
    const version = store.getVersion()
    expect(assignment.confirm().status).toBe('empty')
    expect(store.getVersion()).toBe(version)
    assignment.propose('billing')
    assignment.confirm()
    expect(assignment.propose('billing').status).toBe('unchanged')
    expect(assignment.confirm().status).toBe('empty')
    expect(assignment.getHistory().undoCount).toBe(1)
    expect(assignment.undo().ok).toBe(true)
    assignment.select(['ledger'])
    expect(assignment.propose('billing').status).toBe('unchanged')
    expect(assignment.getHistory().redoCount).toBe(1)
    assignment.dispose()
  })

  it('rejects all requested IDs when one source is unknown', () => {
    const { store, assignment } = createGroupAssignmentExample()
    const before = store.snapshot()
    const history = assignment.getHistory()
    let publications = 0
    store.on('graph:batch-applied', () => publications++)

    const rejection = assignment.select([1, 'no-such-service', 'cache'])
    expect(rejection).toMatchObject({
      status: 'invalid',
      message: expect.stringContaining('no-such-service')
    })
    expect(assignment.selection()).toEqual({ source: [], visible: [] })
    expect(assignment.propose('billing')).toEqual(rejection)
    expect(assignment.confirm()).toEqual(rejection)
    expect(store.snapshot()).toEqual(before)
    expect(assignment.getHistory()).toEqual(history)
    expect(publications).toBe(0)
    assignment.dispose()
  })

  it('discards the previous draft on rejection and requires a fresh valid selection', () => {
    const { store, assignment } = createGroupAssignmentExample()
    const before = store.snapshot()
    const history = assignment.getHistory()
    let publications = 0
    store.on('graph:batch-applied', () => publications++)

    expect(assignment.select(['1', 'cache', 1]).status).toBe('selected')
    expect(assignment.propose('staging').status).toBe('preview')
    const rejection = assignment.select([1, 'no-such-service', 'cache'])
    expect(rejection.status).toBe('invalid')
    expect(assignment.selection()).toEqual({
      source: [1, 'cache'],
      visible: [1, 'cache']
    })
    expect(assignment.confirm()).toEqual(rejection)
    expect(assignment.propose('billing')).toEqual(rejection)
    assignment.cancel()
    expect(assignment.confirm()).toEqual(rejection)
    expect(store.snapshot()).toEqual(before)
    expect(assignment.getHistory()).toEqual(history)
    expect(publications).toBe(0)

    expect(assignment.select([1, 'cache']).status).toBe('selected')
    expect(assignment.confirm().status).toBe('empty')
    expect(assignment.propose('billing').status).toBe('preview')
    expect(assignment.confirm().status).toBe('applied')
    expect(store.getNode(1)?.attributes.parent).toBe('billing')
    expect(store.getNode('cache')?.attributes.parent).toBe('billing')
    expect(publications).toBe(1)
    assignment.dispose()
  })

  it('rejects locked sources and destinations, descendants, and mixed ancestor selections', () => {
    const { store, assignment } = createGroupAssignmentExample()
    const version = store.getVersion()
    assignment.select([1, 'cache'])
    expect(assignment.propose('secure').status).toBe('locked')
    expect(assignment.propose('ledger').status).toBe('invalid')
    assignment.select(['platform', 1])
    expect(assignment.propose('billing').status).toBe('cycle')
    assignment.select(['billing', 'ledger'])
    expect(assignment.propose('staging').status).toBe('cycle')
    assignment.select(['secure', 1])
    expect(assignment.propose('staging').status).toBe('locked')
    expect(assignment.getHistory().undoCount).toBe(0)
    expect(store.getVersion()).toBe(version)
    assignment.dispose()
  })

  it('keeps hidden original IDs selected and refuses a stale host edit', () => {
    const { store, assignment } = createGroupAssignmentExample()
    assignment.select([1, 'cache'])
    expect(assignment.propose('billing').status).toBe('preview')
    assignment.setHidden(['cache'])
    expect(assignment.selection()).toEqual({
      source: [1, 'cache'],
      visible: [1]
    })
    expect(assignment.confirm().status).toBe('stale')
    expect(assignment.propose('billing').status).toBe('hidden')
    assignment.setHidden([])
    expect(assignment.propose('billing').status).toBe('preview')
    reconcileGraph(
      store,
      { nodes: [{ id: 'audit', label: 'Host audit' }] },
      { mode: 'upsert' }
    )
    expect(assignment.confirm().status).toBe('stale')
    expect(assignment.getHistory().undoCount).toBe(0)
    expect(store.getNode(1)?.attributes.parent).toBeUndefined()
    expect(store.getNode('cache')?.attributes.parent).toBe('staging')
    store.removeNode('cache')
    store.addNode({ id: 'cache' })
    expect(assignment.selection()).toEqual({ source: [1], visible: [1] })
    assignment.dispose()
  })

  it('rolls back the whole store batch when validation rejects a late operation', () => {
    class RejectingStore extends GraphStore {
      reject = true
      override applyBatch(
        operations: readonly GraphBatchOperation[],
        options?: GraphBatchOptions
      ) {
        return super.applyBatch(
          this.reject
            ? [...operations, { type: 'add-node', node: { id: 'group' } }]
            : operations,
          options
        )
      }
    }
    const store = new RejectingStore()
    store.loadGraph({
      nodes: [
        { id: 'a' },
        { id: 'b' },
        { id: 'group', attributes: { group: true } }
      ]
    })
    const assignment = createGroupAssignment(store)
    assignment.select(['a', 'b'])
    assignment.propose('group')
    const before = store.snapshot()
    let publications = 0
    store.on('graph:batch-applied', () => publications++)
    expect(() => assignment.confirm()).toThrow(GraphError)
    expect(store.snapshot()).toEqual(before)
    expect(publications).toBe(0)
    expect(assignment.getHistory()).toMatchObject({
      undoCount: 0,
      redoCount: 0,
      recording: false
    })
    expect(assignment.confirm().status).toBe('empty')
    store.reject = false
    assignment.propose('group')
    expect(assignment.confirm().status).toBe('applied')
    expect(assignment.undo().ok).toBe(true)
    assignment.dispose()
  })

  it('preserves unrelated host reconciliation and refuses changes on touched records or group paths', () => {
    const { store, assignment } = createGroupAssignmentExample()
    assignment.select([1, 'cache'])
    assignment.propose('billing')
    assignment.confirm()
    reconcileGraph(
      store,
      {
        nodes: [{ id: 'audit', label: 'Host audit' }],
        edges: [
          {
            id: 'audit-log',
            source: 'ledger',
            target: 'audit',
            label: 'Host edge'
          }
        ]
      },
      { mode: 'upsert' }
    )
    expect(assignment.undo().ok).toBe(true)
    expect(store.getNode('audit')?.label).toBe('Host audit')
    expect(store.getEdge('audit-log')?.label).toBe('Host edge')
    expect(assignment.redo().ok).toBe(true)
    expect(store.getNode('cache')?.attributes.parent).toBe('billing')

    reconcileGraph(
      store,
      {
        nodes: [
          {
            id: 'platform',
            label: 'Platform',
            attributes: { group: true, locked: true }
          }
        ]
      },
      { mode: 'upsert' }
    )
    expect(assignment.undo()).toMatchObject({
      ok: false,
      reason: 'group-changed'
    })
    reconcileGraph(
      store,
      {
        nodes: [
          { id: 'platform', label: 'Platform', attributes: { group: true } },
          { id: 1, label: 'Host API', attributes: { parent: 'billing' } }
        ]
      },
      { mode: 'upsert' }
    )
    expect(assignment.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.getNode(1)?.label).toBe('Host API')
    expect(store.getNode('cache')?.attributes.parent).toBe('billing')
    assignment.dispose()
  })
})
