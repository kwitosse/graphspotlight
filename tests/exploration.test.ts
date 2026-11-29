import { describe, expect, it } from 'vitest'
import { createGraphEngine, groupViewNodeId } from '@graphspotlight/engine'
import {
  createGraphExploration,
  searchGraph
} from '@graphspotlight/interactions'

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
