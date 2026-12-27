import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createViewport,
  worldToScreen,
  type GraphRegionCaptureData,
  type GraphRegionProposal,
  type InteractionStyleInput
} from '@graphspotlight/renderer'
import {
  createGraphInputController,
  startLasso,
  updateLasso,
  queryRegionSelection,
  applyRegionSelection,
  applyLassoSelection,
  createSelectionState,
  type RegionSelectionPolicy,
  type GraphInputControllerOptions
} from '@graphspotlight/interactions'
import { createRegionContext } from '../packages/engine/src/region-context.js'

function lasso(
  points: readonly [number, number][],
  mode: 'rectangle' | 'polygon' = 'rectangle'
) {
  const viewport = createViewport({ width: 400, height: 300 })
  let state = startLasso({
    screenPoint: { x: points[0][0], y: points[0][1] },
    viewport,
    mode
  }).state
  for (const [x, y] of points.slice(1))
    state = updateLasso(state, {
      screenPoint: { x, y },
      viewport,
      appendThreshold: 0
    }).state
  return state
}
const point = (x: number, y: number, extra = {}) => ({
  pointerId: 1,
  pointerType: 'mouse',
  point: { x, y },
  shiftKey: true,
  ...extra
})
function setup(
  region: RegionSelectionPolicy = {},
  options: GraphInputControllerOptions = {}
) {
  const renderer: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render() {},
    pick(screen, snapshot) {
      const node = snapshot!.nodes.find((node) => {
        const at = worldToScreen(snapshot!.viewport, node.position)
        return (
          Math.hypot(at.x - screen.x, at.y - screen.y) <=
          node.radius * snapshot!.viewport.zoom
        )
      })
      return node
        ? {
            type: 'node',
            nodeId: node.id,
            node,
            screenPoint: screen,
            worldPoint: node.position
          }
        : { type: 'canvas', screenPoint: screen, worldPoint: { x: 0, y: 0 } }
    }
  }
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 400, height: 300, zoom: 2 }),
    graph: {
      nodes: [
        { id: 'a', position: { x: -40, y: -20 } },
        { id: 'b', position: { x: 40, y: -20 } },
        { id: 'c', position: { x: 0, y: 50 } },
        { id: '', position: { x: -70, y: 50 } }
      ],
      edges: [
        { id: 'e', source: 'a', target: 'b', directed: true },
        { id: 'p', source: 'a', target: 'b', directed: false },
        { id: 'loop', source: 'a', target: 'a' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }
  })
  const events = vi.fn(),
    capture = vi.fn(),
    click = vi.fn()
  const controller = createGraphInputController(engine, renderer, {
    policy: { regionSelection: region },
    onRegionChange: events,
    onCapture: capture,
    onClick: click,
    ...options
  })
  const drag = () => {
    controller.pointerDown(point(80, 70))
    controller.pointerMove(point(320, 150))
    controller.pointerUp(point(320, 150, { shiftKey: false }))
  }
  const context = () => {
    const result = engine.captureRegionSelection()
    if (!result.ok) throw new Error(result.reason)
    return result.context
  }
  return {
    engine,
    renderer,
    controller,
    events,
    capture,
    click,
    drag,
    context,
    cleanup() {
      controller.dispose()
      engine.destroy()
    }
  }
}
describe('bounded region selection and endpoint policy', () => {
  it.each([
    ['merge', false],
    ['replace', false],
    ['reset', false],
    ['geometry change', false],
    ['merge', true],
    ['replace', true],
    ['reset', true]
  ] as const)(
    'handles %s palettes during a six-node Shift rectangle (empty label: %s)',
    (change, emptyLabel) => {
      const test = setup({ nodeMatch: 'touching' })
      const { engine, controller, events } = test
      const nodes = Array.from({ length: 6 }, (_, index) => ({
        id: String(index),
        position: { x: 20 * ((index % 3) - 1), y: 20 * Math.floor(index / 3) }
      }))
      engine.loadGraph({ nodes, edges: [] })
      engine.setInteractionState({ selectedNodeIds: ['0'] })
      const palette = (empty = false): InteractionStyleInput => ({
        selection: {
          node: { radius: 16 },
          edge: { endMarker: { size: 17 }, strokeDash: [4, 2] },
          ...(empty ? { label: {} } : {})
        }
      })
      if (change !== 'reset')
        engine.setInteractionStyles(
          palette(),
          change === 'replace' ? 'replace' : 'merge'
        )
      else
        engine.setInteractionStyles(
          emptyLabel ? { selection: { label: {} } } : {}
        )
      const active = engine.getInteractionStyles()
      controller.pointerDown(point(100, 90))
      controller.pointerMove(point(300, 250))
      expect(events.mock.calls.at(-1)![0]).toMatchObject({ phase: 'updated' })
      for (let repeat = 0; repeat < 2; repeat++) {
        if (change === 'reset') {
          engine.resetInteractionStyles()
          if (emptyLabel)
            engine.setInteractionStyles({ selection: { label: {} } })
        } else if (change === 'geometry change')
          engine.setInteractionStyles({ selection: { node: { radius: 24 } } })
        else engine.setInteractionStyles(palette(emptyLabel), change)
      }
      controller.pointerUp(point(300, 250))
      if (change === 'geometry change') {
        expect(events.mock.calls.at(-1)![0]).toMatchObject({
          phase: 'cancelled',
          reason: 'styles-changed'
        })
        expect(engine.getInteractionState().selectedNodeIds).toEqual(['0'])
      } else {
        expect(events.mock.calls.at(-1)![0]).toMatchObject({
          phase: 'applied',
          selectionOutcome: 'applied',
          nodeHits: 6
        })
        expect(engine.getInteractionState().selectedNodeIds).toEqual(
          nodes.map(({ id }) => id)
        )
        expect(engine.getInteractionStyles()).toBe(active)
      }
      test.cleanup()
    }
  )

  it('selects centers and every explicit endpoint-qualified edge key without touching source data', () => {
    const test = setup({ edges: 'both-endpoints' }),
      version = test.engine.snapshot().version,
      source = test.engine.snapshot().nodes
    const writes = vi.spyOn(test.engine, 'setInteractionState')
    test.drag()
    expect(test.engine.getInteractionState()).toMatchObject({
      selectedNodeIds: ['a', 'b'],
      selectedEdgeIds: ['e', 'p', 'loop']
    })
    expect(test.engine.snapshot().version).toBe(version)
    expect(test.engine.snapshot().nodes).toBe(source)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(test.capture.mock.calls).toEqual([
      [1, true],
      [1, false]
    ])
    expect(test.click).not.toHaveBeenCalled()
    expect(test.events.mock.calls.at(-1)![0]).toMatchObject({
      phase: 'applied',
      selectionOutcome: 'applied',
      nodeHits: 2,
      edgeHits: 3
    })
    test.cleanup()
  })
  it.each([
    ['rectangle', 0.5],
    ['rectangle', 1],
    ['rectangle', 2],
    ['polygon', 0.5],
    ['polygon', 1],
    ['polygon', 2]
  ] as const)(
    'matches center, touching and contained bounds for %s at zoom %s',
    (shape, zoom) => {
      const test = setup()
      test.engine.setViewport({ zoom })
      const capture = test.engine.captureRegionSelection({
        includeNodeBounds: true
      })
      if (!capture.ok) throw new Error(capture.reason)
      const data = capture.context.getData()!
      const vertices =
        shape === 'rectangle'
          ? [
              [100, 95],
              [256, 135]
            ]
          : [
              [100, 95],
              [256, 95],
              [256, 135],
              [100, 135]
            ]
      const selection = lasso(
        vertices.map(([x, y]) => [
          200 + ((x - 200) * zoom) / 2,
          150 + ((y - 150) * zoom) / 2
        ]),
        shape
      )
      expect(
        queryRegionSelection(selection, data, { nodeMatch: 'center' }).nodeIds
      ).toEqual(['a'])
      expect(
        queryRegionSelection(selection, data, { nodeMatch: 'contained' })
          .nodeIds
      ).toEqual([])
      expect(
        queryRegionSelection(selection, data, { nodeMatch: 'touching' }).nodeIds
      ).toEqual(['a', 'b'])
      test.cleanup()
    }
  )

  it('starts a shifted region over a node without publishing a drag', () => {
    const test = setup({ startOnElement: true })
    const before = test.engine.snapshot().version
    test.controller.pointerDown(point(120, 110))
    test.controller.pointerMove(point(330, 180))
    test.controller.pointerUp(point(330, 180))
    expect(test.events.mock.calls[0][0].phase).toBe('started')
    expect(test.engine.snapshot().version).toBe(before)
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    test.cleanup()
  })

  it('keeps a world-anchored region and commits once after camera auto-pan', () => {
    let sequence = 0
    const frames = new Map<number, (time: number) => void>()
    vi.stubGlobal('requestAnimationFrame', (frame: (time: number) => void) => {
      frames.set(++sequence, frame)
      return sequence
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
    const test = setup(
      {},
      {
        policy: {
          regionSelection: {},
          edgeAutoPan: { edgeZonePx: 40, speedPxPerSecond: 720 }
        }
      }
    )
    try {
      test.controller.pointerDown(point(80, 70))
      test.controller.pointerMove(point(399, 185))
      const initial = test.events.mock.calls.at(-1)![0].state!
      for (let t = 16; t <= 480; t += 16) {
        const pending = [...frames.values()]
        frames.clear()
        pending.forEach((frame) => frame(t))
      }
      expect(test.engine.getViewport().center.x).toBeGreaterThan(120)
      const current = test.events.mock.calls.at(-1)![0].state!
      expect(current.worldPoints[0].x).toBeCloseTo(initial.worldPoints[0].x, 10)
      expect(current.worldPoints[0].y).toBeCloseTo(initial.worldPoints[0].y, 10)
      expect(current.currentScreenPoint).toEqual({ x: 399, y: 185 })
      test.controller.pointerUp(point(399, 185))
      expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
        'a',
        'b'
      ])
      expect(
        test.events.mock.calls.filter(([event]) => event.phase === 'applied')
      ).toHaveLength(1)
      expect(frames.size).toBe(0)
    } finally {
      test.cleanup()
      vi.unstubAllGlobals()
    }
  })

  it('does not infer segment intersections and supports edge-only selection', () => {
    const test = setup(),
      ctx = test.context(),
      data = ctx.getData()!
    const cross = lasso([
      [180, 90],
      [220, 130]
    ])
    expect(
      queryRegionSelection(cross, data, { edges: 'both-endpoints' })
    ).toMatchObject({ nodeIds: [], edgeIds: [] })
    const hit = queryRegionSelection(
      lasso([
        [80, 70],
        [320, 150]
      ]),
      data,
      { nodes: false, edges: 'both-endpoints' }
    )
    expect(hit.nodeIds).toEqual([])
    expect(hit.edgeIds).toEqual(['e', 'p', 'loop'])
    ctx.end()
    test.cleanup()
  })
  it.each(['replace', 'add', 'subtract', 'toggle'] as const)(
    'composes normalized IDs with explicit %s while disabled edge selection stays untouched',
    (operation) => {
      const base = createSelectionState({
        selectedNodeIds: [1, 'hidden', '1'],
        selectedEdgeIds: ['old-edge']
      })
      const result = applyRegionSelection(
        base,
        { nodeIds: ['1', 'new'], edgeIds: ['new-edge'] },
        { operation }
      )
      const expected = {
        replace: [1, 'new'],
        add: [1, 'hidden', 'new'],
        subtract: ['hidden'],
        toggle: ['hidden', 'new']
      }[operation]
      expect(result.state.selectedNodeIds).toEqual(expected)
      expect(result.state.selectedEdgeIds).toEqual(['old-edge'])
      expect(Object.isFrozen(result.state.selectedNodeIds)).toBe(true)
      expect(base.selectedNodeIds).toEqual([1, 'hidden', '1'])
      expect(
        applyLassoSelection(base, ['1'], { mode: 'subtract' }).state
          .selectedNodeIds
      ).toEqual(['hidden'])
    }
  )
  it('handles inclusive polygon boundaries and self intersections without bounding-box fallback', () => {
    const test = setup(),
      ctx = test.context(),
      data = ctx.getData()!
    const polygon = lasso(
      [
        [100, 90],
        [300, 90],
        [200, 200]
      ],
      'polygon'
    )
    expect(queryRegionSelection(polygon, data).nodeIds).toEqual(['a', 'b'])
    const border = lasso(
      [
        [120, 110],
        [280, 110],
        [200, 180]
      ],
      'polygon'
    )
    expect(queryRegionSelection(border, data).nodeIds).toEqual(['a', 'b'])
    const crossed = lasso(
      [
        [80, 70],
        [320, 150],
        [80, 150],
        [320, 70]
      ],
      'polygon'
    )
    expect(queryRegionSelection(crossed, data).checks).toBeGreaterThan(0)
    expect(() =>
      queryRegionSelection(
        lasso(
          [
            [80, 70],
            [320, 70],
            [200, 70]
          ],
          'polygon'
        ),
        data
      )
    ).toThrow('noncollinear')
    ctx.end()
    test.cleanup()
  })
  it('preserves retained Core alias representations, including empty IDs, for an effective no-op', () => {
    const previous = createSelectionState({
      selectedNodeIds: [1, ''],
      selectedEdgeIds: [0]
    })
    const result = applyRegionSelection(
      previous,
      { nodeIds: ['1', ''], edgeIds: ['0'] },
      { edges: 'both-endpoints' }
    )
    expect(result.changed).toBe(false)
    expect(result.state).toEqual(previous)
  })
  it('rejects bounded captures, points, predicate work and complete result overflow instead of publishing partial hits', () => {
    const test = setup(),
      ctx = test.context(),
      data = ctx.getData()!,
      shape = lasso([
        [80, 70],
        [320, 150]
      ])
    expect(
      test.engine.captureRegionSelection({ limits: { maxNodes: 1 } })
    ).toMatchObject({ ok: false, reason: 'capture-budget' })
    expect(() =>
      queryRegionSelection(shape, data, { limits: { maxChecks: 2 } })
    ).toThrow('budget')
    expect(() =>
      queryRegionSelection(shape, data, { limits: { maxEdges: 1 } })
    ).toThrow('budget')
    expect(() =>
      applyRegionSelection(
        createSelectionState(),
        { nodeIds: ['a', 'b'], edgeIds: [] },
        { limits: { maxSelectionIds: 1 } }
      )
    ).toThrow('budget')
    const before = test.engine.getInteractionState().selectedNodeIds
    test.controller.pointerDown(point(80, 70))
    test.controller.pointerCancel(1)
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual(before)
    test.cleanup()
  })
  it('selects visible synthetic owners separately and preserves filtered source IDs under additive/subtractive refinement', () => {
    const test = setup()
    test.engine.setViewGroups({
      groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['g']
    })
    test.engine.setInteractionState({ selectedNodeIds: ['a'] })
    const ctx = test.context(),
      data = ctx.getData()!,
      group = data.nodes.find((node) => node.kind === 'synthetic')!
    expect(group.id).toBe(groupViewNodeId('g'))
    const shape = lasso([
      [Math.max(0, group.point.x - 10), Math.max(0, group.point.y - 10)],
      [Math.min(400, group.point.x + 10), Math.min(300, group.point.y + 10)]
    ])
    const hits = queryRegionSelection(shape, data)
    expect(hits.nodeIds).toEqual([group.id])
    expect(
      applyRegionSelection(data.selection, hits, { operation: 'add' }).state
        .selectedNodeIds
    ).toEqual(['a', group.id])
    expect(
      applyRegionSelection(
        createSelectionState({ selectedNodeIds: ['a', group.id] }),
        hits,
        { operation: 'subtract' }
      ).state.selectedNodeIds
    ).toEqual(['a'])
    ctx.end()
    test.cleanup()
  })
})
describe('live proposal validity and shared pointer lifetime', () => {
  it('accepts a closed polygon with real excursion and rejects changed policy on up without an intermediate move', () => {
    const test = setup({ shape: 'polygon' })
    test.controller.pointerDown(point(80, 70))
    for (const [x, y] of [
      [320, 70],
      [320, 150],
      [80, 150]
    ])
      test.controller.pointerMove(point(x, y))
    test.controller.pointerUp(point(80, 70))
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    test.cleanup()
    let enabled = true
    const changed = setup(
      {},
      { policy: () => ({ regionSelection: enabled ? {} : false }) }
    )
    changed.controller.pointerDown(point(80, 70))
    changed.controller.pointerMove(point(320, 150))
    enabled = false
    changed.controller.pointerUp(point(320, 150))
    expect(changed.engine.getInteractionState().selectedNodeIds).toEqual([])
    expect(changed.events.mock.calls.at(-1)?.[0].reason).toBe('policy-changed')
    changed.cleanup()
  })
  it('rejects excess polygon points and leaves the complete accepted selection intact', () => {
    const test = setup({ shape: 'polygon', limits: { maxPoints: 3 } })
    test.engine.setInteractionState({ selectedNodeIds: ['c'] })
    test.controller.pointerDown(point(80, 70))
    test.controller.pointerMove(point(320, 70))
    test.controller.pointerMove(point(320, 150))
    test.controller.pointerMove(point(80, 150))
    expect(test.events.mock.calls.at(-1)?.[0]).toMatchObject({
      phase: 'rejected',
      reason: 'point-budget'
    })
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual(['c'])
    test.cleanup()
  })
  it('does not publish a proposal after a callback changes the camera, and preserves postcommit outcome on observer failure', () => {
    const test = setup(
      {},
      {
        selectionControlled: false,
        onSelectionChange: () => test.engine.setViewport({ zoom: 3 })
      }
    )
    expect(() => test.drag()).toThrow('owner changed')
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([])
    expect(test.events.mock.calls.at(-1)?.[0]).toMatchObject({
      phase: 'rejected',
      selectionOutcome: 'proposed'
    })
    test.cleanup()
    const observer = new Error('postcommit observer')
    const committed = setup(
      {},
      {
        onRegionChange: (event) => {
          if (event.phase === 'applied') throw observer
        }
      }
    )
    expect(() => committed.drag()).toThrow(observer)
    expect(committed.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    expect(committed.capture.mock.calls).toEqual([
      [1, true],
      [1, false]
    ])
    committed.cleanup()
  })
  it('keeps a newer gesture/capture alive when the old release callback starts it then throws', () => {
    let once = false
    const test = setup(
      {},
      {
        onCapture: (_id, active) => {
          if (!active && !once) {
            once = true
            test.controller.pointerDown(point(80, 70, { pointerId: 2 }))
            throw new Error('old release')
          }
        }
      }
    )
    expect(() => test.drag()).toThrow('old release')
    test.controller.pointerMove(point(320, 150, { pointerId: 2 }))
    test.controller.pointerUp(point(320, 150, { pointerId: 2 }))
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    test.cleanup()
  })
  it('preserves a real postcommit proposal failure as primary when the terminal observer also throws', () => {
    const primary = new Error('committed proposal observer'),
      secondary = new Error('terminal observer'),
      reports = vi.fn()
    const test = setup(
      {},
      {
        onSelectionChange: (selection) => {
          test.engine.setInteractionState({
            ...test.engine.getInteractionState(),
            ...selection
          })
          throw primary
        },
        onRegionChange: (event) => {
          reports(event)
          if (event.phase === 'rejected') throw secondary
        }
      }
    )
    let caught: unknown
    try {
      test.drag()
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AggregateError)
    expect((caught as AggregateError).errors).toEqual([primary, secondary])
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([
      'a',
      'b'
    ])
    expect(reports.mock.calls.at(-1)?.[0]).toMatchObject({
      phase: 'rejected',
      selectionOutcome: 'applied'
    })
    test.cleanup()
  })
  it('does not retire a newer capture created during publication or the old invalidation callback', () => {
    const test = setup()
    let later: ReturnType<typeof test.context> | undefined
    const original = test.context()
    const off = test.engine.onLifecycle('view:changed', () => {
      later = test.context()
    })
    test.engine.setViewFilters([
      { id: 'all', kind: 'node-filter', predicate: () => true }
    ])
    expect(original.isCurrent()).toBe(false)
    expect(later!.getData()!.nodes.length).toBe(4)
    expect(later!.isCurrent()).toBe(true)
    off()
    const previous = later!
    previous.onInvalidated(() => {
      later = test.context()
    })
    test.engine.setViewport({ zoom: 3 })
    expect(previous.isCurrent()).toBe(false)
    expect(later).not.toBe(previous)
    expect(later!.isCurrent()).toBe(true)
    later!.end()
    test.cleanup()
  })
  it('does not release the newer native drag motion owner after an older region release throws', () => {
    let enabled = true,
      once = false
    const release = vi.fn()
    const test = setup(
      {},
      {
        policy: () => ({ regionSelection: enabled ? {} : false }),
        onCapture: (_id, active) => {
          if (!active && !once) {
            once = true
            enabled = false
            test.controller.pointerDown(point(120, 110, { pointerId: 2 }))
            test.controller.pointerMove(point(140, 120, { pointerId: 2 }))
            throw new Error('old region release')
          }
        }
      }
    )
    const acquire = vi
      .spyOn(test.engine, 'acquireMotion')
      .mockReturnValue(release)
    expect(() => test.drag()).toThrow('old region release')
    expect(acquire).toHaveBeenCalledTimes(1)
    expect(acquire).toHaveBeenCalledWith('drag')
    expect(release).not.toHaveBeenCalled()
    test.controller.pointerUp(point(140, 120, { pointerId: 2 }))
    expect(release).toHaveBeenCalledTimes(1)
    acquire.mockRestore()
    test.cleanup()
  })
  it('rechecks motion ownership after error cleanup itself starts a newer native drag', () => {
    let enabled = true,
      once = false,
      rejectUpdate = true
    const release = vi.fn()
    const test = setup(
      {},
      {
        policy: () => ({ regionSelection: enabled ? {} : false }),
        onRegionChange: (event) => {
          if (event.phase === 'updated' && rejectUpdate) {
            rejectUpdate = false
            throw new Error('old preview observer')
          }
        },
        onCapture: (_id, active) => {
          if (!active && !once) {
            once = true
            enabled = false
            test.controller.pointerDown(point(120, 110, { pointerId: 2 }))
            test.controller.pointerMove(point(140, 120, { pointerId: 2 }))
          }
        }
      }
    )
    const acquire = vi
      .spyOn(test.engine, 'acquireMotion')
      .mockReturnValue(release)
    test.controller.pointerDown(point(80, 70))
    expect(() => test.controller.pointerMove(point(320, 150))).toThrow(
      'old preview observer'
    )
    expect(acquire).toHaveBeenCalledTimes(1)
    expect(acquire).toHaveBeenCalledWith('drag')
    expect(release).not.toHaveBeenCalled()
    test.controller.pointerUp(point(140, 120, { pointerId: 2 }))
    expect(release).toHaveBeenCalledTimes(1)
    acquire.mockRestore()
    test.cleanup()
  })
  it.each([
    'source',
    'camera',
    'selection',
    'view',
    'styles',
    'unmount'
  ] as const)(
    'actually invalidates an initially current delayed proposal on %s',
    (kind) => {
      let proposal: GraphRegionProposal | undefined,
        selection: GraphRegionSelectionLike | undefined
      const onSelectionChange = vi.fn((next, meta) => {
        selection = next
        proposal = meta
      })
      const test = setup({}, { onSelectionChange })
      test.drag()
      expect(onSelectionChange).toHaveBeenCalledTimes(1)
      expect(proposal!.isCurrent()).toBe(true)
      expect(test.engine.getInteractionState().selectedNodeIds).toEqual([])
      if (kind === 'source') test.engine.store.addNode({ id: 'later' })
      if (kind === 'camera') test.engine.setViewport({ zoom: 3 })
      if (kind === 'selection')
        test.engine.setInteractionState({ selectedNodeIds: ['c'] })
      if (kind === 'view')
        test.engine.setViewFilters([
          { id: 'same', kind: 'node-filter', predicate: () => true }
        ])
      if (kind === 'styles')
        test.engine.setStyleRules({
          nodes: [
            {
              id: 'hide',
              when: () => true,
              appearance: { node: { visible: false } }
            }
          ]
        })
      if (kind === 'unmount') test.engine.unmount()
      expect(proposal!.isCurrent()).toBe(false)
      if (proposal!.isCurrent())
        test.engine.setInteractionState({
          ...test.engine.getInteractionState(),
          ...selection!
        })
      expect(test.engine.getInteractionState().selectedNodeIds).toEqual(
        kind === 'selection' ? ['c'] : []
      )
      test.cleanup()
    }
  )
  it('drops geometry when proposing, then drops real host access after invalidation', () => {
    const test = setup(),
      ctx = test.context(),
      version = vi.spyOn(test.engine.store, 'getVersion')
    expect(ctx.getData()!.nodes.length).toBeGreaterThan(0)
    expect(ctx.isCurrent()).toBe(true)
    expect(version.mock.calls.length).toBeGreaterThan(0)
    const proposal = ctx.prepareProposal(1)!
    expect(ctx.getData()).toBeNull()
    expect(proposal.isCurrent()).toBe(true)
    ctx.end('disposed')
    const count = version.mock.calls.length
    expect(proposal.isCurrent()).toBe(false)
    expect(ctx.isCurrent()).toBe(false)
    expect(version.mock.calls.length).toBe(count)
    version.mockRestore()
    test.cleanup()
  })
  it('checks live policy on delayed acceptance, then releases that callback on invalidation/dispose', () => {
    let enabled = true,
      proposal: GraphRegionProposal | undefined
    const readPolicy = vi.fn(() => ({
      regionSelection: enabled ? {} : (false as const)
    }))
    const test = setup(
      {},
      {
        policy: readPolicy,
        onSelectionChange: (_next, meta) => {
          proposal = meta
        }
      }
    )
    test.drag()
    const before = readPolicy.mock.calls.length
    expect(proposal!.isCurrent()).toBe(true)
    expect(readPolicy.mock.calls.length).toBeGreaterThan(before)
    enabled = false
    expect(proposal!.isCurrent()).toBe(false)
    const count = readPolicy.mock.calls.length
    expect(proposal!.isCurrent()).toBe(false)
    expect(readPolicy).toHaveBeenCalledTimes(count)
    test.cleanup()
  })
  it('uses a real slim host guard and releases all callbacks even when one observer throws', () => {
    const data = {
      viewport: createViewport({ width: 100, height: 100 }),
      selection: { selectedNodeIds: [], selectedEdgeIds: [] },
      nodes: [],
      edges: [],
      omissions: {}
    } as GraphRegionCaptureData
    const valid = vi.fn(() => true),
      release = vi.fn(),
      ctx = createRegionContext(data, { valid, release }),
      first = vi.fn(() => {
        throw new Error('observer')
      }),
      second = vi.fn()
    ctx.onInvalidated(first)
    ctx.onInvalidated(second)
    const proposal = ctx.prepareProposal(1)!
    expect(proposal.isCurrent()).toBe(true)
    expect(valid).toHaveBeenCalled()
    expect(() => ctx.end()).toThrow('cleanup')
    expect(release).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
    const calls = valid.mock.calls.length
    expect(proposal.isCurrent()).toBe(false)
    expect(valid).toHaveBeenCalledTimes(calls)
  })
  it('Escape cancels preview or a pending proposal, and a newer owner survives stale end/cancel', () => {
    let proposal: GraphRegionProposal | undefined
    const test = setup(
      {},
      {
        onSelectionChange: (_selection, meta) => {
          proposal = meta
        }
      }
    )
    test.controller.pointerDown(point(80, 70))
    test.controller.pointerMove(point(320, 150))
    expect(test.controller.cancelGesture('escape')).toBe(true)
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([])
    test.drag()
    expect(proposal!.isCurrent()).toBe(true)
    expect(test.controller.cancelGesture('escape')).toBe(true)
    expect(proposal!.isCurrent()).toBe(false)
    const first = test.context(),
      old = first.prepareProposal(2)!,
      next = test.context()
    first.end('stale')
    expect(old.isCurrent()).toBe(false)
    expect(next.isCurrent()).toBe(true)
    next.end()
    test.cleanup()
  })
  it('takes a background press that stays in place as a click', () => {
    const still = (region: RegionSelectionPolicy, shiftKey = false) => {
      const test = setup(region)
      const { engine, controller } = test
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: ['a']
      })
      controller.pointerDown(point(300, 40, { shiftKey }))
      controller.pointerUp(point(301, 40, { shiftKey }))
      const clicked = test.click.mock.calls.map(([picked]) => picked.type)
      const selected = engine.getInteractionState().selectedNodeIds
      test.cleanup()
      return { clicked, selected }
    }
    expect(still({ activation: 'background' })).toEqual({
      clicked: ['canvas'],
      selected: []
    })
    // It adds nothing, so what is selected stays.
    expect(still({ activation: 'background', operation: 'add' })).toEqual({
      clicked: ['canvas'],
      selected: ['a']
    })
    expect(still({}, true)).toEqual({ clicked: [], selected: ['a'] })
  })
  it('cancels a touch region before the existing pinch transition without a click', () => {
    const test = setup({ activation: 'background' })
    test.controller.pointerDown(point(80, 70, { pointerType: 'touch' }))
    test.controller.pointerMove(point(90, 80, { pointerType: 'touch' }))
    test.controller.pointerDown(
      point(320, 150, { pointerType: 'touch', pointerId: 2, isPrimary: false })
    )
    test.controller.pointerUp(point(90, 80, { pointerType: 'touch' }))
    test.controller.pointerUp(
      point(320, 150, { pointerType: 'touch', pointerId: 2 })
    )
    expect(test.engine.getInteractionState().selectedNodeIds).toEqual([])
    expect(
      test.events.mock.calls.some(
        ([event]) => event.phase === 'cancelled' && event.reason === 'pinch'
      )
    ).toBe(true)
    expect(test.click).not.toHaveBeenCalled()
    test.cleanup()
  })
})
type GraphRegionSelectionLike = {
  readonly selectedNodeIds: readonly (string | number)[]
  readonly selectedEdgeIds: readonly (string | number)[]
}
