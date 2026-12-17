import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type GraphBatchMutationResult
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'

const captureBatchCommit = Symbol.for(
  '@graphspotlight/internal/capture-history-batch'
)

describe('engine source publication', () => {
  it.each([
    ['graph:batch-applied', true],
    ['graph:batch-applied', false],
    ['graph:changed', true],
    ['graph:changed', false],
    ['any', true],
    ['any', false]
  ] as const)(
    'refreshes the current view after a %s observer throws (registered first: %s)',
    (event, beforeEngine) => {
      const store = createGraphStore({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      })
      const failure = new Error('Host observer failed')
      const listener = () => {
        throw failure
      }
      const subscribe = () =>
        event === 'any' ? store.onAny(listener) : store.on(event, listener)
      let stop = beforeEngine ? subscribe() : undefined
      const engine = createGraphEngine({ store })
      stop ??= subscribe()
      const publicTail: number[] = []
      store.onAny(({ version }) => publicTail.push(version))
      const beforePositionRevision = engine.getPositionRevision()
      let thrown: unknown
      try {
        store.applyBatch([
          { type: 'remove-edge', id: 'ab' },
          { type: 'update-node-position', id: 'b', position: { x: 12, y: 6 } }
        ])
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBe(failure)
      expect(engine.getViewState()).toMatchObject({
        status: 'current',
        snapshot: { sourceVersion: store.getVersion(), edges: [] }
      })
      expect(engine.viewSnapshot().nodes[1]?.position).toEqual({ x: 12, y: 6 })
      expect(engine.getPositionRevision()).toBe(beforePositionRevision + 1)
      expect(publicTail).toEqual(
        event === 'graph:changed' ? [store.getVersion()] : []
      )
      stop()
      engine.destroy()
    }
  )

  it.each([{ reason: 'host commit callback' }, undefined])(
    'reconciles the source before propagating the onCommit exception %s',
    (failure) => {
      const store = createGraphStore({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      })
      const engine = createGraphEngine({ store })
      engine.setLayoutGeometry(engine.createLayoutGeometry())
      const initialVersion = store.getVersion()
      const initialPositionRevision = engine.getPositionRevision()
      const publicEvents: string[] = []
      const caught: unknown[] = []
      store.onAny(({ type }) => publicEvents.push(type))
      const options = {
        id: 'observer-regression',
        [captureBatchCommit]({ version }: GraphBatchMutationResult) {
          expect(version).toBe(initialVersion + 1)
          expect(store.getEdge('ab')).toBeUndefined()
          expect(engine.viewSnapshot().sourceVersion).toBe(initialVersion)
          throw failure
        }
      }
      try {
        store.applyBatch(
          [
            { type: 'remove-edge', id: 'ab' },
            { type: 'update-node-position', id: 'b', position: { x: 8, y: 5 } }
          ],
          options
        )
      } catch (error) {
        caught.push(error)
      }
      expect(caught).toHaveLength(1)
      expect(caught[0]).toBe(failure)
      expect(publicEvents).toEqual([])
      expect(store.getVersion()).toBe(initialVersion + 1)
      expect(engine.viewSnapshot().sourceVersion).toBe(store.getVersion())
      expect(engine.viewSnapshot().edges).toEqual([])
      expect(engine.viewSnapshot().nodes[1]?.position).toEqual({ x: 8, y: 5 })
      expect(engine.getPositionRevision()).toBe(initialPositionRevision + 1)
      expect(engine.getLayoutGeometry()).toBeNull()
      engine.destroy()
    }
  )

  it.each([false, true])(
    'reconciles to the newest reentrant version when the outer observer throws: %s',
    (throws) => {
      const store = createGraphStore({ nodes: [{ id: 'original' }] })
      const engine = createGraphEngine({
        store,
        viewFilters: [{ id: 'all', kind: 'node-filter', predicate: () => true }]
      })
      const failure = new Error('Outer observer failed')
      const storeVersions: number[] = []
      const viewVersions: number[] = []
      const initialVersion = store.getVersion()
      const initialViewVersion = engine.viewSnapshot().view?.version
      const initialPositionRevision = engine.getPositionRevision()
      const stop = store.on('graph:batch-applied', () => {
        stop()
        store.applyBatch([
          { type: 'add-node', node: { id: 'nested' } },
          {
            type: 'update-node-position',
            id: 'original',
            position: { x: 2, y: 4 }
          }
        ])
        engine.setLayoutGeometry(engine.createLayoutGeometry())
        if (throws) throw failure
      })
      store.on('graph:changed', ({ version }) => storeVersions.push(version))
      engine.onLifecycle('view:changed', ({ sourceVersion }) =>
        viewVersions.push(sourceVersion)
      )
      const apply = () =>
        store.applyBatch([{ type: 'add-node', node: { id: 'outer' } }])
      if (throws) expect(apply).toThrow(failure)
      else apply()
      expect(storeVersions).toEqual(
        throws ? [initialVersion + 2] : [initialVersion + 2, initialVersion + 1]
      )
      expect(viewVersions).toEqual([initialVersion + 2])
      expect(initialViewVersion).toBeDefined()
      expect(engine.viewSnapshot().view?.version).toBe(initialViewVersion! + 1)
      expect(store.getVersion()).toBe(initialVersion + 2)
      expect(engine.viewSnapshot().sourceVersion).toBe(store.getVersion())
      expect(engine.viewSnapshot().nodes[0]?.position).toEqual({ x: 2, y: 4 })
      expect(engine.getPositionRevision()).toBe(initialPositionRevision + 1)
      expect(engine.getLayoutGeometry()?.provenance.graphVersion).toBe(
        store.getVersion()
      )
      expect(engine.viewSnapshot().nodes.map(({ id }) => id)).toEqual([
        'original',
        'outer',
        'nested'
      ])
      engine.destroy()
    }
  )

  it('clears measurements at a replacement even when its observer changes the new source', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const engine = createGraphEngine({ store })
    engine.updateNodeMeasurements([{ id: 'a', width: 30, height: 20 }])
    expect(engine.getNodeMeasurements()).toHaveLength(1)
    store.on('graph:loaded', () => {
      store.addNode({ id: 'b' })
      expect(engine.getNodeMeasurements()).toEqual([])
      engine.setLayoutGeometry(engine.createLayoutGeometry())
    })

    store.loadGraph({ nodes: [{ id: 'a' }] })

    expect(engine.getNodeMeasurements()).toEqual([])
    expect(engine.viewSnapshot().sourceVersion).toBe(store.getVersion())
    expect(engine.getLayoutGeometry()?.provenance.graphVersion).toBe(
      store.getVersion()
    )
    engine.destroy()
  })

  it('reconciles each shared view after a throwing replacement observer', () => {
    const store = createGraphStore({ nodes: [{ id: 'old' }] })
    const failure = new Error('Replacement observer failed')
    store.on('graph:loaded', () => {
      throw failure
    })
    const a = createGraphEngine({ store })
    const b = createGraphEngine({ store })
    expect(() => store.loadGraph({ nodes: [{ id: 'new' }] })).toThrow(failure)
    expect(a.viewSnapshot().nodes.map(({ id }) => id)).toEqual(['new'])
    expect(b.viewSnapshot().nodes.map(({ id }) => id)).toEqual(['new'])
    a.destroy()
    b.destroy()
  })
})
