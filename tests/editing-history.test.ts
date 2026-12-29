import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  createEdgeEditing,
  createEditHistory,
  type EditHistoryChange,
  type EditHistoryState,
  planDeleteEdges,
  planReconnect
} from '@graphspotlight/editing'

const ports = [
  { id: 'in', side: 'left', direction: 'in' },
  { id: 'out', side: 'right', direction: 'out' }
]
function fixture(): RawGraph<{ owner: string }, { cost: number }> {
  return {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, attributes: { ports } },
      { id: 'b', position: { x: 100, y: 0 }, attributes: { ports } },
      {
        id: 'c',
        label: 'C',
        data: { owner: 'ops' },
        position: { x: 100, y: 100 },
        attributes: { ports }
      }
    ],
    edges: [
      {
        id: 'ab',
        source: 'a',
        target: 'b',
        directed: true,
        label: 'link',
        data: { cost: 4 },
        attributes: { sourcePort: 'out', targetPort: 'in', tier: 'gold' }
      },
      {
        id: 'cb',
        source: 'c',
        target: 'b',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in' }
      }
    ]
  }
}
const describeEdge = (
  store: ReturnType<typeof createGraphStore>,
  id: string
) => {
  const edge = store.getEdge(id)
  return (
    edge && {
      source: edge.source,
      target: edge.target,
      label: edge.label,
      data: edge.data,
      attributes: edge.attributes
    }
  )
}

