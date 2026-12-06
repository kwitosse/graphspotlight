import { describe, expect, it } from 'vitest'
import {
  createCutFixture,
  createLocalCut
} from '../apps/storybook/src/recipes/local-cut-paste.js'

describe('host-local cut from Intake to Review', () => {
  it('previews exact IDs without writing and consumes a cancelled draft', () => {
    const store = createCutFixture()
    const cut = createLocalCut(store)
    const before = store.snapshot()
    expect(cut.preview()).toEqual({
      state: 'ready',
      nodes: [
        ['scan', 'review/scan'],
        ['pack', 'review/pack']
      ],
      edges: [['route', 'review/route']]
    })
    expect(store.snapshot()).toEqual(before)
    cut.cancel()
    expect(cut.confirm()).toBe('empty')
    expect(store.snapshot()).toEqual(before)
  })

  it('publishes one complete transfer with unique IDs, positions, ports and source styles', () => {
    const store = createCutFixture()
    const cut = createLocalCut(store)
    const node = store.getNode('scan')!,
      edge = store.getEdge('route')!
    expect(cut.preview().state).toBe('ready')
    const seen: unknown[] = []
    store.on('graph:batch-applied', ({ version, operationCount }) => {
      seen.push({
        version,
        operationCount,
        nodes: store.getNodes().map((n) => n.id),
        edges: store.getEdges().map((e) => e.id),
        repeat: cut.confirm()
      })
      store.updateNodeAttributes('archive', { processed: true })
    })
    const v = store.getVersion()
    expect(cut.confirm()).toBe('committed')
    expect(seen).toEqual([
      {
        version: v + 1,
        operationCount: 5,
        nodes: ['archive', 'review/scan', 'review/pack'],
        edges: ['review/route'],
        repeat: 'empty'
      }
    ])
    expect(store.getNode('review/scan')).toMatchObject({
      label: node.label,
      position: { x: 0, y: 80 },
      attributes: node.attributes
    })
    expect(store.getNode('review/pack')).toMatchObject({
      position: { x: 48, y: 80 },
      attributes: { ports: [{ id: 'in', side: 'left' }] }
    })
    expect(store.getEdge('review/route')).toMatchObject({
      source: 'review/scan',
      target: 'review/pack',
      directed: true,
      attributes: edge.attributes
    })
    expect(store.getNode('archive')?.attributes.processed).toBe(true)
    expect(cut.confirm()).toBe('empty')
    expect(cut.preview().state).toBe('missing-node')
  })

  it.each(['node', 'edge'] as const)(
    'rejects an occupied %s ID before a draft exists',
    (kind) => {
      const store = createCutFixture(),
        cut = createLocalCut(store)
      if (kind === 'node') store.addNode({ id: 'review/scan' })
      else
        store.addEdge({
          id: 'review/route',
          source: 'archive',
          target: 'archive'
        })
      const before = store.snapshot()
      expect(cut.preview().state).toBe('collision')
      expect(cut.confirm()).toBe('empty')
      expect(store.snapshot()).toEqual(before)
    }
  )

  it.each([
    'source edit',
    'late collision',
    'new external link',
    'replacement'
  ] as const)(
    'consumes a stale cut after %s and preserves the concurrent graph',
    (change) => {
      const store = createCutFixture(),
        cut = createLocalCut(store)
      expect(cut.preview().state).toBe('ready')
      switch (change) {
        case 'source edit':
          store.updateNodeAttributes('pack', { fill: '#b72' })
          break
        case 'late collision':
          store.addEdge({
            id: 'review/route',
            source: 'archive',
            target: 'archive'
          })
          break
        case 'new external link':
          store.addEdge({ id: 'keep', source: 'archive', target: 'scan' })
          break
        case 'replacement':
          store.loadGraph({ nodes: store.getNodes(), edges: store.getEdges() })
          break
      }
      const afterHost = store.snapshot()
      expect(cut.confirm()).toBe('stale')
      expect(cut.confirm()).toBe('empty')
      expect(store.snapshot()).toEqual(afterHost)
      if (change === 'new external link')
        expect(cut.preview().state).toBe('external-edges')
    }
  )

  it('reports an already committed transfer if a store observer throws', () => {
    const store = createCutFixture(),
      cut = createLocalCut(store)
    cut.preview()
    const v = store.getVersion()
    store.on('graph:batch-applied', () => {
      throw new Error('host listener')
    })
    expect(cut.confirm()).toBe('committed-with-observer-error')
    expect(store.getVersion()).toBe(v + 1)
    expect(store.getEdge('route')).toBeUndefined()
    expect(store.getEdge('review/route')).toBeDefined()
    expect(cut.confirm()).toBe('empty')
  })
})
