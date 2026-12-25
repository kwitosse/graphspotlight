import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { createGraphSourceUpdates } from '@graphspotlight/interactions/internal'
import {
  createViewport,
  screenToWorld,
  worldToScreen,
  type GraphRenderer
} from '@graphspotlight/renderer'
import { resolveImageExportOptions } from '../packages/renderer/src/image-export.js'

function setup(policy: GraphInputPolicy = {}) {
  const initial = {
    nodes: [
      { id: 'a', position: { x: -100, y: 0 }, data: { v: 1 } },
      { id: 'b', position: { x: 100, y: 0 }, data: { v: 1 } }
    ],
    edges: [{ id: 'e', source: 'a', target: 'b' }]
  }
  const renderer: GraphRenderer<{ v: number }> = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    getCustomNodeBounds: () =>
      new Map([['a', { minX: 93, minY: 146, maxX: 107, maxY: 163 }]]),
    pick(point, snapshot) {
      const node = snapshot?.nodes.find((candidate) => {
        const center = worldToScreen(snapshot.viewport, candidate.position)
        return Math.hypot(point.x - center.x, point.y - center.y) < 14
      })
      const base = { screenPoint: point, worldPoint: point }
      if (node) return { ...base, type: 'node', nodeId: node.id, node }
      const edge = snapshot?.edges[0]
      if (edge && point.x === 200 && point.y === 150)
        return { ...base, type: 'edge', edgeId: edge.id, edge }
      return { ...base, type: 'canvas' }
    }
  }
  const engine = createGraphEngine({
    graph: initial,
    renderer,
    viewport: createViewport({ width: 400, height: 300 })
  })
  const onViewportChange = vi.fn(),
    onDoubleClickZoomLifecycle = vi.fn(),
    onClick = vi.fn(),
    onSelectionChange = vi.fn(),
    onDragLifecycle = vi.fn(),
    onRegionChange = vi.fn()
  const controller = createGraphInputController(engine, renderer, {
    policy,
    onClick,
    onViewportChange,
    onDoubleClickZoomLifecycle,
    onSelectionChange,
    selectionControlled: false,
    onDragLifecycle,
    onRegionChange
  })
  const source = createGraphSourceUpdates(engine, controller, {
    initialGraph: initial
  })
  const input = (x: number, y = 150, extra = {}) => ({
    point: { x, y },
    pointerId: 1,
    pointerType: 'mouse',
    buttons: 1,
    ...extra
  })
  return {
    initial,
    engine,
    controller,
    source,
    input,
    onClick,
    onViewportChange,
    onDoubleClickZoomLifecycle,
    onSelectionChange,
    onDragLifecycle,
    onRegionChange
  }
}

