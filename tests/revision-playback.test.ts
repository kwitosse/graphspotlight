import { expect, test } from 'vitest'
import { createRevisionPlayback } from '../apps/storybook/src/recipes/revision-playback'

test('reconciles only changed records while retaining camera, positions and live selection', () => {
  const playback = createRevisionPlayback()
  const { engine } = playback
  try {
    engine.setViewport({ center: { x: 38, y: -18 }, zoom: 1.5 })
    const camera = engine.getViewport()
    engine.updateNodePosition('archive', { x: -40, y: 120 })
    engine.updateNodePosition('gateway', { x: -175, y: -30 })
    const gateway = engine.store.getNode('gateway')
    const dispatch = engine.store.getEdge('dispatch')
    const archive = engine.store.getNode('archive')
    engine.setInteractionState({
      selectedNodeIds: ['archive', 'gateway'],
      focusedNodeId: 'archive',
      selectedEdgeIds: ['writes']
    })

    const baseline = engine.snapshot().version
    const first = playback.goTo(1)
    expect(first?.batch).toMatchObject({
      version: baseline + 1,
      operationCount: 2,
      addedNodeIds: ['cache'],
      addedEdgeIds: ['reads'],
      affectedNodeIds: ['cache'],
      affectedEdgeIds: ['reads']
    })
    expect(engine.store.getNode('archive')).toBe(archive)
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['archive', 'gateway'],
      focusedNodeId: 'archive',
      selectedEdgeIds: ['writes']
    })
    expect(playback.goTo(1)).toBeNull()
    expect(playback.goTo(4)).toBeNull()
    expect(engine.snapshot().version).toBe(baseline + 1)

    const second = playback.goTo(2)
    expect(second?.batch).toMatchObject({
      version: baseline + 2,
      operationCount: 5,
      addedNodeIds: ['queue'],
      removedNodeIds: ['archive'],
      updatedNodeIds: ['worker'],
      addedEdgeIds: ['enqueues'],
      updatedEdgeIds: ['writes']
    })
    expect(second?.diff).toMatchObject({
      nodeIds: {
        added: ['queue'],
        removed: ['archive'],
        changed: ['worker'],
        unchanged: ['gateway', 'ledger', 'cache']
      },
      edgeIds: {
        added: ['enqueues'],
        removed: [],
        changed: ['writes'],
        unchanged: ['dispatch', 'reads']
      },
      movedNodeIds: []
    })
    expect(engine.store.getEdge('writes')?.target).toBe('ledger')
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['gateway'],
      focusedNodeId: null,
      selectedEdgeIds: ['writes']
    })

    // A new selection supersedes earlier intent even when an old ID comes back.
    engine.setInteractionState({
      selectedEdgeIds: ['reads'],
      focusedEdgeId: 'reads'
    })
    const third = playback.goTo(3)
    expect(third?.diff).toMatchObject({
      nodeIds: { added: ['archive'], removed: ['cache'] },
      edgeIds: { added: ['backup'], removed: ['reads'] }
    })
    expect(engine.store.getNode('archive')?.position).toEqual({
      x: -40,
      y: 120
    })
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [],
      focusedNodeId: null,
      selectedEdgeIds: [],
      focusedEdgeId: null
    })
    playback.goTo(2)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([])
    playback.goTo(0)
    expect(engine.store.getEdge('writes')?.target).toBe('archive')
    expect(engine.store.getNode('archive')?.position).toEqual({
      x: -40,
      y: 120
    })
    expect(engine.store.getNode('gateway')).toBe(gateway)
    expect(engine.store.getEdge('dispatch')).toBe(dispatch)
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
  } finally {
    engine.destroy()
  }
})

test('reset restores authored positions and clears memory for absent IDs', () => {
  const playback = createRevisionPlayback(undefined, 0.8)
  const { engine } = playback
  try {
    playback.goTo(1)
    engine.updateNodePosition('cache', { x: 130, y: 120 })
    engine.updateNodePosition('archive', { x: -35, y: 140 })
    engine.setViewport({ center: { x: 45, y: -40 }, zoom: 1.3 })
    engine.setInteractionState({
      selectedNodeIds: ['gateway'],
      focusedNodeId: 'gateway'
    })
    playback.goTo(3)
    playback.reset()

    expect(playback.index).toBe(0)
    expect(playback.diff.nodeIds).toEqual({
      added: [],
      changed: [],
      removed: [],
      unchanged: ['gateway', 'worker', 'ledger', 'archive']
    })
    expect(engine.getViewport()).toMatchObject({
      center: { x: 0, y: 0 },
      zoom: 0.8
    })
    expect(engine.getInteractionState()).toMatchObject({
      selectedNodeIds: [],
      focusedNodeId: null
    })
    expect(engine.store.getNode('archive')?.position).toEqual({ x: 0, y: 76 })
    playback.goTo(1)
    expect(engine.store.getNode('cache')?.position).toEqual({ x: 152, y: 76 })
  } finally {
    engine.destroy()
  }
})
