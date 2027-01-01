import { describe, expect, it, vi } from 'vitest'
import {
  createGraphInputController,
  type GraphInputPolicy,
  type GraphInputHost,
  type GraphPointerInput
} from '@graphspotlight/interactions'
import {
  createViewport,
  screenToWorld,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type PickResult
} from '@graphspotlight/renderer'

const touch = (id: number, x: number, y = 150): GraphPointerInput => ({
  pointerId: id,
  pointerType: 'touch',
  isPrimary: id === 1,
  button: 0,
  point: { x, y }
})
const node: PickResult = {
  type: 'node',
  nodeId: 'a',
  node: {
    id: 'a',
    key: 'a',
    position: { x: 10, y: 20 },
    size: { width: 24, height: 24 },
    radius: 12,
    style: DEFAULT_RENDER_THEME.node,
    attributes: {},
    needsLayout: false
  },
  screenPoint: { x: 200, y: 150 },
  worldPoint: { x: 10, y: 20 }
}
function setup(
  policy: GraphInputPolicy = {},
  picked: PickResult | null = null,
  guardedPick?: () => PickResult | null,
  acquireMotion?: GraphInputHost['acquireMotion'],
  onNodeDoubleClick?: () => void
) {
  let viewport = createViewport({
      width: 400,
      height: 300,
      zoom: 1,
      maxZoom: 4
    }),
    interaction = { ...DEFAULT_INTERACTION_RENDER_STATE }
  const writes = vi.fn(),
    onClick = vi.fn(),
    onDragEnd = vi.fn(),
    onDragLifecycle = vi.fn(),
    onPanCancel = vi.fn(),
    onPanLifecycle = vi.fn(),
    capture = vi.fn(),
    long = vi.fn(),
    hover = vi.fn(),
    onSelectionChange = vi.fn()
  const renderer = {
    pick: vi.fn(
      () =>
        picked ?? {
          type: 'canvas' as const,
          screenPoint: { x: 0, y: 0 },
          worldPoint: { x: 0, y: 0 }
        }
    )
  }
  const controller = createGraphInputController(
    {
      ...(guardedPick === undefined ? {} : { pick: guardedPick }),
      acquireMotion,
      getViewport: () => viewport,
      setViewport: (next) => {
        viewport = next
      },
      getInteractionState: () => interaction,
      setInteractionState: (next) => {
        interaction = next
      },
      store: { updateNodePosition: writes }
    },
    renderer,
    {
      policy,
      onNodeDoubleClick,
      onClick,
      onDragEnd,
      onDragLifecycle,
      onPanCancel,
      onPanLifecycle,
      onCapture: capture,
      onLongPress: long,
      onSelectionChange,
      onHoverChange: hover
    }
  )
  return {
    controller,
    viewport: () => viewport,
    interaction: () => interaction,
    set: (next: typeof interaction) => {
      interaction = next
    },
    writes,
    onClick,
    onDragEnd,
    onDragLifecycle,
    onPanCancel,
    onPanLifecycle,
    capture,
    long,
    onSelectionChange,
    renderer,
    hover
  }
}
/** A graph whose items depend on the point. */
function setupAt(pick: (x: number, y: number) => object | null) {
  const input = setup()
  input.renderer.pick.mockImplementation(((point: {
    x: number
    y: number
  }) => ({
    ...(pick(point.x, point.y) ?? { type: 'canvas' }),
    screenPoint: point,
    worldPoint: point
  })) as never)
  return input
}

