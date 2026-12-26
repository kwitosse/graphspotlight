import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createSemanticZoomController,
  groupViewNodeId,
  projectGroupedInteraction,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import type { RenderSnapshot } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 100, y: 0 } },
    { id: 'outside', position: { x: 200, y: 0 } }
  ],
  edges: [
    { id: 'internal', source: 'a', target: 'b' },
    { id: 'ac', source: 'a', target: 'outside' },
    { id: 'bc', source: 'b', target: 'outside' }
  ]
}
const groups = [{ id: 'g', nodeIds: ['a', 'b'] }]
const fixture = () => createGraphEngine({ graph })

describe('semantic zoom controller', () => {
  it('advances grouping revision on publication even if a later observer makes the view stale', () => {
    let reject = false
    const engine = createGraphEngine({
      graph,
      viewFilters: [
        {
          id: 'guard',
          kind: 'node-filter',
          predicate: (node) => {
            if (reject || node.id === 'boom')
              throw new Error('predicate failed')
            return true
          }
        }
      ]
    })
    const initial = engine.getViewConfiguration().groupingRevision
    reject = true
    expect(engine.setViewGroups({ groups }).ok).toBe(false)
    expect(engine.getViewConfiguration().groupingRevision).toBe(initial)
    expect(engine.getViewConfiguration().grouping).toBeUndefined()
    reject = false
    let added = false
    engine.onLifecycle('view:changed', () => {
      if (!added) {
        added = true
        engine.store.addNode({ id: 'boom' })
      }
    })
    expect(engine.setViewGroups({ groups }).ok).toBe(true)
    expect(engine.getViewConfiguration().groupingRevision).toBe(initial + 1)
    expect(engine.getViewConfiguration().grouping?.groups[0].id).toBe('g')
    expect(engine.getViewState().status).toBe('stale')
    engine.destroy()
  })
  it('detects explicit equal-valued grouping publications but permits ordinary filter refreshes', () => {
    const engine = fixture(),
      controller = createSemanticZoomController(engine, { groups })
    const grouping = engine.getViewConfiguration().grouping
    const revision = engine.getViewConfiguration().groupingRevision
    engine.setViewFilters([
      { id: 'keep', kind: 'node-filter', predicate: () => true }
    ])
    engine.store.updateNodeData('outside', {})
    expect(controller.getState().status).toBe('active')
    expect(engine.getViewConfiguration().groupingRevision).toBe(revision)
    engine.setViewConfiguration(engine.getViewConfiguration().filters, grouping)
    engine.store.updateNodeData('outside', {})
    expect(controller.getState()).toMatchObject({
      status: 'suspended',
      reason: 'external-grouping'
    })
    controller.dispose()
    engine.destroy()
  })
  it('uses hysteresis without source/camera/layout changes or jitter publications', () => {
    const engine = fixture(),
      layout = vi.spyOn(engine, 'runLayout')
    engine.setViewport({ zoom: 0.4 })
    const source = engine.snapshot(),
      camera = engine.getViewport()
    const controller = createSemanticZoomController(engine, { groups })
    expect(controller.getState()).toMatchObject({
      mode: 'overview',
      status: 'active',
      collapsedGroupIds: ['g']
    })
    expect(engine.getViewport()).toBe(camera)
    const version = engine.viewSnapshot().view!.version
    for (const zoom of [0.51, 0.6, 0.79, 0.65]) {
      engine.setViewport({ zoom })
      controller.refresh()
      expect(controller.getState().mode).toBe('overview')
    }
    expect(engine.viewSnapshot().view!.version).toBe(version)
    engine.setViewport({ zoom: 0.8 })
    controller.refresh()
    expect(controller.getState().mode).toBe('detail')
    for (const zoom of [0.79, 0.6, 0.51]) {
      engine.setViewport({ zoom })
      controller.refresh()
      expect(controller.getState().mode).toBe('detail')
    }
    engine.setViewport({ zoom: 0.5 })
    controller.refresh()
    expect(controller.getState().mode).toBe('overview')
    expect(engine.snapshot().nodes).toBe(source.nodes)
    expect(engine.snapshot().edges).toBe(source.edges)
    expect(engine.store.getVersion()).toBe(source.version)
    expect(layout).not.toHaveBeenCalled()
    controller.dispose()
    engine.destroy()
  })
  it('gives ordered explicit hierarchy overrides priority over automatic mode', () => {
    const engine = fixture()
    engine.setViewport({ zoom: 0.3 })
    const hierarchy = [
      { id: 'root' },
      { id: 'child', parentId: 'root', nodeIds: ['a', 'b'] }
    ]
    const controller = createSemanticZoomController(engine, {
      groups: hierarchy
    })
    controller.setManualStates([{ groupId: 'child', state: 'expanded' }])
    expect(controller.getState().collapsedGroupIds).toEqual([])
    controller.setManualStates([{ groupId: 'root', state: 'collapsed' }])
    expect(controller.getState().collapsedGroupIds).toEqual(['root'])
    controller.setManualStates([{ groupId: 'child', state: 'expanded' }])
    expect(controller.getState().collapsedGroupIds).toEqual([])
    controller.clearManualOverrides()
    engine.setViewport({ zoom: 1 })
    controller.refresh()
    controller.setManualStates([{ groupId: 'child', state: 'collapsed' }])
    expect(controller.getState().collapsedGroupIds).toEqual(['child'])
    controller.setManualStates([{ groupId: 'child', state: 'auto' }])
    expect(controller.getState().collapsedGroupIds).toEqual([])
    expect(() =>
      controller.setManualStates([
        { groupId: 'child', state: 'collapsed' },
        { groupId: 'missing', state: 'expanded' }
      ])
    ).toThrow()
    expect(controller.getState().manualOverrides).toEqual([])
    controller.dispose()
    engine.destroy()
  })
  it('refreshes new source data without reassigning ungrouped nodes or losing exact edges', () => {
    const engine = fixture()
    engine.setViewport({ zoom: 0.3 })
    const controller = createSemanticZoomController(engine, { groups })
    engine.store.addNode({ id: 'new' })
    expect(controller.getState().sourceVersion).toBe(engine.store.getVersion())
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toContain('new')
    expect(
      engine
        .viewSnapshot()
        .provenance.edges.find((edge) => edge.kind === 'aggregate')
        ?.sourceEdgeKeys
    ).toEqual(['ac', 'bc'])
    controller.setGroups([{ id: 'g', nodeIds: ['a', 'b', 'new'] }])
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).not.toContain(
      'new'
    )
    controller.dispose()
    engine.destroy()
  })
  it('suspends external grouping ownership instead of undoing a restored app view', () => {
    const engine = fixture(),
      controller = createSemanticZoomController(engine, { groups })
    engine.setViewGroups({
      groups: [{ id: 'external', nodeIds: ['a'] }],
      collapsedGroupIds: ['external']
    })
    engine.store.updateNodeData('outside', { independent: true })
    expect(controller.getState()).toMatchObject({
      status: 'suspended',
      reason: 'external-grouping'
    })
    expect(engine.getViewConfiguration().grouping?.groups[0].id).toBe(
      'external'
    )
    controller.resume()
    expect(engine.getViewConfiguration().grouping?.groups[0].id).toBe('g')
    controller.suspend()
    engine.setViewport({ zoom: 0.2 })
    engine.store.updateNodeData('outside', {})
    expect(controller.getState()).toMatchObject({
      status: 'suspended',
      reason: 'paused'
    })
    controller.resume()
    expect(controller.getState().mode).toBe('overview')
    controller.dispose()
    engine.destroy()
  })
  it('handles one reentrant source update with bounded follow-up work', () => {
    const engine = fixture(),
      controller = createSemanticZoomController(engine, { groups })
    let updated = false
    engine.onLifecycle('view:changed', () => {
      if (!updated) {
        updated = true
        engine.store.addNode({ id: 'reentrant' })
      }
    })
    engine.setViewport({ zoom: 0.2 })
    controller.refresh()
    expect(controller.getState().status).toBe('active')
    expect(engine.store.getNode('reentrant')).toBeDefined()
    expect(controller.getState().sourceVersion).toBe(engine.store.getVersion())
    controller.dispose()
    engine.destroy()
  })
  it('stops repeated reentrant override changes at the refresh budget and recovers explicitly', () => {
    const engine = fixture(),
      controller = createSemanticZoomController(engine, {
        groups,
        maxRefreshPasses: 2
      })
    let count = 0
    const unsubscribe = engine.onLifecycle('view:changed', () => {
      count++
      controller.setManualStates([
        { groupId: 'g', state: count % 2 ? 'expanded' : 'collapsed' }
      ])
    })
    controller.setManualStates([{ groupId: 'g', state: 'collapsed' }])
    expect(
      controller
        .getState()
        .manualOverrides.map(({ groupId, state }) => [groupId, state])
    ).toContainEqual(['g', 'collapsed'])
    const failed = controller.getState()
    expect(failed.status).toBe('error')
    expect(failed.error).toBeInstanceOf(Error)
    expect(count).toBe(2)
    unsubscribe()
    engine.store.updateNodeData('outside', {})
    expect(count).toBe(2)
    expect(controller.getState().status).toBe('error')
    controller.resume()
    expect(controller.getState().status).toBe('active')
    controller.dispose()
    engine.destroy()
  })
  it('reports reentrant external grouping as an error without automatic ownership fights', () => {
    const engine = fixture()
    let replaced = false
    const unsubscribe = engine.onLifecycle('view:changed', () => {
      if (!replaced) {
        replaced = true
        engine.setViewGroups({ groups: [{ id: 'external' }] })
      }
    })
    const controller = createSemanticZoomController(engine, { groups })
    expect(controller.getState().status).toBe('error')
    expect(engine.getViewConfiguration().grouping?.groups[0].id).toBe(
      'external'
    )
    unsubscribe()
    controller.resume()
    expect(controller.getState().status).toBe('active')
    controller.dispose()
    engine.destroy()
  })
  it('keeps canonical source intent and app highlights unchanged across both modes', () => {
    const engine = fixture()
    engine.setInteractionState({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ac'],
      focusedNodeId: 'a',
      focusedEdgeId: 'ac',
      highlightedNodeIds: ['b'],
      highlightedEdgeIds: ['bc']
    })
    const before = engine.getInteractionState()
    engine.setViewport({ zoom: 0.2 })
    const controller = createSemanticZoomController(engine, { groups })
    expect(engine.getInteractionState()).toBe(before)
    const render = projectGroupedInteraction(before, engine.viewSnapshot())
    expect(render.selectedNodeIds).toEqual([groupViewNodeId('g')])
    expect(render.focusedNodeId).toBe(groupViewNodeId('g'))
    expect(render.selectedEdgeIds).toEqual([engine.viewSnapshot().edges[0].id])
    expect(render.highlightedNodeIds).toEqual([groupViewNodeId('g')])
    expect(render.highlightedEdgeIds).toEqual([
      engine.viewSnapshot().edges[0].id
    ])
    expect(engine.getInteractionState().highlightedNodeIds).toEqual(['b'])
    engine.setViewport({ zoom: 1 })
    controller.refresh()
    expect(engine.getInteractionState()).toBe(before)
    controller.dispose()
    engine.destroy()
  })
  it('lights up a closed group on a highlighted path and nothing else', () => {
    const ids = ['s', 'a', 'b', 't', 'far']
    const engine = createGraphEngine({
      graph: {
        nodes: ids.map((id, x) => ({ id, position: { x: x * 100, y: 0 } })),
        edges: [
          { id: 'sa', source: 's', target: 'a' },
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bt', source: 'b', target: 't' },
          { id: 'b-far', source: 'b', target: 'far' }
        ]
      },
      viewGroups: { groups, collapsedGroupIds: ['g'] }
    })
    const shown = (
      highlightedNodeIds: string[],
      highlightedEdgeIds: string[]
    ) =>
      projectGroupedInteraction(
        {
          ...engine.getInteractionState(),
          highlightedNodeIds,
          highlightedEdgeIds
        },
        engine.viewSnapshot()
      )
    const group = groupViewNodeId('g')
    const between = (source: string, target: string) =>
      engine
        .viewSnapshot()
        .edges.find((edge) => edge.source === source && edge.target === target)!
        .id
    const path = shown(['s', 'a', 'b', 't'], ['sa', 'ab', 'bt'])
    expect(path.highlightedNodeIds).toEqual(['s', group, 't'])
    expect(path.highlightedEdgeIds).toEqual([
      between('s', group),
      between(group, 't')
    ])
    // An edge inside the group has no line of its own.
    const inside = shown([], ['ab'])
    expect(inside.highlightedNodeIds).toEqual([group])
    expect(inside.highlightedEdgeIds).toEqual([])
    engine.destroy()
  })
  it('retires explicit synthetic selection rather than selecting all original members', () => {
    const engine = fixture()
    engine.setViewport({ zoom: 0.2 })
    const controller = createSemanticZoomController(engine, { groups })
    engine.setInteractionState({
      selectedNodeIds: [groupViewNodeId('g')],
      selectedEdgeIds: [engine.viewSnapshot().edges[0].id],
      focusedNodeId: groupViewNodeId('g')
    })
    engine.setViewport({ zoom: 1 })
    controller.refresh()
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [],
      selectedEdgeIds: [],
      focusedNodeId: null
    })
    controller.dispose()
    engine.destroy()
  })
  it('uses mounted render hooks without an endless frame loop', () => {
    const callbacks = new Map<number, () => void>(),
      frames: RenderSnapshot[] = []
    let sequence = 0
    const renderer: GraphEngineRenderer = {
      mount: () => undefined,
      unmount: () => undefined,
      resize: () => undefined,
      render: (snapshot) => {
        frames.push(snapshot)
      },
      pick: () => null
    }
    const engine = createGraphEngine({
      graph,
      renderer,
      resizeObserverFactory: null,
      renderScheduler: {
        schedule: (callback) => {
          const id = ++sequence
          callbacks.set(id, callback)
          return id
        },
        cancel: (id) => {
          callbacks.delete(Number(id))
        }
      }
    })
    const controller = createSemanticZoomController(engine, {
      groups,
      maxRefreshPasses: 1
    })
    const flush = () => {
      let count = 0
      while (callbacks.size) {
        if (++count > 5) throw new Error('Frame feedback loop')
        const [id, callback] = callbacks.entries().next().value!
        callbacks.delete(id)
        callback()
      }
    }
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    flush()
    engine.setViewport({ zoom: 0.2 })
    flush()
    expect(controller.getState()).toMatchObject({
      status: 'active',
      mode: 'overview'
    })
    expect(frames[frames.length - 1].nodes.map((node) => node.id)).toContain(
      groupViewNodeId('g')
    )
    controller.dispose()
    engine.destroy()
  })
  it('disposes hooks and leaves published grouping intact', () => {
    const engine = fixture(),
      controller = createSemanticZoomController(engine, { groups })
    const config = engine.getViewConfiguration().grouping
    controller.dispose()
    controller.dispose()
    engine.store.addNode({ id: 'later' })
    expect(controller.getState().status).toBe('disposed')
    expect(engine.getViewConfiguration().grouping).toEqual(config)
    expect(() => controller.refresh()).toThrow(/disposed/)
    engine.destroy()
  })
  it.each([
    { overviewBelow: 0 },
    { overviewBelow: 1, detailAbove: 0.5 },
    { detailAbove: Infinity },
    { maxRefreshPasses: 0 },
    { maxRefreshPasses: 9 }
  ])('rejects invalid thresholds/work limits %s', (options) => {
    const engine = fixture()
    expect(() =>
      createSemanticZoomController(engine, { groups, ...options })
    ).toThrow()
    engine.destroy()
  })
})

