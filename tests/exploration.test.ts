import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import {
  createGraphExploration,
  searchGraph
} from '@graphspotlight/interactions'
import { subscribeExplorationChanges } from '../examples/vanilla/exploration/src/subscribe-exploration-changes.js'

function fixture() {
  return createGraphEngine({
    graph: {
      nodes: [
        { id: 1, label: 'API East', data: { team: 'Platform' } },
        { id: 'web', label: 'Web' },
        { id: 'legacy', label: 'Legacy' }
      ],
      edges: [
        { id: 1, source: 1, target: 'web', label: 'Calls', directed: true }
      ]
    }
  })
}

describe('source-aware graph exploration', () => {
  it('avoids search on hover frames and refreshes the real exploration inputs', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta' }
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      renderer: {
        mount() {},
        unmount() {},
        destroy() {},
        resize() {},
        render() {},
        pick: () => null
      }
    })
    let hostTerm = 'old term'
    const nodeText = vi.fn(() => hostTerm)
    const edgeText = vi.fn(() => '')
    const exploration = createGraphExploration(engine, {
      nodeText,
      edgeText,
      subscribe: (refresh) => subscribeExplorationChanges(engine, refresh)
    })
    try {
      engine.setInteractionState({
        focusedNodeId: 'a',
        selectedNodeIds: ['a'],
        selectedEdgeIds: ['ab']
      })
      engine.render()
      expect(exploration.getState()).toMatchObject({
        focus: { type: 'node', nodeId: 'a' },
        selectedCount: 2
      })
      nodeText.mockClear()
      edgeText.mockClear()
      for (let frame = 0; frame < 100; frame++) {
        engine.setInteractionState({
          ...engine.getInteractionState(),
          hoveredNodeId: frame % 2 === 0 ? 'a' : 'b'
        })
        engine.render()
      }
      expect(nodeText).not.toHaveBeenCalled()
      expect(edgeText).not.toHaveBeenCalled()

      engine.setInteractionState({
        focusedEdgeId: 'ab',
        selectedEdgeIds: ['ab']
      })
      engine.render()
      expect(nodeText).toHaveBeenCalled()
      expect(edgeText).toHaveBeenCalled()
      expect(exploration.getState()).toMatchObject({
        focus: { type: 'edge', edgeId: 'ab' },
        selectedCount: 1
      })

      engine.setViewFilters([
        {
          id: 'hide-beta',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'b'
        }
      ])
      expect(exploration.getState()).toMatchObject({
        visibleCount: 1,
        hiddenCount: 2
      })
      engine.setViewFilters([])
      expect(exploration.getState().visibleCount).toBe(3)
      engine.store.addNode({ id: 'c', label: 'Gamma' })
      expect(exploration.getState().items).toContainEqual(
        expect.objectContaining({ label: 'Gamma' })
      )

      exploration.setQuery('new term')
      expect(exploration.getState().items).toHaveLength(0)
      hostTerm = 'new term'
      exploration.refresh()
      expect(exploration.getState().items).toHaveLength(3)
    } finally {
      exploration.destroy()
      engine.destroy()
    }
  })

  it('coexists with actual engine groups and restores source selection after expansion', () => {
    const engine = fixture()
    const groups = [{ id: 'services', nodeIds: [1, 'web'] }]
    engine.setInteractionState({ selectedNodeIds: [1] })
    expect(
      engine.setViewGroups({ groups, collapsedGroupIds: ['services'] }).ok
    ).toBe(true)
    const controller = createGraphExploration(engine)
    controller.refresh()
    expect(engine.getInteractionState().selectedNodeIds).toContain(1)
    const synthetic = groupViewNodeId('services')
    engine.setInteractionState({
      selectedNodeIds: [1, synthetic],
      focusedNodeId: synthetic
    })
    controller.refresh()
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [1, synthetic],
      focusedNodeId: synthetic
    })
    controller.setQuery('api')
    expect(controller.getState().items[0]).toMatchObject({
      visible: false,
      selected: true
    })
    engine.setViewGroups({ groups, collapsedGroupIds: [] })
    controller.refresh()
    expect(engine.getInteractionState().selectedNodeIds).toEqual([1])
    expect(controller.getState().items[0]).toMatchObject({
      visible: true,
      selected: true
    })
    controller.destroy()
    engine.destroy()
  })
  it('preserves visible synthetic node/edge interactions alongside source search and during stale recovery', () => {
    const engine = fixture()
    const grouped = createGraphEngine({
      graph: {
        nodes: [{ id: 'group', label: 'Services' }, { id: 'other' }],
        edges: [{ id: 'aggregate', source: 'group', target: 'other' }]
      }
    })
    let stale = false
    const controller = createGraphExploration({
      snapshot: () => engine.snapshot(),
      getViewState: () =>
        stale
          ? { status: 'stale' as const }
          : { status: 'current' as const, snapshot: grouped.snapshot() },
      getInteractionState: () => engine.getInteractionState(),
      setInteractionState: (state) => engine.setInteractionState(state)
    })
    engine.setInteractionState({
      focusedNodeId: 'group',
      selectedNodeIds: ['group'],
      selectedEdgeIds: ['aggregate']
    })
    controller.refresh()
    expect(controller.getState()).toMatchObject({
      selectedCount: 2,
      focus: { type: 'node', nodeId: 'group' }
    })
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['group'],
      selectedEdgeIds: ['aggregate']
    })
    stale = true
    controller.refresh()
    expect(controller.getState()).toMatchObject({
      selectedCount: 2,
      focus: { type: 'node', nodeId: 'group' },
      stale: true
    })
    controller.destroy()
    grouped.destroy()
    engine.destroy()
  })

  it('bounds pathological reentrant query mutation instead of recursing indefinitely', () => {
    const engine = fixture()
    const controller = createGraphExploration(engine)
    const unsubscribe = controller.subscribe((state) =>
      controller.setQuery(state.query === 'web' ? 'api' : 'web')
    )
    expect(() => controller.setQuery('web')).toThrow(
      'did not settle after 16 notifications'
    )
    unsubscribe()
    controller.setQuery('')
    expect(controller.getState().items).toHaveLength(4)
    controller.destroy()
    engine.destroy()
  })
  it('searches tokens, IDs and edge endpoints, supports domain text and predicates, and preserves immutable identities', () => {
    const engine = fixture()
    const before = engine.snapshot()
    const result = searchGraph(before, 'east api')
    expect(result.map((item) => item.key)).toEqual(['node:1'])
    expect(searchGraph(before, 'WEB').map((item) => item.key)).toEqual([
      'node:web',
      'edge:1'
    ])
    expect(
      searchGraph(before, 'platform', {
        nodeText: (node) => node.data?.team ?? ''
      }).map((item) => item.key)
    ).toEqual(['node:1'])
    expect(
      searchGraph(before, '', {
        nodeFilter: (node) => node.id !== 'legacy',
        edgeFilter: () => false
      })
    ).toHaveLength(2)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result[0].target)).toBe(true)
    expect(engine.snapshot()).toEqual(before)
    engine.destroy()
  })

  it('ranks exact matches before typo matches and keeps duplicate labels and parallel edges distinct', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 0, label: 'Gateway' },
          { id: 'secondary', label: 'Gateway' },
          { id: 'gatgeway', label: 'Mirror' }
        ],
        edges: [
          { id: 0, source: 0, target: 'secondary', label: 'Gateway' },
          { id: 'backup', source: 0, target: 'secondary', label: 'Gateway' },
          { id: 'gatgeway-route', source: 0, target: 'secondary' }
        ]
      }
    })
    const graph = engine.snapshot()
    const exact = searchGraph(graph, 'gatgeway')
    expect(exact.map(({ key }) => key)).toEqual([
      'node:gatgeway',
      'edge:gatgeway-route'
    ])
    expect(searchGraph(graph, 'gatgeway', { fuzzy: false })).toEqual(exact)
    const results = searchGraph(graph, 'gatgeway', { fuzzy: true })
    expect(results.map(({ key }) => key)).toEqual([
      'node:gatgeway',
      'edge:gatgeway-route',
      'node:0',
      'node:secondary',
      'edge:0',
      'edge:backup'
    ])
    expect(results[4]?.target).toEqual({ type: 'edge', edgeId: 0 })
    expect(searchGraph(graph, 'gatgeway', { fuzzy: true })).toEqual(results)
    expect(searchGraph(graph, '   ', { fuzzy: true })).toEqual(
      searchGraph(graph, '')
    )
    const controller = createGraphExploration(engine, { fuzzy: true })
    controller.setQuery('gatgeway')
    expect(controller.getState().items.map(({ key }) => key)).toEqual(
      results.map(({ key }) => key)
    )
    expect(controller.focus(results[4]!.target)).toBe(true)
    expect(controller.select(results[5]!.target)).toBe(true)
    expect(engine.getInteractionState()).toMatchObject({
      focusedEdgeId: 0,
      selectedEdgeIds: ['backup']
    })
    controller.destroy()
    engine.destroy()
  })

  it('allows one Unicode edit per label word alongside exact tokens in other fields', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'service', label: 'Café Gateway 𐐨bc' },
          { id: 'cafx', label: 'Telemetry' },
          { id: 'private', data: 'Gateway' }
        ],
        edges: [{ id: 'path', source: 'cafx', target: 'private' }]
      }
    })
    const graph = engine.snapshot()
    const keys = (query: string) =>
      searchGraph(graph, query, {
        fuzzy: true,
        nodeText: () => 'internal'
      }).map(({ key }) => key)
    for (const term of [
      'gatway',
      'gatewaay',
      'gatxway',
      'gateawy',
      'gatewa',
      'gat'
    ]) {
      expect(keys(`${term} SERVICE INTERNAL`)).toEqual(['node:service'])
    }
    expect(keys('CAFE\u0301 gateawy')).toEqual(['node:service'])
    expect(keys('cafw gateawy')).toEqual(['node:service'])
    expect(keys('𐐀bd')).toEqual(['node:service'])
    expect(keys('gaetawy')).toEqual([])
    expect(keys('gateawy missing')).toEqual([])
    expect(keys('gt')).toEqual([])
    expect(keys('cafy')).toEqual(['node:service'])
    expect(keys('internl')).toEqual([])
    expect(
      searchGraph(graph, 'gatway', { fuzzy: true, nodeFilter: () => false })
    ).toEqual([])
    engine.destroy()
  })

  it('stops fuzzy work at fixed limits while still finding later exact matches', () => {
    const term = 'x'.repeat(33)
    const engine = createGraphEngine({
      graph: {
        nodes: [
          ...Array.from({ length: 999 }, (_, index) => ({
            id: index,
            label: 'Other'
          })),
          { id: 'last-eligible', label: 'Gateway' },
          { id: 'over-budget', label: 'Gateway' },
          { id: 'long-label', label: `${'x'.repeat(256)} Gateway` },
          { id: 'long-word', label: `${term.slice(0, -1)}y` },
          { id: 'exact', label: 'Gatway a b c d e f g h' }
        ],
        edges: []
      }
    })
    const graph = engine.snapshot()
    const keys = (query: string) =>
      searchGraph(graph, query, { fuzzy: true }).map(({ key }) => key)
    expect(keys('gatway')).toEqual(['node:exact', 'node:last-eligible'])
    expect(keys('gatway a b c d e f g h')).toEqual(['node:exact'])
    expect(keys(`${' '.repeat(256)}gatway`)).toEqual(['node:exact'])
    expect(
      searchGraph(graph, 'gatway', {
        fuzzy: true,
        nodeFilter: ({ id }) => id === 'long-label'
      })
    ).toEqual([])
    expect(
      searchGraph(graph, term, {
        fuzzy: true,
        nodeFilter: ({ id }) => id === 'long-word'
      })
    ).toEqual([])
    engine.destroy()
  })

  it('checks each raw term once and retains supporting exact hits beyond 4 MiB', () => {
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'service', label: 'Gateway' }], edges: [] }
    })
    const graph = engine.snapshot()
    const context = `${'x'.repeat(4 * 1024 * 1024)} tail`
    const includes = String.prototype.includes
    function inspect(query: string, fuzzy: boolean) {
      const fullTextChecks: string[] = []
      const spy = vi
        .spyOn(String.prototype, 'includes')
        .mockImplementation(function (this: string, token, position) {
          if (this.length >= context.length) fullTextChecks.push(token)
          return includes.call(this, token, position)
        })
      try {
        const results = searchGraph(graph, query, {
          fuzzy,
          nodeText: () => context
        })
        return { fullTextChecks, keys: results.map(({ key }) => key) }
      } finally {
        spy.mockRestore()
      }
    }
    for (const query of [
      'tail gatway',
      'gatway tail',
      'tail gateway',
      'gateway tail'
    ]) {
      expect(inspect(query, true)).toEqual({
        fullTextChecks: query.split(' '),
        keys: ['node:service']
      })
    }
    for (const query of ['tail gateway', 'gateway tail']) {
      expect(inspect(query, false)).toEqual(inspect(query, true))
    }
    expect(inspect('gatway tail', false)).toEqual({
      fullTextChecks: ['gatway'],
      keys: []
    })
    engine.destroy()
  })

  it('short-circuits the exact scan whenever a label cannot use the fuzzy fallback', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'unlabeled' },
          { id: 'oversized', label: 'x'.repeat(257) },
          ...Array.from({ length: 999 }, (_, id) => ({ id, label: 'Other' })),
          { id: 'last-eligible', label: 'Gateway' },
          { id: 'over-budget', label: 'Gateway' }
        ],
        edges: []
      }
    })
    const context = 'x'.repeat(4 * 1024 * 1024)
    const terms = [
      'fluxa',
      'fluxb',
      'fluxc',
      'fluxd',
      'fluxe',
      'fluxf',
      'fluxg',
      'fluxh'
    ]
    const includes = String.prototype.includes
    function inspect(fuzzy: boolean) {
      const scans: Record<string, string[]> = {}
      const spy = vi
        .spyOn(String.prototype, 'includes')
        .mockImplementation(function (this: string, term, position) {
          if (this.length >= context.length) {
            const id = this.slice(0, this.indexOf(' '))
            const checked = (scans[id] ??= [])
            checked.push(term)
          }
          return includes.call(this, term, position)
        })
      try {
        const results = searchGraph(engine.snapshot(), terms.join(' '), {
          fuzzy,
          nodeText: ({ id }) => (typeof id === 'string' ? context : '')
        })
        return { results, scans }
      } finally {
        spy.mockRestore()
      }
    }
    const standard = inspect(false)
    expect(standard).toEqual({
      results: [],
      scans: {
        unlabeled: ['fluxa'],
        oversized: ['fluxa'],
        'last-eligible': ['fluxa'],
        'over-budget': ['fluxa']
      }
    })
    expect(inspect(true)).toEqual({
      results: [],
      scans: { ...standard.scans, 'last-eligible': terms }
    })
    engine.destroy()
  })

  it('ranks canonical label equivalence in the exact tier only when opted in', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'typo', label: 'Cafè' },
          { id: 'composed', label: 'Café' },
          { id: 'decomposed', label: 'Cafe\u0301' },
          { id: 'short', label: 'Å' },
          { id: 'only-in-id-A\u030A', label: 'Unrelated' }
        ],
        edges: []
      }
    })
    const graph = engine.snapshot()
    const keys = (query: string, fuzzy = false) =>
      searchGraph(graph, query, { fuzzy }).map(({ key }) => key)
    expect(keys('CAFE\u0301')).toEqual(['node:decomposed'])
    expect(keys('Café')).toEqual(['node:composed'])
    const ranked = ['node:composed', 'node:decomposed', 'node:typo']
    expect(keys('CAFE\u0301', true)).toEqual(ranked)
    expect(keys('Café', true)).toEqual(ranked)
    expect(keys('A\u030A', true)).toEqual([
      'node:short',
      'node:only-in-id-A\u030A'
    ])
    expect(keys('Å', true)).toEqual(['node:short'])
    engine.destroy()
  })

  it('ranks NFC and NFD label matches identically with an exact term at the end of long context', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'typo', label: 'Cafè' },
          { id: 'composed', label: 'Café' },
          { id: 'decomposed', label: 'Cafe\u0301' }
        ],
        edges: []
      }
    })
    const graph = engine.snapshot()
    const nodeText = () => `${'x'.repeat(4096)} tail`
    const keys = (query: string, fuzzy: boolean) =>
      searchGraph(graph, query, { fuzzy, nodeText }).map(({ key }) => key)
    const ranked = ['node:composed', 'node:decomposed', 'node:typo']
    for (const [label, exact] of [
      ['Café', 'node:composed'],
      ['Cafe\u0301', 'node:decomposed']
    ]) {
      for (const query of [`tail ${label}`, `${label} tail`]) {
        expect(keys(query, false)).toEqual([exact])
        expect(keys(query, true)).toEqual(ranked)
      }
    }
    engine.destroy()
  })

  it('explains hidden matches, disables their activation and retains their selection', () => {
    const engine = fixture()
    engine.setInteractionState({ selectedNodeIds: ['legacy'] })
    engine.setViewFilters([
      {
        id: 'active',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'legacy'
      }
    ])
    const controller = createGraphExploration(engine)
    controller.setQuery('legacy')
    expect(controller.getState()).toMatchObject({
      visibleCount: 0,
      hiddenCount: 1,
      selectedCount: 1
    })
    expect(controller.getState().items[0]).toMatchObject({
      visible: false,
      selected: true,
      hiddenReason: expect.stringContaining('Hidden')
    })
    expect(controller.focus({ type: 'node', nodeId: 'legacy' })).toBe(false)
    expect(controller.select({ type: 'node', nodeId: 'legacy' })).toBe(false)
    expect(engine.getInteractionState().focusedNodeId).toBeNull()
    controller.destroy()
    engine.destroy()
  })

  it('keeps node/edge identities and focus/selection independent; suppresses redundant writes', () => {
    const engine = fixture()
    const controller = createGraphExploration(engine)
    let writes = 0
    const set = engine.setInteractionState.bind(engine)
    engine.setInteractionState = (state) => {
      writes++
      return set(state)
    }
    expect(controller.select({ type: 'node', nodeId: '1' }, true)).toBe(true)
    expect(controller.select({ type: 'node', nodeId: 1 }, true)).toBe(true)
    expect(controller.focus({ type: 'edge', edgeId: '1' })).toBe(true)
    expect(controller.focus({ type: 'edge', edgeId: 1 })).toBe(true)
    expect(writes).toBe(2)
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [1],
      selectedEdgeIds: [],
      focusedNodeId: null,
      focusedEdgeId: 1
    })
    controller.setQuery('Web')
    expect(engine.getInteractionState().focusedEdgeId).toBe(1)
    controller.destroy()
    engine.destroy()
  })

  it('moves vanished focus to a surviving item; deletes removed selection and clears empty views', () => {
    const engine = fixture()
    const controller = createGraphExploration(engine)
    controller.focus({ type: 'node', nodeId: 'web' })
    controller.select({ type: 'node', nodeId: 'web' }, true)
    engine.setViewFilters([
      {
        id: 'hide',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'web'
      }
    ])
    controller.refresh()
    expect(controller.getState().focus).toEqual({
      type: 'node',
      nodeId: 'legacy'
    })
    expect(controller.getState().selectedCount).toBe(1)
    engine.store.removeNode('web')
    controller.refresh()
    expect(controller.getState().selectedCount).toBe(0)
    engine.setViewFilters([
      { id: 'none', kind: 'node-filter', predicate: () => false }
    ])
    controller.refresh()
    expect(controller.getState().focus).toBeNull()
    controller.destroy()
    engine.destroy()
  })

  it('handles stale views and recovery without activating last committed items', () => {
    const engine = fixture()
    const controller = createGraphExploration(engine)
    controller.focus({ type: 'node', nodeId: 1 })
    let broken = false
    engine.setViewFilters([
      {
        id: 'dynamic',
        kind: 'node-filter',
        predicate: () => {
          if (broken) throw new Error('bad filter')
          return true
        }
      }
    ])
    broken = true
    engine.refreshView()
    controller.refresh()
    expect(controller.getState()).toMatchObject({
      stale: true,
      visibleCount: 0
    })
    expect(controller.focus({ type: 'node', nodeId: 1 })).toBe(false)
    broken = false
    engine.refreshView()
    controller.refresh()
    expect(controller.getState()).toMatchObject({
      stale: false,
      visibleCount: 4
    })
    controller.destroy()
    engine.destroy()
  })

  it('coalesces synchronous host notifications and reentrant query updates; disposes subscription once', () => {
    const engine = fixture()
    let notify: () => void = () => {}
    let cleaned = 0
    const controller = createGraphExploration(engine, {
      subscribe(refresh) {
        notify = refresh
        return () => {
          cleaned++
        }
      }
    })
    const set = engine.setInteractionState.bind(engine)
    engine.setInteractionState = (state) => {
      const next = set(state)
      notify()
      return next
    }
    controller.subscribe((state) => {
      if (state.query === 'api') controller.setQuery('web')
    })
    controller.setQuery('api')
    expect(controller.getState().query).toBe('web')
    controller.focus({ type: 'node', nodeId: 'web' })
    expect(controller.getState().focus).toEqual({ type: 'node', nodeId: 'web' })
    controller.destroy()
    controller.destroy()
    notify()
    expect(cleaned).toBe(1)
    expect(() => controller.setQuery('')).toThrow('destroyed')
    engine.destroy()
  })
})
