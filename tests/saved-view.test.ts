import { describe, expect, it } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createGraphEngine,
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  createSavedViewHistory,
  groupViewNodeId,
  SavedViewRestoreError,
  type SavedView,
  type SavedViewFilterCodec
} from '@graphspotlight/engine'

const fixture = () =>
  createGraphEngine({
    store: createGraphStore<unknown>({
      nodes: [
        {
          id: 1,
          label: 'A',
          data: { untouched: true },
          attributes: { color: 'red' },
          position: { x: 10, y: 20 }
        },
        { id: 'b', position: { x: 80, y: 20 } },
        { id: 'c', position: { x: 150, y: 20 } }
      ],
      edges: [
        { id: 'ab', source: 1, target: 'b' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    })
  })
type EditableView = {
  camera: { center: { x: number; y: number }; zoom: number }
  sourcePositions: {
    id: string | number
    position: { x: number; y: number } | null
  }[]
  syntheticPositions: {
    id: string | number
    position: { x: number; y: number } | null
  }[]
  filters: { id: string; codecId: string; enabled: boolean; config: unknown }[]
  grouping: unknown
  interaction: { selectedNodeIds: (string | number)[] }
  layoutId: string | null
}
const clone = (state: SavedView): EditableView =>
  JSON.parse(JSON.stringify(state))
const codec: SavedViewFilterCodec = {
  id: 'exclude-node',
  encode: () => ({ exclude: 'b' }),
  decode: (config, descriptor) => ({
    id: descriptor.id,
    kind: 'node-filter',
    predicate: (node) =>
      String(node.id) !== String((config as { exclude: string }).exclude)
  })
}
const options = {
  codecs: [codec],
  filterCodecIds: { hide: codec.id },
  layoutIds: ['circular']
}

describe('saved exploration views', () => {
  it('captures JSON-only immutable state without freezing callbacks or source data', () => {
    const engine = fixture(),
      predicate = () => true
    engine.setViewConfiguration(
      [{ id: 'hide', kind: 'node-filter', predicate }],
      {
        groups: [
          { id: 'g', nodeIds: [1], attributes: { nested: { value: 'safe' } } }
        ]
      }
    )
    const state = captureSavedView(engine, { ...options, layoutId: 'circular' })
    expect(parseSavedView(JSON.stringify(state))).toEqual(state)
    expect(Object.isFrozen(state.sourcePositions)).toBe(true)
    expect(Object.isFrozen(state.grouping!.groups[0].attributes!.nested)).toBe(
      true
    )
    expect(Object.isFrozen(predicate)).toBe(false)
    expect(state).not.toHaveProperty('nodes')
    expect(JSON.stringify(state)).not.toContain('untouched')
    const configuration = engine.getViewConfiguration()
    expect(Object.isFrozen(configuration.filters)).toBe(true)
    expect(
      Object.isFrozen(configuration.grouping!.groups[0].attributes!.nested)
    ).toBe(true)
    engine.destroy()
  })
  it('restores camera, positions, groups, synthetic selection/focus and app layout metadata', () => {
    const engine = fixture()
    const grouping = {
      groups: [{ id: 'g', nodeIds: [1, 'b'] }],
      collapsedGroupIds: ['g']
    }
    engine.setViewGroups(grouping)
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('g'), position: { x: 220, y: 140 } }
    ])
    const aggregate = engine.viewSnapshot().edges[0].id
    engine.setInteractionState({
      selectedNodeIds: [groupViewNodeId('g')],
      selectedEdgeIds: [aggregate],
      focusedNodeId: groupViewNodeId('g'),
      focusedEdgeId: aggregate
    })
    engine.setViewport({ center: { x: 50, y: 60 }, zoom: 2 })
    const state = captureSavedView(engine, {
      layoutIds: ['circular'],
      layoutId: 'circular'
    })
    const data = engine.store.getNode(1)!.data,
      attributes = engine.store.getNode(1)!.attributes
    engine.setViewGroups(undefined)
    engine.store.updateNodePosition(1, { x: 999, y: 999 })
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    const result = restoreSavedView(engine, state, { layoutIds: ['circular'] })
    expect(result.layoutId).toBe('circular')
    expect(engine.getViewport()).toMatchObject(state.camera)
    expect(engine.store.getNode(1)?.position).toEqual({ x: 10, y: 20 })
    expect(
      engine
        .viewSnapshot()
        .nodes.find((node) => node.id === groupViewNodeId('g'))?.position
    ).toEqual({ x: 220, y: 140 })
    expect(engine.getInteractionState()).toMatchObject(state.interaction)
    expect(engine.store.getNode(1)?.data).toBe(data)
    expect(engine.store.getNode(1)?.attributes).toBe(attributes)
    expect(engine.store.snapshot().edges.map((edge) => edge.id)).toEqual([
      'ab',
      'bc'
    ])
    engine.destroy()
  })
  it('captures/restores hidden synthetic positions independently of visibility', () => {
    const engine = fixture(),
      group = { groups: [{ id: 'g', nodeIds: [1, 'b'] }] }
    engine.setViewGroups({ ...group, collapsedGroupIds: ['g'] })
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('g'), position: { x: 17, y: 19 } }
    ])
    engine.setViewGroups(group)
    const state = captureSavedView(engine)
    expect(state.syntheticPositions).toContainEqual({
      id: groupViewNodeId('g'),
      position: { x: 17, y: 19 }
    })
    engine.setViewGroups(undefined)
    restoreSavedView(engine, state)
    engine.setViewGroups({ ...group, collapsedGroupIds: ['g'] })
    expect(
      engine
        .viewSnapshot()
        .nodes.find((node) => node.id === groupViewNodeId('g'))?.position
    ).toEqual({ x: 17, y: 19 })
    engine.destroy()
  })
  it('prunes missing source/group/selection IDs and restores against changed topology', () => {
    const engine = fixture()
    engine.setViewGroups({ groups: [{ id: 'g', nodeIds: [1, 'b'] }] })
    engine.setInteractionState({
      selectedNodeIds: [1, 'b'],
      selectedEdgeIds: ['ab'],
      focusedNodeId: 'b',
      focusedEdgeId: 'ab'
    })
    const state = captureSavedView(engine)
    engine.store.removeNode('b')
    engine.store.addNode({ id: 'later', data: { keep: true } })
    const result = restoreSavedView(engine, state)
    expect(result.missingNodeIds).toEqual(['b'])
    expect(result.missingEdgeIds).toEqual(['ab'])
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [1],
      selectedEdgeIds: [],
      focusedNodeId: null,
      focusedEdgeId: null
    })
    expect(engine.store.getNode('later')).toBeDefined()
    expect(engine.getViewConfiguration().grouping?.groups[0].nodeIds).toEqual([
      1
    ])
    engine.destroy()
  })
  it('canonicalizes stored numeric IDs and clamps zoom to current engine constraints', () => {
    const engine = fixture(),
      state = clone(captureSavedView(engine))
    state.sourcePositions[0].id = '1'
    state.interaction.selectedNodeIds = ['1']
    state.grouping = {
      groups: [{ id: 'alias', nodeIds: ['1'] }],
      collapsedGroupIds: []
    }
    state.camera.zoom = 10000
    const result = restoreSavedView(engine, state)
    expect(result.zoomClamped).toBe(true)
    expect(engine.getInteractionState().selectedNodeIds).toEqual([1])
    expect(engine.getViewConfiguration().grouping?.groups[0].nodeIds).toEqual([
      1
    ])
    expect(engine.getViewport().zoom).toBe(engine.getViewport().maxZoom)
    engine.destroy()
  })
  it('roundtrips registered filter config and rejects unknown codecs/layouts before mutation', () => {
    const engine = fixture()
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: () => true }
    ])
    const state = captureSavedView(engine, options)
    engine.setViewFilters([])
    restoreSavedView(engine, state, options)
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([1, 'c'])
    const invalid = clone(state)
    invalid.filters[0].codecId = 'unknown'
    const before = engine.store.snapshot(),
      camera = engine.getViewport(),
      configuration = engine.getViewConfiguration()
    expect(() => restoreSavedView(engine, invalid, options)).toThrow(
      /unknown codec/
    )
    expect(engine.store.snapshot().nodes).toBe(before.nodes)
    expect(engine.getViewport()).toBe(camera)
    expect(engine.getViewConfiguration().filters).toEqual(configuration.filters)
    invalid.filters = []
    invalid.layoutId = 'unknown'
    expect(() => restoreSavedView(engine, invalid, options)).toThrow(
      /unknown layoutId/
    )
    expect(() => captureSavedView(engine)).toThrow(/unregistered filter/)
    engine.destroy()
  })
  it('requires explicit migrations and revalidates the entire migrated result', () => {
    const engine = fixture(),
      old = { ...captureSavedView(engine), version: 0 }
    expect(() => parseSavedView(old)).toThrow(/version/)
    const migrated = parseSavedView(old, {
      migrate: (previous) => {
        expect(Object.isFrozen(previous)).toBe(true)
        return { ...(previous as object), version: 1 }
      }
    })
    expect(migrated.version).toBe(1)
    expect(() =>
      parseSavedView(old, { migrate: () => ({ version: 1 }) })
    ).toThrow()
    engine.destroy()
  })
  it.each(['camera', 'duplicates', 'groups', 'functions', 'synthetic'])(
    'rejects malformed %s state before publication',
    (kind) => {
      const engine = fixture(),
        state = clone(captureSavedView(engine)),
        before = engine.store.snapshot()
      if (kind === 'camera') state.camera.center.x = Infinity
      if (kind === 'duplicates')
        state.sourcePositions.push({ id: '1', position: null })
      if (kind === 'groups')
        state.grouping = {
          groups: [{ id: 'g', parentId: 'g', nodeIds: [] }],
          collapsedGroupIds: []
        }
      if (kind === 'functions')
        state.filters = [
          { id: 'bad', codecId: 'bad', enabled: true, config: () => true }
        ]
      if (kind === 'synthetic')
        state.syntheticPositions.push({ id: 'unknown', position: null })
      expect(() => restoreSavedView(engine, state)).toThrow()
      expect(engine.store.snapshot().nodes).toBe(before.nodes)
      engine.destroy()
    }
  )
  it('preflights predicate failures before applying saved positions', () => {
    const engine = fixture(),
      state = clone(captureSavedView(engine))
    state.filters = [{ id: 'bad', codecId: 'bad', enabled: true, config: null }]
    state.sourcePositions[0].position = { x: 900, y: 900 }
    expect(() =>
      restoreSavedView(engine, state, {
        codecs: [
          {
            id: 'bad',
            encode: () => null,
            decode: () => ({
              id: 'bad',
              kind: 'node-filter',
              predicate: () => {
                throw new Error('predicate failed')
              }
            })
          }
        ]
      })
    ).toThrow('predicate failed')
    expect(engine.store.getNode(1)?.position).toEqual({ x: 10, y: 20 })
    engine.destroy()
  })
  it('reports a post-publication observer failure without claiming position rollback', () => {
    const engine = fixture(),
      saved = captureSavedView(engine),
      error = new Error('observer failure')
    engine.store.updateNodePosition(1, { x: 90, y: 90 })
    const unsubscribe = engine.store.on('graph:changed', () => {
      throw error
    })
    let failure: SavedViewRestoreError | undefined
    try {
      restoreSavedView(engine, saved)
    } catch (caught) {
      failure = caught as SavedViewRestoreError
    }
    expect(failure).toBeInstanceOf(SavedViewRestoreError)
    expect(failure?.phase).toBe('positions')
    expect(failure?.cause).toBe(error)
    expect(engine.store.getNode(1)?.position).toEqual({ x: 10, y: 20 })
    unsubscribe()
    engine.destroy()
  })
  it('detects reentrant configuration changes during publication', () => {
    const engine = fixture(),
      state = captureSavedView(engine)
    let changed = false
    engine.onLifecycle('view:changed', () => {
      if (!changed) {
        changed = true
        engine.setViewGroups({ groups: [{ id: 'interference', nodeIds: [1] }] })
      }
    })
    expect(() => restoreSavedView(engine, state)).toThrow(SavedViewRestoreError)
    expect(engine.getViewConfiguration().grouping?.groups[0].id).toBe(
      'interference'
    )
    engine.destroy()
  })
  it('validates synthetic updates atomically without losing prior positions', () => {
    const engine = fixture(),
      groupId = groupViewNodeId('g')
    engine.setViewGroups({
      groups: [{ id: 'g', nodeIds: [1] }],
      collapsedGroupIds: ['g']
    })
    engine.setSyntheticNodePositions([
      { id: groupId, position: { x: 1, y: 2 } }
    ])
    expect(() =>
      engine.setSyntheticNodePositions([
        { id: groupId, position: { x: 9, y: 9 } },
        { id: 'missing', position: null }
      ])
    ).toThrow()
    expect(engine.getViewConfiguration().syntheticPositions).toEqual([
      { id: groupId, position: { x: 1, y: 2 } }
    ])
    engine.destroy()
  })
})

