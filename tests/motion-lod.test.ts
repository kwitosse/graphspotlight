import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphInputController } from '@graphspotlight/interactions'
import { createViewport, type RenderSnapshot } from '@graphspotlight/renderer'

function fixture(schedule: () => unknown = () => 1) {
  let frame!: RenderSnapshot
  let fail = false
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }] },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(snapshot) {
        if (fail) throw new Error('draw failed')
        frame = snapshot
      }
    },
    displayDetail: { mode: 'auto' },
    viewport: createViewport({ width: 400, height: 300 }),
    resizeObserverFactory: null,
    renderScheduler: { schedule, cancel() {} }
  })
  engine.mount({ clientWidth: 400, clientHeight: 300 } as HTMLElement)
  const detail = () => {
    engine.render()
    return frame.displayDetail!
  }
  return {
    engine,
    detail,
    painted: () => frame,
    fail: (value: boolean) => {
      fail = value
    }
  }
}
const pointer = (x: number, id = 1, type = 'mouse') => ({
  pointerId: id,
  pointerType: type,
  point: { x, y: 100 },
  isPrimary: id === 1
})
describe('owner-scoped display motion', () => {
  it('rolls back a failed acquisition without erasing a reentrant scheduler owner', () => {
    let onSchedule: () => unknown = () => 1
    const { engine, detail } = fixture(() => onSchedule())
    detail()
    const failure = new Error('scheduler failed')
    let releaseNested = () => {}
    onSchedule = () => {
      releaseNested = engine.acquireMotion('reentrant-owner')
      throw failure
    }
    expect(() => engine.acquireMotion('failed-owner')).toThrow(failure)
    onSchedule = () => 1
    expect(detail().moving).toBe(true)
    releaseNested()
    expect(detail().moving).toBe(false)
    onSchedule = () => {
      throw failure
    }
    expect(() => engine.acquireMotion('failed-only-owner')).toThrow(failure)
    onSchedule = () => 1
    expect(detail().moving).toBe(false)
    engine.destroy()
  })
  it('starts a node drag handle on position movement and releases it on pointerup', () => {
    const { engine, detail, painted } = fixture()
    detail()
    const controller = createGraphInputController(
      {
        getViewport: () => engine.getViewport(),
        setViewport: (next) => engine.setViewport(next),
        getInteractionState: () => engine.getInteractionState(),
        setInteractionState: (next) => engine.setInteractionState(next),
        acquireMotion: (reason) => engine.acquireMotion(reason),
        store: engine.store
      },
      {
        pick: (point) => ({
          type: 'node',
          nodeId: 'a',
          node: painted().nodes[0],
          screenPoint: point,
          worldPoint: { x: 0, y: 0 }
        })
      }
    )
    controller.pointerDown(pointer(200))
    expect(detail().moving).toBe(false)
    controller.pointerMove(pointer(210))
    expect(detail().moving).toBe(true)
    expect(engine.store.getNode('a')!.position).toEqual({ x: 10, y: 0 })
    controller.pointerUp(pointer(210))
    expect(detail().moving).toBe(false)
    controller.dispose()
    engine.destroy()
  })
  it('retains independent owners, validates before acquisition, and never mutates source records', () => {
    const { engine, detail, fail } = fixture()
    const source = engine.snapshot()
    expect(() => engine.acquireMotion(' ')).toThrow()
    expect(detail().moving).toBe(false)
    const releaseA = engine.acquireMotion('external-pan')
    const releaseB = engine.acquireMotion('external-animation')
    expect(detail().moving).toBe(true)
    fail(true)
    expect(() => engine.render()).toThrow('draw failed')
    fail(false)
    expect(detail().moving).toBe(true)
    releaseA()
    releaseA()
    expect(detail().moving).toBe(true)
    releaseB()
    expect(detail().nodeLabels).toBe('all')
    expect(engine.snapshot()).toEqual(source)
    const afterDestroy = engine.acquireMotion('cleanup')
    engine.destroy()
    expect(() => {
      afterDestroy()
      afterDestroy()
    }).not.toThrow()
  })
  it('starts input motion only on actual changes, independently expires wheel ownership and cleans failures', () => {
    vi.useFakeTimers()
    try {
      const { engine, detail } = fixture()
      const controller = createGraphInputController(engine, {
        pick: () => null
      })
      controller.pointerDown(pointer(20))
      controller.pointerMove(pointer(20))
      expect(detail().moving).toBe(false)
      controller.pointerUp(pointer(20))
      controller.wheel({ x: 200, y: 150 }, 0)
      expect(detail().moving).toBe(false)
      controller.wheel({ x: 200, y: 150 }, -10)
      const release = engine.acquireMotion('external')
      controller.pointerDown(pointer(20))
      controller.pointerMove(pointer(40))
      vi.advanceTimersByTime(120)
      expect(detail().moving).toBe(true)
      release()
      expect(detail().moving).toBe(true)
      controller.pointerCancel()
      expect(detail().moving).toBe(false)
      const throwing = createGraphInputController(
        engine,
        { pick: () => null },
        {
          onViewportChange() {
            throw new Error('callback')
          }
        }
      )
      expect(() => throwing.wheel({ x: 200, y: 150 }, 10)).toThrow('callback')
      expect(detail().moving).toBe(false)
      throwing.dispose()
      controller.dispose()
      engine.destroy()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
  it('owns pinch only after movement, and disposal releases pending wheel timers', () => {
    vi.useFakeTimers()
    try {
      const { engine, detail } = fixture()
      const controller = createGraphInputController(engine, {
        pick: () => null
      })
      controller.pointerDown(pointer(100, 1, 'touch'))
      controller.pointerDown(pointer(200, 2, 'touch'))
      expect(detail().moving).toBe(false)
      controller.pointerMove(pointer(250, 2, 'touch'))
      expect(detail().moving).toBe(true)
      controller.pointerUp(pointer(250, 2, 'touch'))
      expect(detail().moving).toBe(false)
      controller.pointerCancel()
      controller.wheel({ x: 100, y: 100 }, -20)
      expect(detail().moving).toBe(true)
      controller.dispose()
      expect(detail().moving).toBe(false)
      expect(vi.getTimerCount()).toBe(0)
      engine.destroy()
    } finally {
      vi.useRealTimers()
    }
  })
  it.each(['complete', 'cancel', 'failure', 'destroy'] as const)(
    'releases animated movement on %s without releasing another owner',
    async (terminal) => {
      const { engine, detail, fail } = fixture()
      const release = engine.acquireMotion('external')
      let callback: ((time: number) => void) | undefined
      const animation = engine.animateViewport(
        { center: { x: 100, y: 0 } },
        {
          durationMs: 100,
          reducedMotion: false,
          easing: 'linear',
          scheduler: {
            now: () => 0,
            requestFrame(fn) {
              callback = fn
              return 1
            },
            cancelFrame() {
              callback = undefined
            }
          }
        }
      )
      callback!(50)
      release()
      expect(detail().moving).toBe(true)
      if (terminal === 'complete') callback!(100)
      if (terminal === 'cancel') animation.cancel()
      if (terminal === 'failure') {
        fail(true)
        callback!(75)
        fail(false)
      }
      if (terminal === 'destroy') engine.destroy()
      if (terminal === 'failure')
        await expect(animation.finished).rejects.toThrow('draw failed')
      else await animation.finished
      if (terminal !== 'destroy') {
        expect(detail().moving).toBe(false)
        engine.destroy()
      }
    }
  )
  it('never reduces a stationary or reduced-motion animation', async () => {
    const { engine, detail } = fixture()
    await engine.animateViewport(
      { center: { x: 10, y: 0 } },
      { reducedMotion: true }
    ).finished
    expect(detail().moving).toBe(false)
    engine.setViewport(engine.getViewport())
    expect(detail().moving).toBe(false)
    engine.destroy()
  })
})