describe('shared pointer gestures', () => {
  it.each(['motion release', 'capture release'])(
    'publishes one terminal pan event when %s throws',
    (failure) => {
      const fail = () => {
        throw new Error(failure)
      }
      const input = setup({}, null, undefined, () =>
        failure === 'motion release' ? fail : () => {}
      )
      if (failure === 'capture release')
        input.capture.mockImplementation((_id, active) => {
          if (!active) fail()
        })
      input.controller.pointerDown(touch(1, 60))
      input.controller.pointerMove(touch(1, 110))
      expect(() => input.controller.pointerUp(touch(1, 110))).toThrow(failure)
      input.controller.dispose()
      expect(input.onPanLifecycle.mock.calls).toEqual([
        [{ phase: 'started' }],
        [{ phase: 'completed' }]
      ])
    }
  )

  it('accepts a tap that is not quite still, and only from a finger', () => {
    for (const [pointerType, distance, clicks] of [
      ['touch', 7, 1],
      ['touch', 9, 0],
      ['mouse', 4, 1],
      ['mouse', 5, 0]
    ] as const) {
      const { controller, onClick, writes } = setup({}, node)
      const at = (x: number) => ({ ...touch(1, x), pointerType, buttons: 1 })
      controller.pointerDown(at(200))
      controller.pointerMove(at(200 + distance))
      controller.pointerUp(at(200 + distance))
      expect(onClick).toHaveBeenCalledTimes(clicks)
      expect(writes).toHaveBeenCalledTimes(1 - clicks)
    }
  })

  it('keeps the chosen drag threshold for a mouse and doubles it for a finger', () => {
    const { controller, onClick } = setup({ dragThresholdPx: 0 }, node)
    controller.pointerDown(touch(1, 200))
    controller.pointerMove(touch(1, 201))
    controller.pointerUp(touch(1, 201))
    expect(onClick).not.toHaveBeenCalled()
  })

  describe('a tap beside an item', () => {
    // A node of 8 pixels with its center at (200, 150) and an edge to its right.
    const edge = {
      type: 'edge',
      edgeId: 'e',
      edge: { id: 'e', key: 'e' },
      distance: 2
    }
    const near = { ...node, label: { kind: 'node' } }
    const small = setupAt((x, y) =>
      Math.hypot(x - 210, y - 170) <= 6
        ? near
        : x > 210 && Math.abs(y - 170) <= 6
          ? edge
          : null
    )
    const press = (x: number, y: number, pointerType = 'touch') => {
      small.onClick.mockClear()
      const input = { ...touch(1, x, y), pointerType }
      small.controller.pointerDown(input)
      small.controller.pointerUp(input)
      return small.onClick.mock.calls[0]?.[0] as PickResult | undefined
    }

    it('reaches a small node, and reports where the finger was', () => {
      const picked = press(190, 170)
      expect(picked).toMatchObject({
        type: 'node',
        nodeId: 'a',
        screenPoint: { x: 190, y: 170 },
        label: undefined
      })
      expect(press(210, 148)).toMatchObject({ type: 'node' })
    })

    it('prefers the node to its edge right beside it', () => {
      expect(press(221, 170)).toMatchObject({ type: 'node' })
      expect(press(260, 170)).toMatchObject({ type: 'edge' })
      expect(press(260, 184)).toMatchObject({ type: 'edge' })
    })

    it('still finds empty places, and leaves the mouse exact', () => {
      expect(press(170, 170)).toMatchObject({ type: 'canvas' })
      expect(press(190, 170, 'mouse')).toMatchObject({ type: 'canvas' })
    })

    it('moves the graph when a finger drags beside a node', () => {
      small.controller.pointerDown(touch(1, 190, 170))
      small.controller.pointerMove(touch(1, 150, 170))
      small.controller.pointerUp(touch(1, 150, 170))
      expect(small.writes).not.toHaveBeenCalled()
    })
  })

  it('selects with a tap although the page owns touch scrolling', () => {
    const page = setup({ touchOwnership: 'page' }, node)
    const { controller } = page
    // The browser keeps the gesture: nothing is captured or consumed.
    expect(controller.pointerDown(touch(1, 200))).toBe(false)
    expect(controller.pointerMove(touch(1, 202))).toBe(false)
    expect(controller.pointerUp(touch(1, 202))).toBe(false)
    expect(page.capture).not.toHaveBeenCalled()
    expect(page.onClick).toHaveBeenCalledOnce()
    expect(page.onSelectionChange).toHaveBeenCalledWith({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })

    // A scroll, a swipe and a pinch are not taps.
    controller.pointerDown(touch(1, 200))
    controller.pointerCancel(1)
    controller.pointerUp(touch(1, 200))
    controller.pointerDown(touch(1, 200))
    controller.pointerMove(touch(1, 240))
    controller.pointerUp(touch(1, 200))
    controller.pointerDown(touch(1, 200))
    controller.pointerDown(touch(2, 300))
    controller.pointerUp(touch(2, 300))
    controller.pointerUp(touch(1, 200))
    expect(page.onClick).toHaveBeenCalledOnce()
    expect(page.writes).not.toHaveBeenCalled()
    controller.dispose()

    const off = setup({ touchOwnership: 'page', touch: false }, node)
    off.controller.pointerDown(touch(1, 200))
    off.controller.pointerUp(touch(1, 200))
    expect(off.onClick).not.toHaveBeenCalled()
    off.controller.dispose()
  })

  it('releases a primary motion handle returned after reentrant disposal', () => {
    const release = vi.fn()
    const input = setup({}, null, undefined, () => {
      input.controller.dispose()
      return release
    })
    input.controller.pointerDown(touch(1, 60))
    input.controller.pointerMove(touch(1, 110))
    expect(input.viewport().center).toEqual({ x: 0, y: 0 })
    expect(release).toHaveBeenCalledOnce()
    expect(input.onPanLifecycle.mock.calls).toEqual([
      [{ phase: 'started' }],
      [{ phase: 'cancelled', reason: 'disposed' }]
    ])
  })

  it('reports one pan cancellation only after actual movement', () => {
    const input = setup()
    input.controller.pointerDown(touch(1, 60))
    input.controller.pointerMove(touch(1, 62))
    expect(input.onPanLifecycle).not.toHaveBeenCalled()
    input.controller.pointerMove(touch(1, 100))
    input.controller.pointerCancel(1, 'lost-pointer-capture')
    input.controller.pointerCancel(1)
    input.controller.pointerUp(touch(1, 100))
    expect(input.onPanLifecycle.mock.calls).toEqual([
      [{ phase: 'started' }],
      [{ phase: 'cancelled', reason: 'lost-pointer-capture' }]
    ])
    expect(input.onPanCancel.mock.calls).toEqual([['lost-pointer-capture']])
  })

  it('refreshes independent label metadata on one owner without owner-state churn', () => {
    const label = (id: string, text = id): PickResult => ({
      ...node,
      label: {
        id,
        ownerType: 'node',
        ownerId: 'a',
        ownerKey: 'a',
        text,
        position: { x: 10, y: 20 },
        style: DEFAULT_RENDER_THEME.label,
        screenCenter: { x: 200, y: 150 },
        bounds: { left: 180, right: 220, top: 140, bottom: 160 }
      }
    })
    let current = label('first')
    const input = setup({}, null, () => current)
    const move = { ...touch(1, 200), pointerType: 'mouse' }
    input.controller.pointerMove(move)
    const ownerState = input.interaction()
    current = label('second')
    input.controller.pointerMove(move)
    expect(input.interaction()).toBe(ownerState)
    expect(input.hover.mock.calls.map(([pick]) => pick.label.id)).toEqual([
      'first',
      'second'
    ])
    current = label('second')
    input.controller.pointerMove(move)
    expect(input.hover).toHaveBeenCalledTimes(2)
    current = label('second', 'Updated full text')
    input.controller.pointerMove(move)
    expect(input.hover).toHaveBeenCalledTimes(3)
    current = node
    input.controller.pointerMove(move)
    expect(input.hover).toHaveBeenCalledTimes(4)
    expect(input.interaction()).toBe(ownerState)
    input.controller.pointerLeave()
    expect(input.hover).toHaveBeenLastCalledWith(null)
    input.controller.dispose()
  })
  it('respects guarded null picks instead of falling back to stale renderer targets', () => {
    const input = setup({}, node, () => null)
    input.controller.pointerDown({ ...touch(1, 200), pointerType: 'mouse' })
    input.controller.pointerUp({ ...touch(1, 200), pointerType: 'mouse' })
    expect(input.renderer.pick).not.toHaveBeenCalled()
    expect(input.writes).not.toHaveBeenCalled()
    expect(input.onClick).not.toHaveBeenCalled()
    expect(input.onSelectionChange).not.toHaveBeenCalled()
    input.controller.dispose()
  })
  it('anchors pinch to the original world midpoint, including translation and zoom limits', () => {
    const input = setup()
    input.controller.pointerDown(touch(1, 100))
    input.controller.pointerDown(touch(2, 300))
    const anchor = screenToWorld(input.viewport(), { x: 200, y: 150 })
    input.controller.pointerMove(touch(2, 400))
    expect(input.viewport().zoom).toBe(1.5)
    expect(screenToWorld(input.viewport(), { x: 250, y: 150 })).toEqual(anchor)
    input.controller.pointerMove(touch(2, 1500))
    expect(input.viewport().zoom).toBe(4)
    expect(screenToWorld(input.viewport(), { x: 800, y: 150 })).toEqual(anchor)
    input.controller.dispose()
  })
  it('rebases one remaining touch to pan after pinch with no jump or ghost click', () => {
    const input = setup()
    input.controller.pointerDown(touch(1, 100))
    input.controller.pointerDown(touch(2, 300))
    input.controller.pointerMove(touch(2, 400))
    input.controller.pointerUp(touch(2, 400))
    const before = input.viewport()
    input.controller.pointerMove(touch(1, 115))
    expect(input.viewport().center.x).toBeCloseTo(
      before.center.x - 15 / before.zoom
    )
    input.controller.pointerUp(touch(1, 115))
    expect(input.onClick).not.toHaveBeenCalled()
    expect(input.onSelectionChange).not.toHaveBeenCalled()
    input.controller.dispose()
  })
  it.each(['escape', 'lost-pointer-capture', 'pointer-cancel'] as const)(
    'ends a drag of one node with the reason %s and its current position',
    (reason) => {
      const input = setup({}, node)
      input.controller.pointerDown(touch(1, 200))
      input.controller.pointerMove(touch(1, 220))
      if (reason === 'escape') input.controller.cancelGesture(reason)
      else input.controller.pointerCancel(1, reason)
      input.controller.pointerUp(touch(1, 240))
      expect(input.onDragEnd).toHaveBeenCalledOnce()
      expect(input.onDragEnd.mock.calls[0]![0]).toMatchObject({
        cancelReason: reason,
        position: { x: 30, y: 20 }
      })
      input.controller.dispose()
    }
  )
  it('ends a completed drag without a cancel reason, and stays silent after new graph data', () => {
    const input = setup({}, node)
    input.controller.pointerDown(touch(1, 200))
    input.controller.pointerMove(touch(1, 220))
    input.controller.pointerUp(touch(1, 220))
    expect(input.onDragEnd).toHaveBeenCalledOnce()
    expect(input.onDragEnd.mock.calls[0]![0]).not.toHaveProperty('cancelReason')
    input.controller.pointerDown(touch(1, 200))
    input.controller.pointerMove(touch(1, 220))
    input.controller.pointerCancel(1, 'graph-updated')
    expect(input.onDragEnd).toHaveBeenCalledOnce()
    input.controller.dispose()
  })
  it('ends node drag once when a second finger starts pinch and never resumes the old drag', () => {
    const input = setup({}, node)
    input.controller.pointerDown(touch(1, 200))
    input.controller.pointerMove(touch(1, 220))
    expect(input.writes).toHaveBeenLastCalledWith('a', { x: 30, y: 20 })
    input.controller.pointerDown(touch(2, 300))
    expect(input.onDragEnd).toHaveBeenCalledOnce()
    expect(input.onDragEnd.mock.calls[0]![0]).toMatchObject({
      cancelReason: 'pinch',
      position: { x: 30, y: 20 }
    })
    const count = input.writes.mock.calls.length
    input.controller.pointerMove(touch(2, 350))
    input.controller.pointerUp(touch(2, 350))
    input.controller.pointerMove(touch(1, 240))
    input.controller.pointerUp(touch(1, 240))
    expect(input.writes).toHaveBeenCalledTimes(count)
    expect(input.onClick).not.toHaveBeenCalled()
    input.controller.dispose()
  })
  it('leaves page-owned touch and form/layer targets alone while mouse remains configurable', () => {
    const page = setup({ touchOwnership: 'page' })
    expect(page.controller.pointerDown(touch(1, 100))).toBe(false)
    expect(page.capture).not.toHaveBeenCalled()
    expect(
      page.controller.pointerDown({
        ...touch(1, 100),
        pointerType: 'mouse',
        allowed: false
      })
    ).toBe(false)
    expect(
      page.controller.pointerDown({ ...touch(1, 100), pointerType: 'mouse' })
    ).toBe(true)
    page.controller.pointerCancel()
    page.controller.dispose()
    const disabled = setup({
      pan: false,
      drag: false,
      click: false,
      selection: false,
      zoom: false
    })
    expect(
      disabled.controller.pointerDown({
        ...touch(1, 100),
        pointerType: 'mouse'
      })
    ).toBe(false)
    disabled.controller.pointerCancel()
    disabled.controller.dispose()
  })
  it('follows the fingers of a trackpad pinch and allows independent sensitivity', () => {
    const point = { x: 200, y: 150 }
    const plain = setup()
    plain.controller.wheel(point, -10)
    expect(plain.viewport().zoom).toBeCloseTo(Math.exp(0.02), 5)
    plain.controller.dispose()
    // Browsers report a pinch to twice the size as -100 * ln 2 in small steps.
    const pinch = setup()
    for (let step = 0; step < 10; step++)
      pinch.controller.wheel(point, -10 * Math.LN2, true)
    expect(pinch.viewport().zoom).toBeCloseTo(2, 5)
    pinch.controller.dispose()
    const input = setup({
      wheelZoomSensitivity: 0.004,
      pinchZoomSensitivity: 0.014
    })
    input.controller.wheel(point, -10)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.04))
    input.controller.wheel(point, -10, true)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.18))
    input.controller.dispose()
  })

  it('does not jump when a mouse wheel with Ctrl reports a large step', () => {
    for (const policy of [{}, { pinchZoomSensitivity: 0.05 }]) {
      const input = setup(policy)
      const wheel = (delta: number) =>
        input.controller.wheel({ x: 200, y: 150 }, delta, true)
      wheel(-120)
      expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.25))
      wheel(120)
      expect(input.viewport().zoom).toBeCloseTo(1)
      input.controller.dispose()
    }
  })

  it('makes line-mode stepping explicit and keeps pixel, page and pinch deltas continuous', () => {
    const input = setup({ wheelLineStepFactor: 1.25, wheelLineHeightPx: 16 })
    const point = { x: 70, y: 80 }
    const anchor = screenToWorld(input.viewport(), point)
    const wheel = (delta: number, mode: number, pinch = false) =>
      input.controller.wheel(point, delta, pinch, { mode, pageHeight: 100 })
    wheel(-3, 1)
    expect(input.viewport().zoom).toBe(1.25)
    expect(screenToWorld(input.viewport(), point).x).toBeCloseTo(anchor.x)
    wheel(1, 1)
    expect(input.viewport().zoom).toBe(1)
    wheel(-0.5, 0)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.001))
    wheel(-1, 2)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.201))
    // Three lines are 48 pixels, more than one step of a pinch may zoom.
    wheel(-3, 1, true)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.451))
    wheel(0, 1)
    expect(input.viewport().zoom).toBeCloseTo(Math.exp(0.451))
    input.controller.dispose()
  })

  it('opts into middle-button pan and background double-click zoom', () => {
    const mouse = (x: number) => ({
      ...touch(1, x),
      pointerType: 'mouse',
      button: 1
    })
    const plain = setup()
    expect(plain.controller.pointerDown(mouse(100))).toBe(false)
    expect(plain.controller.doubleClick({ x: 100, y: 100 })).toBe(false)
    plain.controller.dispose()
    const input = setup({ middleButtonPan: true, doubleClickZoom: 2 })
    expect(input.controller.pointerDown(mouse(100))).toBe(true)
    input.controller.pointerMove(mouse(140))
    input.controller.pointerUp(mouse(140))
    expect(input.viewport().center.x).toBe(-40)
    expect(input.onClick).not.toHaveBeenCalled()
    const point = { x: 100, y: 100 },
      anchor = screenToWorld(input.viewport(), point)
    expect(input.controller.doubleClick(point)).toBe(true)
    expect(input.viewport().zoom).toBe(2)
    expect(screenToWorld(input.viewport(), point)).toEqual(anchor)
    input.controller.doubleClick(point, true)
    expect(input.viewport().zoom).toBe(1)
    input.controller.dispose()
  })

  it('does not report a double click when the second press was a drag', () => {
    const onNodeDoubleClick = vi.fn()
    const input = setup({}, node, undefined, undefined, onNodeDoubleClick)
    const mouse = (x: number) => ({ ...touch(1, x), pointerType: 'mouse' })
    const point = { x: 200, y: 200 }
    const event = {} as MouseEvent
    input.controller.pointerDown(mouse(200))
    input.controller.pointerMove(mouse(240))
    input.controller.pointerUp(mouse(240))
    expect(input.controller.doubleClick(point, false, event)).toBe(false)
    input.controller.pointerDown(mouse(200))
    input.controller.pointerUp(mouse(200))
    expect(input.controller.doubleClick(point, false, event)).toBe(true)
    expect(onNodeDoubleClick).toHaveBeenCalledOnce()
  })

  it('releases a lost mouse pan once without moving or clicking on later input', () => {
    const input = setup()
    const mouse = (x: number, buttons: number) => ({
      ...touch(1, x),
      pointerType: 'mouse',
      buttons
    })
    input.controller.pointerDown(mouse(100, 1))
    input.controller.pointerMove(mouse(130, 1))
    const before = input.viewport()
    input.controller.pointerMove(mouse(230, 0))
    input.controller.pointerMove(mouse(240, 0))
    input.controller.pointerUp(mouse(240, 0))
    input.controller.pointerCancel(1, 'lost-pointer-capture')
    expect(input.viewport()).toBe(before)
    expect(input.onPanCancel.mock.calls).toEqual([['pointer-buttons-released']])
    expect(input.capture.mock.calls).toEqual([
      [1, true],
      [1, false]
    ])
    expect(input.onClick).not.toHaveBeenCalled()
  })

  it('cancels a started mouse drag once when its button mask is lost', () => {
    const input = setup({}, node)
    const mouse = (x: number, buttons: number) => ({
      ...touch(1, x),
      pointerType: 'mouse',
      buttons
    })
    input.controller.pointerDown(mouse(200, 1))
    input.controller.pointerMove(mouse(230, 1))
    input.controller.pointerMove(mouse(260, 0))
    input.controller.pointerUp(mouse(260, 0))
    expect(input.writes).toHaveBeenCalledOnce()
    expect(input.onClick).not.toHaveBeenCalled()
    expect(
      input.onDragLifecycle.mock.calls.map(([event]) => [
        event.phase,
        event.reason
      ])
    ).toEqual([
      ['started', undefined],
      ['cancelled', 'pointer-buttons-released']
    ])
  })

  it.each(['pen', 'touch'])(
    'does not treat zero buttons as a %s release',
    (pointerType) => {
      const input = setup()
      const event = (x: number) => ({ ...touch(1, x), pointerType, buttons: 0 })
      input.controller.pointerDown(event(100))
      input.controller.pointerMove(event(130))
      expect(input.viewport().center.x).toBe(-30)
      input.controller.pointerUp(event(130))
      expect(input.onPanCancel).not.toHaveBeenCalled()
    }
  )

  it('cancels every capture and long-press timer without click after cancellation/lost capture', () => {
    vi.useFakeTimers()
    try {
      const input = setup()
      input.controller.pointerDown(touch(1, 100))
      input.controller.pointerDown(touch(2, 300))
      input.controller.pointerCancel(2)
      expect(input.capture).toHaveBeenCalledWith(1, false)
      expect(input.capture).toHaveBeenCalledWith(2, false)
      input.controller.pointerUp(touch(1, 100))
      vi.advanceTimersByTime(1000)
      expect(input.long).not.toHaveBeenCalled()
      expect(input.onClick).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
      input.controller.dispose()
    } finally {
      vi.useRealTimers()
    }
  })
  it('emits one stationary long press, suppresses tap, and cancels it after movement', () => {
    vi.useFakeTimers()
    try {
      const input = setup({ longPressMs: 400 }, node)
      input.controller.pointerDown(touch(1, 200))
      vi.advanceTimersByTime(400)
      expect(input.long).toHaveBeenCalledOnce()
      expect(input.onDragEnd).not.toHaveBeenCalled()
      input.controller.pointerUp(touch(1, 200))
      expect(input.onClick).not.toHaveBeenCalled()
      input.controller.pointerDown(touch(1, 200))
      input.controller.pointerMove(touch(1, 230))
      vi.advanceTimersByTime(1000)
      expect(input.long).toHaveBeenCalledOnce()
      input.controller.dispose()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
  it('releases capture and timers without publishing to a destroyed host', () => {
    vi.useFakeTimers()
    try {
      const input = setup({}, node)
      input.controller.wheel({ x: 200, y: 150 }, -100)
      input.controller.pointerDown(touch(1, 200))
      const interaction = input.interaction()
      expect(vi.getTimerCount()).toBeGreaterThan(0)

      input.controller.dispose({ hostDestroyed: true })
      input.controller.dispose()
      expect(input.controller.pointerUp(touch(1, 200))).toBe(false)
      expect(input.capture.mock.calls).toEqual([
        [1, true],
        [1, false]
      ])
      expect(input.interaction()).toBe(interaction)
      expect(vi.getTimerCount()).toBe(0)
      vi.advanceTimersByTime(1000)
      expect(input.long).not.toHaveBeenCalled()
      expect(input.onClick).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
  it('keeps selection externally controlled and ignores extra touch/non-primary mouse pointers', () => {
    const input = setup({}, node)
    input.controller.pointerDown(touch(1, 200))
    input.controller.pointerUp(touch(1, 200))
    expect(input.onSelectionChange).toHaveBeenCalledWith({
      selectedNodeIds: ['a'],
      selectedEdgeIds: []
    })
    expect(input.interaction().selectedNodeIds).toEqual([])
    input.controller.pointerDown(touch(1, 100))
    input.controller.pointerDown(touch(2, 300))
    expect(input.controller.pointerDown(touch(3, 320))).toBe(false)
    input.controller.pointerCancel()
    expect(
      input.controller.pointerDown({ ...touch(2, 100), pointerType: 'mouse' })
    ).toBe(false)
    input.controller.dispose()
  })
  it('ends the hover when the pointer jumps onto a panel, but not onto a card', () => {
    const input = setup({}, node)
    const at = (target?: object): GraphPointerInput => ({
      ...touch(1, 200),
      pointerType: 'mouse',
      allowed: target === undefined,
      nativeEvent: { target } as unknown as PointerEvent
    })
    const button = (inside: string) => ({
      closest: (selector: string) => (selector === `[${inside}]` ? {} : null)
    })
    const panel = button('data-graphspotlight-panel')
    const { controller, hover, interaction } = input
    controller.pointerMove(at())
    controller.pointerMove(at(button('data-graphspotlight-card')))
    expect(interaction().hoveredNodeId).toBe('a')
    controller.pointerMove(at(panel))
    expect(interaction().hoveredNodeId).toBeNull()
    expect(hover.mock.calls.at(-1)).toEqual([null])
    // A list inside the panel can show its own item.
    controller.pointerMove(at())
    input.set({ ...interaction(), hoveredNodeId: 'b' })
    controller.pointerMove(at(panel))
    expect(interaction().hoveredNodeId).toBe('b')
    controller.dispose()
  })
})