describe('private pilot SDK regressions', () => {
  it.each([
    [100, 'node'],
    [200, 'edge']
  ])(
    'reports a Shift click at %s exactly once without starting a region',
    (x, type) => {
      const t = setup({ regionSelection: { startOnElement: true } })
      const event = t.input(x, 150, { shiftKey: true })
      t.controller.pointerDown(event)
      t.controller.pointerUp(event)
      expect(t.onClick).toHaveBeenCalledTimes(1)
      expect(t.onClick).toHaveBeenCalledWith(
        expect.objectContaining({ type }),
        event
      )
      expect(t.onSelectionChange).toHaveBeenCalledTimes(1)
      expect(t.onRegionChange).not.toHaveBeenCalled()
    }
  )

  it('starts a region at the original press when the first move crosses the threshold', () => {
    const t = setup({ regionSelection: { startOnElement: true } })
    t.controller.pointerDown(t.input(200, 150, { shiftKey: true }))
    t.controller.pointerUp(t.input(320, 175))
    expect(t.onClick).not.toHaveBeenCalled()
    expect(t.onRegionChange.mock.calls[0][0]).toMatchObject({
      phase: 'started',
      state: { startScreenPoint: { x: 200, y: 150 } }
    })
    expect(t.engine.getInteractionState().selectedNodeIds).toEqual(['b'])
  })

  it.each([false, true])(
    'restores drag positions on Escape, grouped = %s',
    (group) => {
      const t = setup({
        dragCancelBehavior: 'restore',
        dragSelectedNodes: group
      })
      if (group) t.engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
      t.controller.pointerDown(t.input(100))
      t.controller.pointerMove(t.input(151))
      expect(t.engine.store.getNode('a')?.position.x).toBe(-49)
      expect(t.controller.cancelGesture('escape')).toBe(true)
      t.controller.pointerUp(t.input(151))
      expect(t.engine.store.getNode('a')?.position.x).toBe(-100)
      expect(t.engine.store.getNode('b')?.position.x).toBe(100)
      expect(
        t.onDragLifecycle.mock.calls.map(([event]) => [
          event.phase,
          event.position.x
        ])
      ).toEqual([
        ['started', -100],
        ['cancelled', -100]
      ])
    }
  )

  it.each([
    'pointer-cancel',
    'lost-pointer-capture',
    'missing-mouse-release',
    'dispose'
  ] as const)('restores drag origin for %s', (reason) => {
    const t = setup({ dragCancelBehavior: 'restore' })
    t.controller.pointerDown(t.input(100))
    t.controller.pointerMove(t.input(155))
    if (reason === 'dispose') t.controller.dispose()
    else if (reason === 'missing-mouse-release')
      t.controller.pointerMove(t.input(160, 150, { buttons: 0 }))
    else t.controller.pointerCancel(1, reason)
    expect(t.engine.store.getNode('a')?.position.x).toBe(-100)
    expect(t.onDragLifecycle).toHaveBeenCalledTimes(2)
  })

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true]
  ])(
    'keeps dragged positions and latest graph data after release, grouped = %s, update before threshold = %s',
    async (group, before) => {
      const t = setup({ dragGraphUpdate: 'defer', dragSelectedNodes: group })
      if (group) t.engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
      t.controller.pointerDown(t.input(100))
      if (!before) t.controller.pointerMove(t.input(151))
      for (const v of [2, 3])
        expect(
          t.source.updateGraph({
            ...t.initial,
            nodes: t.initial.nodes.map((n) => ({
              ...n,
              data: { v },
              position: { x: 123, y: 0 }
            }))
          })
        ).toBe('deferred')
      expect(t.engine.store.getNode('a')?.data.v).toBe(1)
      t.controller.pointerMove(t.input(180))
      t.controller.pointerUp(t.input(180))
      t.source.captureReleased()
      await Promise.resolve()
      expect(t.engine.store.getNode('a')).toMatchObject({
        position: { x: -20 },
        data: { v: 3 }
      })
      expect(t.engine.store.getNode('b')).toMatchObject({
        position: { x: group ? 180 : 123 },
        data: { v: 3 }
      })
      expect(
        t.onDragLifecycle.mock.calls.map(([event]) => event.phase)
      ).toEqual(['started', 'completed'])
    }
  )

  it.each([
    [100, 'node'],
    [200, 'edge']
  ] as const)(
    'protects a %s press during refresh without retaining clicked positions',
    async (x, type) => {
      const t = setup({ dragGraphUpdate: 'defer' })
      t.controller.pointerDown(t.input(x))
      const refreshed = {
        ...t.initial,
        nodes: t.initial.nodes.map((node) => ({
          ...node,
          position: { x: 25, y: 0 }
        }))
      }
      expect(t.source.updateGraph(refreshed)).toBe('deferred')
      expect(t.engine.store.getNode('a')?.position.x).toBe(-100)
      t.controller.pointerUp(t.input(x))
      t.source.captureReleased()
      await Promise.resolve()
      expect(t.onClick).toHaveBeenCalledWith(
        expect.objectContaining({ type }),
        expect.anything()
      )
      expect(t.onDragLifecycle).not.toHaveBeenCalled()
      expect(t.engine.store.getNode('a')?.position.x).toBe(25)
    }
  )

  it.each([100, 200])('does not click a removed target at %s', (x) => {
    const t = setup({ dragGraphUpdate: 'defer' })
    t.controller.pointerDown(t.input(x))
    expect(
      t.source.updateGraph({
        nodes: x === 100 ? [t.initial.nodes[1]] : t.initial.nodes,
        edges: []
      })
    ).toBe('applied')
    t.controller.pointerUp(t.input(x))
    expect(t.onClick).not.toHaveBeenCalled()
    expect(t.onDragLifecycle).not.toHaveBeenCalled()
  })

  it('cancels once and applies deletion instead of restoring a deleted node', () => {
    const t = setup({ dragGraphUpdate: 'defer', dragCancelBehavior: 'restore' })
    t.controller.pointerDown(t.input(100))
    t.controller.pointerMove(t.input(151))
    expect(
      t.source.updateGraph({ nodes: [t.initial.nodes[1]], edges: [] })
    ).toBe('applied')
    t.controller.pointerUp(t.input(151))
    expect(t.engine.store.getNode('a')).toBeUndefined()
    expect(t.onDragLifecycle.mock.calls.map(([event]) => event.phase)).toEqual([
      'started',
      'cancelled'
    ])
  })

  it('keeps the active default position and does not reload equal data', () => {
    const t = setup()
    t.controller.pointerDown(t.input(100))
    t.controller.pointerMove(t.input(151))
    t.controller.cancelGesture('escape')
    expect(t.source.updateGraph({ ...t.initial })).toBe('unchanged')
    expect(t.engine.store.getNode('a')?.position.x).toBe(-49)
  })

  it.each([false, true])(
    'preserves the zoom and canvas grab after panning, opt-in = %s',
    (enabled) => {
      const t = setup({ wheelZoomDuringGesture: enabled })
      t.controller.pointerDown(t.input(200, 220))
      t.controller.pointerMove(t.input(250, 220))
      const point = { x: 250, y: 220 }
      const before = screenToWorld(t.engine.getViewport(), point)
      expect(t.controller.wheel(point, -100, true)).toBe(enabled)
      const zoom = t.engine.getViewport().zoom
      expect(zoom).toBeCloseTo(enabled ? Math.exp(0.2) : 1)
      t.controller.pointerMove(t.input(275, 220))
      expect(t.engine.getViewport().zoom).toBe(zoom)
      expect(screenToWorld(t.engine.getViewport(), { x: 275, y: 220 })).toEqual(
        before
      )
      t.controller.pointerUp(t.input(275, 220))
      t.controller.dispose()
    }
  )

  it.each([false, true])(
    'anchors wheel zoom during a node drag, grouped = %s',
    (group) => {
      const t = setup({
        wheelZoomDuringGesture: true,
        dragSelectedNodes: group
      })
      if (group) t.engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
      t.controller.pointerDown(t.input(106))
      t.controller.pointerMove(t.input(156))
      expect(t.engine.store.getNode('a')?.position.x).toBe(-50)
      expect(t.controller.wheel({ x: 157, y: 151 }, -100)).toBe(true)
      const zoom = t.engine.getViewport().zoom
      const toScreen = (x: number) =>
        worldToScreen(t.engine.getViewport(), { x, y: 0 }).x
      expect(toScreen(-44)).toBeCloseTo(156)
      t.controller.pointerMove(t.input(186))
      t.controller.pointerUp(t.input(186))
      expect(t.engine.store.getNode('a')?.position.x).toBeCloseTo(
        -50 + 30 / zoom
      )
      expect(t.engine.store.getNode('b')?.position.x).toBeCloseTo(
        group ? 150 + 30 / zoom : 100
      )
      t.controller.dispose()
    }
  )

  it('leaves wheel alone during pressed touch and an active selection region', () => {
    const t = setup({
      wheelZoomDuringGesture: true,
      regionSelection: { activation: 'shift' }
    })
    t.controller.pointerDown(t.input(200, 220, { pointerType: 'touch' }))
    expect(t.controller.wheel({ x: 200, y: 220 }, -100)).toBe(false)
    t.controller.pointerCancel()
    t.controller.pointerDown(t.input(200, 220, { shiftKey: true }))
    t.controller.pointerMove(t.input(280, 250, { shiftKey: true }))
    expect(t.controller.wheel({ x: 280, y: 250 }, -100)).toBe(false)
    t.controller.dispose()
  })

  it.each(['cancel', 'continue'] as const)(
    'reports animated double click start and one terminal event after a graph update, policy %s',
    async (graphUpdates) => {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'performance']
      })
      try {
        const t = setup({
          doubleClickZoom: 2,
          doubleClickZoomDurationMs: 100,
          ...(graphUpdates === 'continue'
            ? { doubleClickZoomGraphUpdates: graphUpdates }
            : {})
        })
        expect(t.controller.doubleClick({ x: 225, y: 200 })).toBe(true)
        expect(
          t.onDoubleClickZoomLifecycle.mock.calls.map(([e]) => [
            e.phase,
            e.viewport.zoom
          ])
        ).toEqual([['started', 1]])
        expect(t.onViewportChange).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(35)
        const mid = t.engine.getViewport().zoom
        expect(mid).toBeGreaterThan(1)
        t.source.updateGraph({
          ...t.initial,
          nodes: t.initial.nodes.map((node) => ({ ...node, data: { v: 2 } }))
        })
        await vi.advanceTimersByTimeAsync(150)
        const phases = t.onDoubleClickZoomLifecycle.mock.calls.map(([e]) => [
          e.phase,
          e.viewport.zoom
        ])
        expect(phases).toEqual([
          ['started', 1],
          graphUpdates === 'continue' ? ['completed', 2] : ['cancelled', mid]
        ])
        expect(t.onViewportChange).toHaveBeenCalledTimes(
          graphUpdates === 'continue' ? 1 : 0
        )
      } finally {
        vi.useRealTimers()
      }
    }
  )

  it('reports start and end for a reduced motion double click', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    try {
      const t = setup({ doubleClickZoom: 2, doubleClickZoomDurationMs: 100 })
      t.controller.doubleClick({ x: 225, y: 200 })
      await Promise.resolve()
      expect(
        t.onDoubleClickZoomLifecycle.mock.calls.map(([e]) => [
          e.phase,
          e.viewport.zoom
        ])
      ).toEqual([
        ['started', 1],
        ['completed', 2]
      ])
      expect(t.onViewportChange).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reports a single cancellation on disposal and does not report viewport change', async () => {
    const t = setup({ doubleClickZoom: 2, doubleClickZoomDurationMs: 100 })
    t.controller.doubleClick({ x: 225, y: 200 })
    t.controller.dispose()
    await Promise.resolve()
    expect(
      t.onDoubleClickZoomLifecycle.mock.calls.map(([e]) => e.phase)
    ).toEqual(['started', 'cancelled'])
    expect(t.onViewportChange).not.toHaveBeenCalled()
  })

  it('resolves keyboard focus independent of pointer hit-testing', () => {
    const t = setup()
    expect(t.engine.pickFocused()).toBeNull()
    t.engine.setInteractionState({ focusedNodeId: 'b' })
    expect(t.engine.pickFocused()).toMatchObject({
      type: 'node',
      nodeId: 'b',
      screenPoint: { x: 300, y: 150 }
    })
    t.engine.setInteractionState({ focusedNodeId: null, focusedEdgeId: 'e' })
    expect(t.engine.pickFocused()).toMatchObject({ type: 'edge', edgeId: 'e' })
  })

  it('validates explicit bitmap scale without selecting the live viewport', () => {
    expect(() => resolveImageExportOptions({ scale: 1 }, 1)).toThrow(
      /requires graph/
    )
    for (const scale of [0, -1, NaN, Infinity])
      expect(() =>
        resolveImageExportOptions({ scope: 'graph', scale }, 1)
      ).toThrow(RangeError)
    expect(
      resolveImageExportOptions(
        { scope: 'selection', scale: 0.5, pixelRatio: 2 },
        1
      )
    ).toMatchObject({ scale: 0.5, pixelRatio: 2 })
  })

  it('uses custom visual bounds for enclosed selection only if requested', () => {
    for (const nodeBounds of ['body', 'visual'] as const) {
      const t = setup({
        regionSelection: { nodeMatch: 'contained', nodeBounds }
      })
      t.controller.pointerDown(t.input(82, 144, { shiftKey: true }))
      t.controller.pointerMove(t.input(108, 164))
      t.controller.pointerUp(t.input(108, 164))
      expect(t.engine.getInteractionState().selectedNodeIds).toEqual(
        nodeBounds === 'visual' ? ['a'] : []
      )
    }
  })

  it('keeps pixel-wheel sensitivity while allowing an adjustable line factor', () => {
    const t = setup({ wheelLineHeightPx: 25 })
    t.controller.wheel({ x: 200, y: 150 }, 1, false, {
      mode: 1,
      pageHeight: 300
    })
    expect(t.engine.getViewport().zoom).toBeCloseTo(Math.exp(-0.05), 10)
    t.controller.wheel({ x: 200, y: 150 }, -25, false, {
      mode: 0,
      pageHeight: 300
    })
    expect(t.engine.getViewport().zoom).toBeCloseTo(1, 10)
    t.controller.dispose()
  })
})
