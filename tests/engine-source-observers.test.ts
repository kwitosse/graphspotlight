import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'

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
      const stop = store.on('graph:batch-applied', () => {
        stop()
        store.addNode({ id: 'nested' })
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
      expect(engine.viewSnapshot().sourceVersion).toBe(initialVersion + 2)
      expect(engine.viewSnapshot().nodes.map(({ id }) => id)).toEqual([
        'original',
        'outer',
        'nested'
      ])
      engine.destroy()
    }
  )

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