function expectMissedReplacementToResetHistory(
  direction: 'undo' | 'redo',
  replacement: 'load' | 'clear'
) {
  const store = createGraphStore(fixture())
  const history = createEditHistory(store)
  if (replacement === 'load') {
    history.apply('Move a', [
      { type: 'update-node-position', id: 'a', position: { x: 20, y: 0 } }
    ])
    if (direction === 'redo') expect(history.undo().ok).toBe(true)
  } else if (direction === 'undo') {
    history.apply('Add a node', [{ type: 'add-node', node: { id: 'owned' } }])
  } else {
    store.addNode({ id: 'owned' })
    history.apply('Remove a node', [{ type: 'remove-node', id: 'owned' }])
    expect(history.undo().ok).toBe(true)
  }

  const failure = new Error('Graph replacement listener failed')
  const replacementEvent =
    replacement === 'load' ? 'graph:loaded' : 'graph:cleared'
  let delivered = false
  store.on(replacementEvent, () => {
    throw failure
  })
  store.onAny((event) => {
    if (event.type === replacementEvent) delivered = true
  })
  const unlisten = store.on('graph:batch-applied', () => {
    unlisten()
    if (replacement === 'clear') {
      store.clear()
    } else {
      const graph = fixture()
      store.loadGraph({
        ...graph,
        nodes: graph.nodes.map((node) =>
          node.id === 'a' && direction === 'redo'
            ? { ...node, position: { x: 20, y: 0 } }
            : node
        )
      })
    }
  })

  const version = store.getVersion()
  let thrown: unknown
  try {
    history[direction]()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBe(failure)
  expect(delivered).toBe(false)
  expect(store.getVersion()).toBe(version + 2)
  const replaced = store.snapshot()
  if (replacement === 'clear') expect(replaced.nodes).toEqual([])
  else
    expect(store.getNode('a')?.position?.x).toBe(direction === 'undo' ? 0 : 20)

  const opposite = direction === 'undo' ? 'redo' : 'undo'
  expect(history[opposite]()).toMatchObject({ ok: false, reason: 'empty' })
  expect(store.snapshot()).toEqual(replaced)
  expect(history.getState()).toMatchObject({ undoCount: 0, redoCount: 0 })
}

describe('edit history', () => {
  it('restores rewires across added and removed endpoints in dependency order', () => {
    const store = createGraphStore({
      nodes: [{ id: 's' }, { id: 'a' }, { id: 'host' }],
      edges: [
        { id: 'sa', source: 's', target: 'a' },
        { id: 'parallel', source: 's', target: 'a' },
        { source: 'a', target: 'a', directed: false }
      ]
    })
    const loop = store.getEdges()[2]!
    const history = createEditHistory(store)
    const observed: { version: number; endpoints: string[] }[] = []
    store.on('graph:batch-applied', ({ version }) => {
      const edges = store.getEdges()
      observed.push({
        version,
        endpoints: edges.map(({ source, target }) => `${source}:${target}`)
      })
      for (const edge of edges) {
        expect(store.getNode(edge.source)).toBeDefined()
        expect(store.getNode(edge.target)).toBeDefined()
      }
    })

    const initialVersion = store.getVersion()
    history.apply('Replace endpoint', [
      { type: 'add-node', node: { id: 'z' } },
      { type: 'update-edge-endpoints', id: 'sa', source: 's', target: 'z' },
      {
        type: 'update-edge-endpoints',
        id: 'parallel',
        source: 's',
        target: 'z'
      },
      { type: 'remove-node', id: 'a' }
    ])
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge(loop.id)).toEqual(loop)
    expect(store.getNodes().map(({ id }) => id)).toEqual(['s', 'host', 'a'])
    expect(history.redo().ok).toBe(true)
    expect(store.getEdge(loop.id)).toBeUndefined()
    expect(observed).toEqual([
      { version: initialVersion + 1, endpoints: ['s:z', 's:z'] },
      { version: initialVersion + 2, endpoints: ['s:a', 's:a', 'a:a'] },
      { version: initialVersion + 3, endpoints: ['s:z', 's:z'] }
    ])
  })

  it('restores generated ID provenance after a rewire and preserves the ID sequence', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    const history = createEditHistory(store)
    history.apply('Add auto-ID link', [
      { type: 'add-edge', edge: { source: 'a', target: 'a' } }
    ])
    const previous = store.getEdges()[0]!
    history.apply('Move the link', [
      {
        type: 'update-edge-endpoints',
        id: previous.id,
        source: 'b',
        target: 'b'
      }
    ])
    history.apply('Delete auto-ID link', [
      { type: 'remove-edge', id: previous.id }
    ])
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge(previous.id)).toMatchObject({
      generatedId: true,
      source: 'b',
      target: 'b'
    })
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge(previous.id)).toEqual(previous)
    expect(history.undo().ok).toBe(true)
    expect(history.redo().ok).toBe(true)
    expect(store.getEdge(previous.id)).toEqual(previous)

    const control = createGraphStore({ nodes: [{ id: 'a' }, { id: 'b' }] })
    control.addEdge({ source: 'a', target: 'a' })
    control.addEdge({ source: 'a', target: 'a' })
    store.addEdge({ source: 'a', target: 'a' })
    expect(store.getEdges().map(({ id }) => id)).toEqual(
      control.getEdges().map(({ id }) => id)
    )
  })

  it.each(['batch', 'changed', 'any'] as const)(
    'keeps nested host updates out of apply through a %s observer',
    (kind) => {
      const store = createGraphStore(fixture())
      const history = createEditHistory(store)
      const listener = () => {
        stop()
        store.applyBatch(
          [{ type: 'update-node-label', id: 'c', label: 'host' }],
          { id: 'graphora-history:User action' }
        )
      }
      const stop =
        kind === 'any'
          ? store.onAny(listener)
          : kind === 'batch'
            ? store.on('graph:batch-applied', listener)
            : store.on('graph:changed', listener)
      history.apply('User action', [
        { type: 'update-edge-label', id: 'ab', label: 'user' }
      ])
      expect(history.undo().ok).toBe(true)
      expect(store.getEdge('ab')?.label).toBe('link')
      expect(store.getNode('c')?.label).toBe('host')
      expect(history.redo().ok).toBe(true)
      expect(store.getEdge('ab')?.label).toBe('user')
      expect(store.getNode('c')?.label).toBe('host')
    }
  )

  it('reports a conflict when a nested host write touches the same record', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const stop = store.on('graph:batch-applied', () => {
      stop()
      store.applyBatch([{ type: 'update-edge-label', id: 'ab', label: 'host' }])
    })
    history.apply('Edit link', [
      { type: 'update-edge-label', id: 'ab', label: 'user' }
    ])
    const afterHostUpdate = store.snapshot()
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.snapshot()).toEqual(afterHostUpdate)
  })

  it('includes nested mutations in an explicit transaction even when an observer throws', () => {
    const store = createGraphStore(fixture())
    const failure = new Error('nested observer')
    const stop = store.on('node:updated', () => {
      throw failure
    })
    const history = createEditHistory(store)
    const transaction = history.begin('Group user and host writes')
    const nest = store.on('graph:batch-applied', () => {
      nest()
      store.updateNodeData('c', { owner: 'host' })
    })
    expect(() =>
      store.applyBatch([{ type: 'update-edge-label', id: 'ab', label: 'user' }])
    ).toThrow(failure)
    stop()
    expect(transaction.end()).toMatchObject({
      nodes: [{ id: 'c' }],
      edges: [{ id: 'ab' }]
    })
    expect(history.undo().ok).toBe(true)
    expect(store.getNode('c')?.data).toEqual({ owner: 'ops' })
    expect(store.getEdge('ab')?.label).toBe('link')
    expect(history.redo().ok).toBe(true)
    expect(store.getNode('c')?.data).toEqual({ owner: 'host' })
  })

  it.each(['batch', 'changed', 'any'] as const)(
    'records a published apply when a %s observer throws',
    (kind) => {
      const store = createGraphStore(fixture())
      const history = createEditHistory(store)
      const failure = new Error('observer')
      const listener = () => {
        throw failure
      }
      const stop =
        kind === 'any'
          ? store.onAny(listener)
          : kind === 'batch'
            ? store.on('graph:batch-applied', listener)
            : store.on('graph:changed', listener)
      expect(() =>
        history.apply('Create node', [{ type: 'add-node', node: { id: 'z' } }])
      ).toThrow(failure)
      expect(history.getState()).toMatchObject({
        undoCount: 1,
        recording: false
      })
      expect(store.getNode('z')).toBeDefined()
      stop()
      expect(history.undo().ok).toBe(true)
      expect(store.getNode('z')).toBeUndefined()
    }
  )

  it('keeps the graph and history unchanged when a combined batch fails validation', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const graph = store.snapshot()
    const state = history.getState()
    expect(() =>
      history.apply('Invalid edit', [
        { type: 'add-node', node: { id: 'z' } },
        {
          type: 'update-edge-endpoints',
          id: 'ab',
          source: 'z',
          target: 'missing'
        }
      ])
    ).toThrow()
    expect(store.snapshot()).toEqual(graph)
    expect(history.getState()).toEqual(state)
  })

  it('keeps the redo stack after rolling back an explicit transaction', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    history.apply('Label edge', [
      { type: 'update-edge-label', id: 'ab', label: 'edited' }
    ])
    expect(history.undo().ok).toBe(true)
    const transaction = history.begin('Cancelled')
    store.applyBatch([
      { type: 'update-edge-label', id: 'ab', label: 'temporary' }
    ])
    transaction.rollback()
    expect(store.getEdge('ab')?.label).toBe('link')
    expect(history.redo().ok).toBe(true)
    expect(store.getEdge('ab')?.label).toBe('edited')
  })

  it('undoes and redoes a reconnect exactly, as single atomic batches', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const original = describeEdge(store, 'ab')
    const planned = planReconnect(store, {
      edgeId: 'ab',
      end: 'target',
      to: { nodeId: 'c', portId: 'in' }
    })
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    expect(history.commit(planned.plan).ok).toBe(true)
    const moved = describeEdge(store, 'ab')
    expect(moved?.target).toBe('c')
    expect(history.getState()).toMatchObject({
      canUndo: true,
      canRedo: false,
      undoLabel: 'Reconnect connection'
    })
    const version = store.getVersion()
    expect(history.undo()).toMatchObject({
      ok: true,
      label: 'Reconnect connection'
    })
    expect(store.getVersion()).toBe(version + 1)
    expect(describeEdge(store, 'ab')).toEqual(original)
    expect(history.getState()).toMatchObject({ canUndo: false, canRedo: true })
    expect(history.redo().ok).toBe(true)
    expect(describeEdge(store, 'ab')).toEqual(moved)
    expect(history.redo()).toMatchObject({ ok: false, reason: 'empty' })
  })

  it('restores deleted edges and removed nodes with identity, data and attributes', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const planned = planDeleteEdges(store, ['ab'])
    if (planned.ok) history.commit(planned.plan)
    expect(store.getEdge('ab')).toBeUndefined()
    history.undo()
    expect(describeEdge(store, 'ab')).toEqual({
      source: 'a',
      target: 'b',
      label: 'link',
      data: { cost: 4 },
      attributes: { sourcePort: 'out', targetPort: 'in', tier: 'gold' }
    })
    // Removing a node cascades its edges; undo restores all of them.
    history.apply('Remove C', [{ type: 'remove-node', id: 'c' }])
    expect(store.getEdge('cb')).toBeUndefined()
    expect(history.undo().ok).toBe(true)
    expect(store.getNode('c')).toMatchObject({
      label: 'C',
      data: { owner: 'ops' },
      position: { x: 100, y: 100 }
    })
    expect(store.getEdge('cb')).toMatchObject({ source: 'c', target: 'b' })
    expect(history.redo().ok).toBe(true)
    expect(store.getNode('c')).toBeUndefined()
  })

  it('records a node drag as one step and can roll a transaction back', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const drag = history.begin('Move A')
    expect(history.getState().recording).toBe(true)
    for (let x = 10; x <= 50; x += 10)
      store.updateNodePosition('a', { x, y: x })
    drag.end()
    expect(history.getState()).toMatchObject({ undoCount: 1, recording: false })
    history.undo()
    expect(store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
    history.redo()
    expect(store.getNode('a')!.position).toEqual({ x: 50, y: 50 })
    // A transaction without effective change records nothing.
    const noop = history.begin('Nothing')
    store.updateNodePosition('b', { x: 1, y: 1 })
    store.updateNodePosition('b', { x: 100, y: 0 })
    expect(noop.end()).toBeNull()
    expect(history.getState().undoCount).toBe(1)
    const cancelled = history.begin('Cancelled drag')
    store.updateNodePosition('c', { x: 300, y: 300 })
    cancelled.rollback()
    expect(store.getNode('c')!.position).toEqual({ x: 100, y: 100 })
    expect(history.getState().undoCount).toBe(1)
    expect(() => {
      history.begin('one')
      history.begin('two')
    }).toThrow('already open')
  })

  it('keeps unrelated external updates but refuses to overwrite newer data', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    history.apply('Label AB', [
      { type: 'update-edge-label', id: 'ab', label: 'renamed' }
    ])
    history.apply('Label CB', [
      { type: 'update-edge-label', id: 'cb', label: 'second' }
    ])
    // External, untracked change to an unrelated node.
    store.updateNodePosition('a', { x: 5, y: 5 })
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge('cb')!.label).toBeUndefined()
    expect(store.getNode('a')!.position).toEqual({ x: 5, y: 5 })
    // External change to an edge the remaining step touched.
    store.updateEdgeAttributes('ab', { tier: 'silver' })
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.getEdge('ab')!.label).toBe('renamed')
    expect(history.getState()).toMatchObject({ canUndo: false, canRedo: false })
  })

  it('resets on load, honors the limit and refuses undo during a transaction', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store, { limit: 2 })
    for (const label of ['one', 'two', 'three'])
      history.apply(label, [{ type: 'update-edge-label', id: 'ab', label }])
    expect(history.getState()).toMatchObject({
      undoCount: 2,
      undoLabel: 'three'
    })
    const open = history.begin('open')
    expect(history.undo()).toMatchObject({ ok: false, reason: 'busy' })
    open.end()
    store.loadGraph(fixture())
    expect(history.getState()).toMatchObject({ canUndo: false, canRedo: false })
    history.dispose()
    expect(() => history.undo()).toThrow('disposed')
  })

  it('records gestures and deletes made through the editing extension', async () => {
    const engine = createGraphEngine({ graph: fixture() })
    const history = createEditHistory(engine.store)
    const container = {
      style: { cursor: '' },
      addEventListener() {},
      removeEventListener() {}
    }
    const editing = createEdgeEditing({
      renderer: {
        addLayer: (layer) => ({
          id: layer.id,
          enabled: true,
          disposed: false,
          enable() {},
          disable() {},
          dispose() {}
        })
      },
      container: container as never,
      history
    })
    installGraphExtension(engine, editing)
    await editing.deleteEdges(['ab', 'cb'])
    expect(engine.store.getEdges()).toHaveLength(0)
    expect(history.getState().undoLabel).toBe('Delete connections')
    history.undo()
    expect(
      engine.store
        .getEdges()
        .map((edge) => edge.id)
        .sort()
    ).toEqual(['ab', 'cb'])
    engine.destroy()
  })

  it.each(['load', 'clear'] as const)(
    'preserves the original apply error when graph %s and history listeners both throw',
    (replacement) => {
      const store = createGraphStore(fixture())
      const history = createEditHistory(store)
      history.apply('First move', [
        { type: 'update-node-position', id: 'a', position: { x: 10, y: 0 } }
      ])
      history.apply('Second move', [
        { type: 'update-node-position', id: 'a', position: { x: 20, y: 0 } }
      ])
      expect(history.undo().ok).toBe(true)
      expect(history.getState()).toMatchObject({ undoCount: 1, redoCount: 1 })

      const replacementGraph = {
        nodes: [{ id: 'replacement', position: { x: 50, y: 10 } }]
      }
      const replacementEvent =
        replacement === 'load' ? 'graph:loaded' : 'graph:cleared'
      const graphFailure = new Error('Graph replacement listener failed')
      const historyFailure = new Error('History subscriber failed')
      const failures: Error[] = []
      const notifications: EditHistoryState[] = []

      store.on(replacementEvent, () => {
        failures.push(graphFailure)
        throw graphFailure
      })
      const unlisten = store.on('graph:batch-applied', () => {
        unlisten()
        if (replacement === 'load') store.loadGraph(replacementGraph)
        else store.clear()
      })
      history.onChange((state) => {
        if (state.recording) return
        notifications.push(state)
        failures.push(historyFailure)
        throw historyFailure
      })

      const version = store.getVersion()
      let thrown: unknown
      try {
        history.apply('Interrupted move', [
          { type: 'update-node-position', id: 'a', position: { x: 30, y: 0 } }
        ])
      } catch (error) {
        thrown = error
      }

      const expectedGraph = createGraphStore(
        replacement === 'load' ? replacementGraph : undefined
      ).snapshot()
      expect(store.snapshot()).toEqual({
        ...expectedGraph,
        version: version + 2
      })
      const emptyHistory = {
        canUndo: false,
        canRedo: false,
        undoLabel: null,
        redoLabel: null,
        undoCount: 0,
        redoCount: 0,
        recording: false
      }
      expect(notifications).toEqual([emptyHistory])
      expect(history.getState()).toEqual(emptyHistory)
      expect(failures).toEqual([graphFailure, historyFailure])
      expect(thrown).toBe(graphFailure)
    }
  )

  it('invalidates both stacks when a restore listener replaces the graph with the same IDs', () => {
    for (const listenerThrows of [false, true]) {
      const store = createGraphStore(fixture())
      const history = createEditHistory(store)
      history.apply('Change unrelated edge', [
        { type: 'update-edge-label', id: 'cb', label: 'earlier' }
      ])
      history.apply('Move a', [
        { type: 'update-node-position', id: 'a', position: { x: 20, y: 0 } }
      ])
      const failure = new Error('Listener failed after replacing the graph')
      const unlisten = store.on('graph:batch-applied', () => {
        unlisten()
        const restored = store.getNode('a')
        const replacement = fixture()
        store.loadGraph({
          ...replacement,
          nodes: [...replacement.nodes, { id: 'new-owner' }]
        })
        expect(store.getNode('a')).not.toBe(restored)
        if (listenerThrows) throw failure
      })
      if (listenerThrows) expect(() => history.undo()).toThrow(failure)
      else expect(history.undo().ok).toBe(true)
      expect(store.getNode('new-owner')).toBeDefined()
      expect(history.getState()).toMatchObject({ undoCount: 0, redoCount: 0 })
      expect(history.redo()).toMatchObject({ ok: false, reason: 'empty' })
      expect(store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    }
  })

  it('moves the history entry after publication even when an undo or redo listener throws', () => {
    for (const direction of ['undo', 'redo'] as const) {
      const store = createGraphStore(fixture())
      const history = createEditHistory(store)
      history.apply('Move a', [
        { type: 'update-node-position', id: 'a', position: { x: 20, y: 0 } }
      ])
      if (direction === 'redo') expect(history.undo().ok).toBe(true)
      const version = store.getVersion()
      const failure = new Error('Restore listener failed')
      const unlisten = store.on('graph:batch-applied', () => {
        unlisten()
        throw failure
      })
      let thrown: unknown
      try {
        history[direction]()
      } catch (error) {
        thrown = error
      }
      expect(thrown).toBe(failure)
      expect(store.getVersion()).toBe(version + 1)
      expect(store.getNode('a')?.position?.x).toBe(
        direction === 'undo' ? 0 : 20
      )
      expect(history.getState()).toMatchObject({
        undoCount: direction === 'undo' ? 0 : 1,
        redoCount: direction === 'undo' ? 1 : 0
      })
      const opposite = direction === 'undo' ? 'redo' : 'undo'
      expect(history[opposite]().ok).toBe(true)
      expect(store.getNode('a')?.position?.x).toBe(
        direction === 'undo' ? 20 : 0
      )
    }
  })

  it('reports a missing endpoint as a retryable conflict without publishing', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    history.apply('Remove AB', [{ type: 'remove-edge', id: 'ab' }])
    store.removeNode('b')
    const version = store.getVersion()
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.getVersion()).toBe(version)
    expect(history.getState()).toMatchObject({ undoCount: 1, redoCount: 0 })
    store.addNode({ id: 'b' })
    expect(history.undo().ok).toBe(true)
    expect(store.getEdge('ab')?.target).toBe('b')
  })

  it('refuses nested undo and redo while publishing a restore and preserves step order', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    history.apply('First move', [
      { type: 'update-node-position', id: 'a', position: { x: 10, y: 0 } }
    ])
    history.apply('Second move', [
      { type: 'update-node-position', id: 'a', position: { x: 20, y: 0 } }
    ])
    expect(history.undo().ok).toBe(true)
    for (const direction of ['undo', 'redo'] as const) {
      const unlisten = store.on('graph:batch-applied', () => {
        unlisten()
        expect(history.undo()).toMatchObject({ ok: false, reason: 'busy' })
        expect(history.redo()).toMatchObject({ ok: false, reason: 'busy' })
      })
      expect(history[direction]()).toMatchObject({
        ok: true,
        label: 'First move'
      })
      expect(store.getNode('a')?.position?.x).toBe(
        direction === 'undo' ? 0 : 10
      )
    }
    expect(history.redo()).toMatchObject({ ok: true, label: 'Second move' })
    expect(store.getNode('a')?.position?.x).toBe(20)
  })

  it('discards redo after an undo listener loads a replacement whose event throws', () => {
    expectMissedReplacementToResetHistory('undo', 'load')
  })

  it('discards undo after a redo listener loads a replacement whose event throws', () => {
    expectMissedReplacementToResetHistory('redo', 'load')
  })

  it('discards redo after an undo listener clears the graph and its event throws', () => {
    expectMissedReplacementToResetHistory('undo', 'clear')
  })

  it('discards undo after a redo listener clears the graph and its event throws', () => {
    expectMissedReplacementToResetHistory('redo', 'clear')
  })

  it('keeps other changes out of a step with a scope', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const place = (id: string) => store.getNode(id)?.position?.x
    const move = (from: number) => {
      const step = history.begin('Move A', { nodeIds: ['a'] })
      store.updateNodePosition('a', { x: from, y: 0 })
      // A data update of the app arrives during the drag.
      store.updateNodePosition('c', { x: from + 500, y: 0 })
      return step
    }
    move(10).end()
    expect(history.undo().ok).toBe(true)
    expect([place('a'), place('c')]).toEqual([0, 510])
    expect(history.redo().ok).toBe(true)
    expect([place('a'), place('c')]).toEqual([10, 510])
    move(30).rollback()
    expect([place('a'), place('c')]).toEqual([10, 530])
    expect(history.getState().undoCount).toBe(1)
  })

  it('records no step when only items outside the scope changed', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    const step = history.begin('Bend AB', { edgeIds: ['ab'] })
    store.updateNodePosition('c', { x: 500, y: 0 })
    step.end()
    expect(history.getState().undoCount).toBe(0)
  })
})

