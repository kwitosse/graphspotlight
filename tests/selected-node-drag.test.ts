import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphInputControllerOptions
} from '@graphspotlight/interactions'
import {
  createViewport,
  screenToWorld,
  type GraphNodeDragGroupSession
} from '@graphspotlight/renderer'

const pointer = (x: number, y = 150) => ({
  pointerId: 1,
  pointerType: 'mouse',
  point: { x, y }
})
function setup(options: GraphInputControllerOptions = {}, enabled = true) {
  const renderer: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    pick(point, snapshot) {
      const node = snapshot!.nodes.find((node) => node.key === 'a')!
      return {
        type: 'node',
        nodeId: node.id,
        node,
        screenPoint: point,
        worldPoint: screenToWorld(snapshot!.viewport, point)
      }
    }
  }
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 80, y: 30 } },
        { id: '', position: { x: -40, y: 20 } }
      ],
      edges: []
    },
    viewport: createViewport({ width: 400, height: 300, zoom: 2 })
  })
  engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
  const capture = vi.fn(),
    end = vi.fn(),
    drag = vi.fn(),
    click = vi.fn(),
    reject = vi.fn()
  const controller = createGraphInputController(engine, renderer, {
    policy: { dragSelectedNodes: enabled },
    onCapture: capture,
    onDragEnd: end,
    onDrag: drag,
    onClick: click,
    onDragGroupReject: reject,
    ...options
  })
  return {
    engine,
    controller,
    capture,
    end,
    drag,
    click,
    reject,
    position: (id: string) => engine.store.getNode(id)!.position!,
    cleanup() {
      controller.dispose()
      engine.destroy()
    }
  }
}
function session(test: ReturnType<typeof setup>, extra = {}) {
  const result = test.engine.startNodeDragGroup({
    anchorId: 'a',
    selectedNodeIds: test.engine.getInteractionState().selectedNodeIds,
    ...extra
  })
  if (!result.ok) throw new Error(result.reason)
  return result.session
}
describe('bounded selected source-node drag', () => {
  const modes = [
    ['single', false],
    ['group', true]
  ] as const
  it.each(modes)(
    'keeps clicks separate from the %s lifecycle and completes once',
    (_mode, enabled) => {
      const onDragLifecycle = vi.fn(),
        onDragStart = vi.fn()
      const test = setup({ onDragLifecycle, onDragStart }, enabled)
      test.controller.pointerDown(pointer(200))
      test.controller.pointerMove(pointer(204))
      test.controller.pointerUp(pointer(204))
      expect(onDragLifecycle).not.toHaveBeenCalled()
      expect(onDragStart).not.toHaveBeenCalled()
      expect(test.end).not.toHaveBeenCalled()
      expect(test.click).toHaveBeenCalledTimes(1)

      test.controller.pointerDown(pointer(200))
      test.controller.pointerMove(pointer(240))
      test.controller.pointerUp(pointer(240))
      test.controller.pointerCancel(1, 'lost-pointer-capture')
      expect(onDragStart).toHaveBeenCalledOnce()
      expect(test.end).toHaveBeenCalledOnce()
      expect(onDragLifecycle.mock.calls.map(([event]) => event.phase)).toEqual([
        'started',
        'completed'
      ])
      expect(onDragLifecycle.mock.calls[1][0]).toMatchObject({
        nodeId: 'a',
        position: { x: 20, y: 0 },
        previousPosition: { x: 0, y: 0 }
      })
      test.cleanup()
    }
  )

  const reasons = [
    'graph-updated',
    'escape',
    'pointer-cancel',
    'lost-pointer-capture',
    'disposed'
  ] as const
  it.each(
    modes.flatMap(([mode, enabled]) =>
      reasons.map((reason) => [mode, reason, enabled] as const)
    )
  )(
    'reports one terminal event for a %s drag cancelled by %s',
    (_mode, reason, enabled) => {
      const onDragLifecycle = vi.fn()
      const test = setup({ onDragLifecycle }, enabled)
      test.controller.pointerDown(pointer(200))
      test.controller.pointerMove(pointer(240))
      if (reason === 'disposed') test.controller.dispose()
      else if (reason === 'escape')
        expect(test.controller.cancelGesture(reason)).toBe(true)
      else test.controller.pointerCancel(1, reason)
      test.controller.pointerUp(pointer(250))
      test.controller.pointerCancel(1)
      expect(onDragLifecycle.mock.calls.map(([event]) => event.phase)).toEqual([
        'started',
        'cancelled'
      ])
      expect(onDragLifecycle.mock.calls[1][0]).toMatchObject({
        reason,
        position: { x: 20, y: 0 }
      })
      expect(test.capture).toHaveBeenLastCalledWith(1, false)
      expect(test.click).not.toHaveBeenCalled()
      test.cleanup()
    }
  )

  it('reports cancellation if the start observer retires its own drag before the initial move', () => {
    const onDragLifecycle = vi.fn((event) => {
      if (event.phase === 'started') test.controller.cancelGesture('escape')
    })
    const test = setup({ onDragLifecycle }, false)
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    expect(test.position('a')).toEqual({ x: 0, y: 0 })
    expect(onDragLifecycle.mock.calls.map(([event]) => event.phase)).toEqual([
      'started',
      'cancelled'
    ])
    test.cleanup()
  })

  it('captures caller options rather than keeping a mutable anchor reference', () => {
    const test = setup(),
      options = { anchorId: 'a', selectedNodeIds: ['a', 'b'] }
    const started = test.engine.startNodeDragGroup(options)
    if (!started.ok) throw new Error(started.reason)
    options.anchorId = 'b'
    options.selectedNodeIds.splice(0)
    expect(started.session.move({ x: 5, y: 5 }).current).toBe(true)
    started.session.end()
    expect(test.engine.getInteractionState().draggingNodeId).toBeNull()
    test.cleanup()
  })
  it('retires after its own accepted move filters a member, with terminal metadata reflecting the committed group', () => {
    const test = setup()
    test.engine.setViewFilters([
      {
        id: 'position',
        kind: 'node-filter',
        predicate: (node) => node.key !== 'b' || (node.position?.x ?? 0) < 100
      }
    ])
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    expect(test.position('b')).toEqual({ x: 100, y: 30 })
    expect(test.capture).toHaveBeenLastCalledWith(1, false)
    expect(test.end).toHaveBeenCalledTimes(1)
    expect(
      test.end.mock.calls[0][0].group.members.find(
        (node: { key: string }) => node.key === 'b'
      ).position
    ).toEqual({ x: 100, y: 30 })
    test.controller.pointerMove(pointer(300))
    test.controller.pointerUp(pointer(300))
    expect(test.position('a')).toEqual({ x: 20, y: 0 })
    test.cleanup()
  })
  it('excludes resolved-hidden, filtered and synthetic members while preserving source selection', () => {
    const test = setup()
    test.engine.setInteractionState({ selectedNodeIds: ['a', 'b', ''] })
    test.engine.setStyleRules({
      nodes: [
        {
          id: 'hidden',
          when: (node) => node.key === 'b',
          appearance: { node: { visible: false } }
        }
      ]
    })
    const hidden = session(test)
    expect(hidden.getState().members.map((node) => node.key)).toEqual(['a', ''])
    expect(hidden.getState().skipped.hidden).toBe(1)
    hidden.end()
    test.engine.setStyleRules({})
    test.engine.setViewGroups({
      groups: [{ id: 'group', nodeIds: ['b'] }],
      collapsedGroupIds: ['group']
    })
    test.engine.setInteractionState({
      selectedNodeIds: ['a', groupViewNodeId('group')]
    })
    const grouped = session(test)
    expect(grouped.getState().members.map((node) => node.key)).toEqual(['a'])
    expect(grouped.getState().skipped['synthetic-or-missing']).toBe(1)
    expect(test.engine.getInteractionState().selectedNodeIds).toContain(
      groupViewNodeId('group')
    )
    grouped.end()
    test.cleanup()
  })
  it('releases capture and retains a current view when terminal callbacks throw after an external commit', () => {
    const failure = new Error('terminal observer'),
      test = setup({
        onDragEnd: () => {
          throw failure
        }
      })
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    expect(() =>
      test.engine.store.updateNodeData('b', { changed: true })
    ).toThrow()
    expect(test.capture).toHaveBeenLastCalledWith(1, false)
    expect(test.engine.viewSnapshot().sourceVersion).toBe(
      test.engine.snapshot().version
    )
    expect(test.position('a')).toEqual({ x: 20, y: 0 })
    test.cleanup()
  })
  it('propagates postcommit source observer failures through the controller after retiring capture', () => {
    const test = setup()
    test.controller.pointerDown(pointer(200))
    const off = test.engine.store.on('graph:changed', () => {
      throw new Error('source observer')
    })
    expect(() => test.controller.pointerMove(pointer(240))).toThrow()
    expect(test.capture).toHaveBeenLastCalledWith(1, false)
    expect(test.position('a')).toEqual({ x: 20, y: 0 })
    expect(test.position('b')).toEqual({ x: 100, y: 30 })
    off()
    test.cleanup()
  })
  it('closes group capture before engine destruction even without a mounted renderer', () => {
    const test = setup()
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    test.engine.destroy()
    expect(test.end).toHaveBeenCalledTimes(1)
    expect(test.end.mock.calls[0][0].group.reason).toBe('destroyed')
    expect(test.capture).toHaveBeenLastCalledWith(1, false)
  })
  it('keeps an observer replacement session alive after the old controller receives stale cancellation', () => {
    let replacement: GraphNodeDragGroupSession | undefined
    const test = setup({
      onDragEnd: () => {
        replacement = session(test)
      }
    })
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    test.controller.cancelGesture('escape')
    test.controller.pointerCancel(1)
    expect(replacement!.isCurrent()).toBe(true)
    expect(replacement!.move({ x: 5, y: 0 }).published).toBe(true)
    expect(test.position('a')).toEqual({ x: 25, y: 0 })
    replacement!.end()
    test.cleanup()
  })
  it('uses one atomic position publication and exact baseline offsets through changed zoom/pan', () => {
    const test = setup(),
      changed = vi.fn()
    test.engine.store.on('graph:changed', changed)
    const version = test.engine.snapshot().version
    expect(test.controller.pointerDown(pointer(200))).toBe(true)
    test.controller.pointerMove(pointer(240, 170))
    expect(test.position('a')).toEqual({ x: 20, y: 10 })
    expect(test.position('b')).toEqual({ x: 100, y: 40 })
    expect(test.engine.snapshot().version).toBe(version + 1)
    expect(changed).toHaveBeenCalledTimes(1)
    const first = changed.mock.calls[0][0]
    expect(first.reason).toBe('position:update')
    test.controller.pointerMove(pointer(240, 170))
    expect(changed).toHaveBeenCalledTimes(1)
    test.engine.setViewport({
      ...test.engine.getViewport(),
      zoom: 4,
      center: { x: 50, y: -10 }
    })
    test.controller.pointerMove(pointer(240, 170))
    expect(test.position('a')).toEqual({ x: 60, y: -5 })
    expect(test.position('b')).toEqual({ x: 140, y: 25 })
    expect(changed).toHaveBeenCalledTimes(2)
    test.controller.pointerUp(pointer(280, 190))
    expect(test.position('a')).toEqual({ x: 70, y: 0 })
    expect(test.position('b')).toEqual({ x: 150, y: 30 })
    expect(changed).toHaveBeenCalledTimes(3)
    expect(test.end).toHaveBeenCalledTimes(1)
    expect(test.end.mock.calls[0][0].group.reason).toBe('completed')
    expect(test.click).not.toHaveBeenCalled()
    test.cleanup()
  })
  it('leaves the existing default single-node gesture unchanged', () => {
    const test = setup({}, false)
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240, 170))
    test.controller.pointerUp(pointer(240, 170))
    expect(test.position('a')).toEqual({ x: 20, y: 10 })
    expect(test.position('b')).toEqual({ x: 80, y: 30 })
    expect(test.end.mock.calls[0][0].group).toBeUndefined()
    test.cleanup()
  })
  it.each(['selection', 'source', 'view', 'hide', 'unmount'] as const)(
    'retires immediately after external %s, releases capture and keeps accepted positions',
    (kind) => {
      const test = setup()
      test.controller.pointerDown(pointer(200))
      test.controller.pointerMove(pointer(240, 170))
      if (kind === 'selection')
        test.engine.setInteractionState({
          ...test.engine.getInteractionState(),
          selectedNodeIds: ['a']
        })
      if (kind === 'source')
        test.engine.store.updateNodeData('b', { external: true })
      if (kind === 'view')
        test.engine.setViewFilters([
          { id: 'visible', kind: 'node-filter', predicate: () => true }
        ])
      if (kind === 'hide')
        test.engine.setStyleRules({
          nodes: [
            {
              id: 'hide',
              when: (n) => n.key === 'b',
              appearance: { node: { visible: false } }
            }
          ]
        })
      if (kind === 'unmount') test.engine.unmount()
      expect(test.capture).toHaveBeenLastCalledWith(1, false)
      expect(test.end).toHaveBeenCalledTimes(1)
      expect(test.position('a')).toEqual({ x: 20, y: 10 })
      test.controller.pointerMove(pointer(300))
      test.controller.pointerUp(pointer(300))
      expect(test.position('a')).toEqual({ x: 20, y: 10 })
      expect(test.click).not.toHaveBeenCalled()
      test.cleanup()
    }
  )
  it('cancels with Escape semantics without rollback or a hidden selection proposal', () => {
    const test = setup()
    test.controller.pointerDown(pointer(200))
    test.controller.pointerMove(pointer(240))
    expect(test.controller.cancelGesture('escape')).toBe(true)
    expect(test.controller.cancelGesture('escape')).toBe(false)
    expect(test.position('b')).toEqual({ x: 100, y: 30 })
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    expect(test.end.mock.calls[0][0].group.reason).toBe('escape')
    test.cleanup()
  })
  it('deduplicates Core aliases and captures the empty source key', () => {
    const test = setup()
    test.engine.store.addNode({ id: 1, position: { x: 10, y: 10 } })
    test.engine.setInteractionState({ selectedNodeIds: ['a', 1, '1', ''] })
    const lease = session(test)
    expect(lease.getState().members.map((n) => n.key)).toEqual(['a', '', '1'])
    lease.move({ x: 10, y: 10 })
    expect(test.position('')).toEqual({ x: -30, y: 30 })
    expect(test.engine.store.getNode(1)!.position).toEqual({ x: 20, y: 20 })
    test.cleanup()
  })
  it('rejects complete captures for every budget, and invalid moves before mutation', () => {
    const test = setup()
    for (const options of [
      { maxDragNodes: 1 },
      { maxDragSelectionIds: 1 },
      { maxDragViewNodes: 1 }
    ]) {
      const version = test.engine.snapshot().version
      expect(
        test.engine.startNodeDragGroup({
          anchorId: 'a',
          selectedNodeIds: ['a', 'b'],
          ...options
        }).ok
      ).toBe(false)
      expect(test.engine.snapshot().version).toBe(version)
    }
    const lease = session(test),
      version = test.engine.snapshot().version
    expect(lease.move({ x: Infinity, y: 0 })).toMatchObject({
      published: false,
      current: false
    })
    expect(test.engine.snapshot().version).toBe(version)
    test.cleanup()
  })
  it('preserves a committed group batch when an observer throws, and reports publication honestly', () => {
    const test = setup(),
      lease = session(test),
      failure = new Error('observer')
    const off = test.engine.store.on('graph:changed', () => {
      throw failure
    })
    const result = lease.move({ x: 10, y: 20 })
    expect(result).toMatchObject({
      accepted: false,
      published: true,
      current: false
    })
    expect(result.error).toBeDefined()
    expect(test.position('a')).toEqual({ x: 10, y: 20 })
    expect(test.position('b')).toEqual({ x: 90, y: 50 })
    off()
    test.cleanup()
  })
  it('rejects recursive moves and never lets stale end/cancel retire the observer replacement', () => {
    const test = setup(),
      first = session(test)
    let replacement: GraphNodeDragGroupSession | undefined
    const off = test.engine.store.on('graph:changed', () => {
      expect(first.move({ x: 999, y: 999 }).published).toBe(false)
      off()
      replacement = session(test)
    })
    expect(first.move({ x: 10, y: 10 })).toMatchObject({
      published: true,
      current: false
    })
    first.end('stale')
    first.end('again')
    expect(replacement!.isCurrent()).toBe(true)
    expect(replacement!.move({ x: 5, y: 5 })).toMatchObject({
      published: true,
      current: true
    })
    expect(test.position('a')).toEqual({ x: 15, y: 15 })
    test.cleanup()
  })
})