describe('render-only grouped interaction projection', () => {
  it('supplies projected source focus to the renderer while the public engine state stays canonical', () => {
    const frames: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: () => undefined,
      unmount: () => undefined,
      resize: () => undefined,
      render: (snapshot) => {
        frames.push(snapshot)
      },
      pick: () => null
    }
    const engine = createGraphEngine({
      graph,
      renderer,
      viewGroups: { groups, collapsedGroupIds: ['g'] },
      interaction: {
        selectedNodeIds: ['a'],
        focusedNodeId: 'a',
        highlightedNodeIds: ['outside']
      }
    })
    const canonical = engine.getInteractionState()
    engine.render()
    expect(frames[0].interaction).toMatchObject({
      selectedNodeIds: [groupViewNodeId('g')],
      focusedNodeId: groupViewNodeId('g'),
      highlightedNodeIds: ['outside']
    })
    expect(engine.getInteractionState()).toBe(canonical)
    expect(canonical.focusedNodeId).toBe('a')
    engine.destroy()
  })
  it('projects internal source edge focus/selection onto its containing group only in the render state', () => {
    const engine = fixture()
    engine.setViewGroups({ groups, collapsedGroupIds: ['g'] })
    engine.setInteractionState({
      selectedEdgeIds: ['internal'],
      focusedEdgeId: 'internal',
      highlightedNodeIds: ['outside']
    })
    const original = engine.getInteractionState(),
      projected = projectGroupedInteraction(original, engine.viewSnapshot())
    expect(projected).toMatchObject({
      selectedNodeIds: [groupViewNodeId('g')],
      selectedEdgeIds: [],
      focusedNodeId: groupViewNodeId('g'),
      focusedEdgeId: null,
      highlightedNodeIds: ['outside']
    })
    expect(engine.getInteractionState()).toBe(original)
    expect(original.selectedNodeIds).toEqual([])
    engine.destroy()
  })
  it('never projects filtered-away originals through an unrelated visible group', () => {
    const engine = fixture()
    engine.setViewConfiguration(
      [
        {
          id: 'exclude-a',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'a'
        }
      ],
      { groups, collapsedGroupIds: ['g'] }
    )
    engine.setInteractionState({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['ac'],
      focusedNodeId: 'a',
      hoveredNodeId: 'a',
      draggingNodeId: 'a'
    })
    expect(
      projectGroupedInteraction(
        engine.getInteractionState(),
        engine.viewSnapshot()
      )
    ).toMatchObject({
      selectedNodeIds: [],
      selectedEdgeIds: [],
      focusedNodeId: null,
      hoveredNodeId: null,
      draggingNodeId: null
    })
    engine.destroy()
  })
  it('preserves the unfiltered identity fast path and unchanged visible grouped state', () => {
    const engine = fixture(),
      original = engine.getInteractionState()
    expect(projectGroupedInteraction(original, engine.viewSnapshot())).toBe(
      original
    )
    engine.setViewGroups({ groups, collapsedGroupIds: ['g'] })
    engine.setInteractionState({
      selectedNodeIds: ['outside'],
      focusedNodeId: 'outside'
    })
    const visible = engine.getInteractionState()
    expect(projectGroupedInteraction(visible, engine.viewSnapshot())).toBe(
      visible
    )
    engine.destroy()
  })
})
