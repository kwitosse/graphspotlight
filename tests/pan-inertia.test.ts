import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphInputPolicy
} from '@graphspotlight/interactions'
import { createViewport, CanvasGraphRenderer } from '@graphspotlight/renderer'

let time = 0
let frames = new Map<number, (time: number) => void>()
beforeEach(() => {
  time = 1000
  frames = new Map()
  let next = 0
  vi.stubGlobal('performance', { now: () => time })
  vi.stubGlobal('requestAnimationFrame', (run: (time: number) => void) => {
    frames.set(++next, run)
    return next
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
})
afterEach(() => vi.unstubAllGlobals())

const tick = (ms: number) => {
  for (let passed = 0; passed < ms; passed += 16) {
    time += 16
    const due = [...frames.values()]
    frames.clear()
    for (const run of due) run(time)
  }
}

function setup(policy: GraphInputPolicy = { panInertia: true }) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport({ width: 400, height: 300 })
  })
  engine.loadGraph({
    nodes: [{ id: 'a', position: { x: 0, y: 0 } }],
    edges: []
  })
  const onViewportChange = vi.fn()
  const input = createGraphInputController(engine, renderer, {
    policy,
    onViewportChange
  })
  const at = (x: number, y = 20, pointerId = 1, pointerType = 'mouse') => ({
    pointerId,
    pointerType,
    isPrimary: pointerId === 1,
    point: { x, y }
  })
  /** Moves by 16 px per frame, which is 1,000 px per second. */
  const swipe = (type = 'mouse') => {
    input.pointerDown(at(20, 20, 1, type))
    for (let step = 1; step <= 8; step++) {
      time += 16
      input.pointerMove(at(20 + step * 16, 20, 1, type))
    }
  }
  const x = () => engine.getViewport().center.x
  return { engine, input, at, swipe, x, onViewportChange }
}

it.each(['mouse', 'touch', 'pen'])(
  'glides on with %s, slows down and stops',
  async (type) => {
    const { input, at, swipe, x, onViewportChange } = setup()
    swipe(type)
    input.pointerUp(at(148, 20, 1, type))
    const released = x()
    onViewportChange.mockClear()
    tick(32)
    const early = released - x()
    // It starts with the speed of the hand: 1,000 px per second.
    expect(early).toBeGreaterThan(20)
    expect(early).toBeLessThanOrEqual(32)
    tick(1000)
    // 1,000 px/s, slowed by 2,500 px/s², covers 200 px.
    expect(released - x()).toBeCloseTo(200)
    await Promise.resolve()
    expect(onViewportChange).toHaveBeenCalledOnce()
    const end = x()
    tick(500)
    expect(x()).toBe(end)
  }
)

it('stays put without the option, after a pause and for less motion', () => {
  for (const [policy, pause, reduced] of [
    [{}, 0, false],
    [{ panInertia: undefined }, 0, false],
    [{ panInertia: true }, 200, false],
    [{ panInertia: true }, 0, true]
  ] as const) {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    const { input, at, swipe, x } = setup(policy)
    swipe()
    time += pause
    input.pointerUp(at(148))
    const released = x()
    tick(500)
    expect(x()).toBe(released)
  }
})

it('stops at the next press, which selects nothing', () => {
  const { engine, input, at, swipe, x } = setup()
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['a']
  })
  swipe()
  input.pointerUp(at(148))
  tick(48)
  input.pointerDown(at(30))
  const held = x()
  tick(500)
  input.pointerUp(at(30))
  expect(x()).toBe(held)
  expect(engine.getInteractionState().selectedNodeIds).toEqual(['a'])
  // The one after it is an ordinary click again.
  input.pointerDown(at(30))
  input.pointerUp(at(30))
  expect(engine.getInteractionState().selectedNodeIds).toEqual([])
})

it('gives way to every other camera change and to a pinch', () => {
  const { engine, input, at, swipe, x } = setup()
  swipe()
  input.pointerUp(at(148))
  tick(48)
  engine.setViewport({ center: { x: 500, y: 0 } })
  tick(500)
  expect(x()).toBe(500)

  swipe('touch')
  input.pointerDown(at(300, 200, 2, 'touch'))
  time += 16
  input.pointerMove(at(320, 200, 2, 'touch'))
  input.pointerUp(at(320, 200, 2, 'touch'))
  input.pointerUp(at(148, 20, 1, 'touch'))
  const released = x()
  tick(500)
  expect(x()).toBe(released)
})

it('ends with the graph', () => {
  const { engine, input, at, swipe } = setup()
  swipe()
  input.pointerUp(at(148))
  input.dispose({ hostDestroyed: true })
  engine.destroy()
  expect(() => tick(500)).not.toThrow()
})