describe('changes outside the graph data', () => {
  it('undoes them in order with the graph', () => {
    const store = createGraphStore(fixture())
    const history = createEditHistory(store)
    let title = 'new'
    const change: EditHistoryChange = {
      undo: () => void (title = 'old'),
      redo: () => void (title = 'new')
    }
    expect(history.recordChange('Rename', change)?.change).toBe(change)
    history.apply('Remove', [{ type: 'remove-edge', id: 'ab' }])
    history.undo()
    expect([title, store.getEdge('ab')?.id]).toEqual(['new', 'ab'])
    expect(history.undo()).toMatchObject({
      ok: true,
      label: 'Rename',
      result: { operationCount: 0 }
    })
    expect(title).toBe('old')
    expect(history.redo().ok).toBe(true)
    expect(title).toBe('new')
    history.dispose()
  })

  it('drops a step that something else has overwritten', () => {
    const history = createEditHistory(createGraphStore(fixture()))
    history.recordChange('Rename', { undo: () => false, redo: () => true })
    expect(history.undo()).toEqual({
      ok: false,
      reason: 'conflict',
      message: 'Rename changed after this step.'
    })
    expect(history.getState()).toMatchObject({ canUndo: false, canRedo: false })
    history.dispose()
  })

  it('keeps the step when the change throws, and waits for an open edit', () => {
    const history = createEditHistory(createGraphStore(fixture()))
    const fail = () => {
      throw new Error('Offline')
    }
    history.recordChange('Rename', { undo: fail, redo: fail })
    expect(() => history.undo()).toThrow('Offline')
    expect(history.getState().undoLabel).toBe('Rename')
    const open = history.begin('Drag')
    expect(
      history.recordChange('Rename', { undo: fail, redo: fail })
    ).toBeNull()
    open.end()
    history.dispose()
  })
})