describe('bounded saved-view navigation', () => {
  it('retains the history cursor even when a failed back already published positions', () => {
    const engine = fixture(),
      history = createSavedViewHistory(engine)
    history.record()
    engine.store.updateNodePosition(1, { x: 90, y: 90 })
    history.record()
    const unsubscribe = engine.store.on('graph:changed', () => {
      throw new Error('observer failed after publication')
    })
    expect(() => history.back()).toThrow(SavedViewRestoreError)
    expect(history.getState().cursor).toBe(1)
    expect(engine.store.getNode(1)?.position).toEqual({ x: 10, y: 20 })
    unsubscribe()
    engine.destroy()
  })
  it('coalesces explicit gestures while preserving the pre-gesture entry', () => {
    const engine = fixture(),
      history = createSavedViewHistory(engine, { maxEntries: 3 })
    history.record()
    history.record({ gestureKey: 'pan' }) // unchanged gesture start must not replace baseline later
    engine.setViewport({ zoom: 2 })
    history.record({ gestureKey: 'pan' })
    engine.setViewport({ zoom: 3 })
    history.record({ gestureKey: 'pan' })
    expect(history.getState().entries).toHaveLength(2)
    history.back()
    expect(engine.getViewport().zoom).toBe(1)
    history.forward()
    expect(engine.getViewport().zoom).toBe(3)
    history.endGesture()
    engine.setViewport({ zoom: 4 })
    history.record({ gestureKey: 'pan' })
    expect(history.getState().entries).toHaveLength(3)
    history.back()
    engine.setViewport({ zoom: 5 })
    history.record()
    expect(history.getState().canForward).toBe(false)
    engine.setViewport({ zoom: 6 })
    history.record()
    expect(history.getState().entries).toHaveLength(3)
    expect(history.getState().cursor).toBe(2)
    engine.destroy()
  })
  it('bounds bookmarks, restores navigation and leaves business data intact', () => {
    const engine = fixture(),
      history = createSavedViewHistory(engine, {
        maxBookmarks: 1,
        layoutIds: ['circular']
      })
    const data = engine.store.getNode(1)!.data
    history.record({ layoutId: 'circular' })
    history.bookmark('home')
    expect(history.getBookmarks()[0].state.layoutId).toBe('circular')
    expect(history.getBookmarks()[0].id).toBe('home')
    expect(history.getState().layoutId).toBe('circular')
    expect(() => history.bookmark('overflow')).toThrow(/capacity/)
    engine.setViewport({ zoom: 2 })
    history.record()
    expect(history.getState().canBack).toBe(true)
    history.restoreBookmark('home')
    expect(engine.getViewport().zoom).toBe(1)
    history.back()
    expect(engine.getViewport().zoom).toBe(2)
    expect(engine.store.getNode(1)?.data).toBe(data)
    expect(Object.isFrozen(history.getBookmarks()[0].state.camera)).toBe(true)
    expect(history.deleteBookmark('home')).toBe(true)
    expect(() => history.restoreBookmark('home')).toThrow(/unknown bookmark/)
    engine.destroy()
  })
  it('retains the cursor and live state when back fails preflight', () => {
    const engine = fixture()
    let blocked = false
    const guarded = {
      ...codec,
      decode: (
        config: Parameters<typeof codec.decode>[0],
        descriptor: Parameters<typeof codec.decode>[1]
      ) => {
        if (blocked) throw new Error('decoder unavailable')
        return codec.decode(config, descriptor)
      }
    }
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: () => true }
    ])
    const history = createSavedViewHistory(engine, {
      ...options,
      codecs: [guarded]
    })
    history.record()
    engine.setViewport({ zoom: 2 })
    history.record()
    blocked = true
    expect(() => history.back()).toThrow('decoder unavailable')
    expect(history.getState().cursor).toBe(1)
    expect(engine.getViewport().zoom).toBe(2)
    blocked = false
    history.back()
    expect(history.getState().cursor).toBe(0)
    engine.destroy()
  })
  it.each([{ maxEntries: 0 }, { maxBookmarks: -1 }, { maxEntries: 1.5 }])(
    'rejects invalid history limits %s',
    (options) => {
      const engine = fixture()
      expect(() => createSavedViewHistory(engine, options)).toThrow()
      engine.destroy()
    }
  )

  it('captures a selection that names an item twice', () => {
    const engine = fixture()
    engine.setInteractionState({
      selectedNodeIds: [1, 'b', '1', 'b'],
      selectedEdgeIds: ['ab', 'ab']
    })
    expect(captureSavedView(engine).interaction).toMatchObject({
      selectedNodeIds: [1, 'b'],
      selectedEdgeIds: ['ab']
    })
  })
})
