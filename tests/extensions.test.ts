import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  installGraphExtension,
  type GraphExtensionContext,
  type GraphExtensionHandle
} from '@graphspotlight/engine'

describe('scoped engine extensions', () => {
  it('owns reverse-order cleanup and a fresh signal across enabled periods', () => {
    const engine = createGraphEngine()
    const calls: string[] = []
    const signals: AbortSignal[] = []
    const handle = installGraphExtension(
      engine,
      {
        id: 'counter',
        category: 'plugin',
        activate(context) {
          calls.push('activate')
          signals.push(context.signal)
          context.onCleanup(() => calls.push('first'))
          context.onCleanup(() => calls.push('second'))
          return () => calls.push('returned')
        },
        dispose() {
          calls.push('dispose')
        }
      },
      { enabled: false }
    )
    expect(handle.enabled).toBe(false)
    handle.enable()
    handle.enable()
    handle.disable()
    handle.disable()
    expect(calls).toEqual(['activate', 'returned', 'second', 'first'])
    expect(signals[0].aborted).toBe(true)
    handle.enable()
    expect(signals[1]).not.toBe(signals[0])
    expect(signals[1].aborted).toBe(false)
    engine.destroy()
    expect(handle.disposed).toBe(true)
    expect(handle.enabled).toBe(false)
    expect(signals[1].aborted).toBe(true)
    expect(calls.slice(-4)).toEqual(['returned', 'second', 'first', 'dispose'])
    handle.dispose()
    handle.disable()
    expect(calls.filter((call) => call === 'dispose')).toHaveLength(1)
    expect(() => handle.enable()).toThrow('disposed')
  })

  it('removes real subscriptions and timers on disable and engine destruction', () => {
    vi.useFakeTimers()
    try {
      const engine = createGraphEngine()
      const observed = vi.fn()
      const tick = vi.fn()
      const handle = installGraphExtension(engine, {
        id: 'resources',
        category: 'behavior',
        activate(context) {
          context.onCleanup(engine.on('graph:changed', observed))
          const timer = setInterval(tick, 10)
          context.onCleanup(() => clearInterval(timer))
        }
      })
      engine.store.addNode({ id: 'a' })
      vi.advanceTimersByTime(20)
      expect(observed).toHaveBeenCalledTimes(1)
      expect(tick).toHaveBeenCalledTimes(2)
      handle.disable()
      engine.store.addNode({ id: 'b' })
      vi.advanceTimersByTime(20)
      expect(observed).toHaveBeenCalledTimes(1)
      expect(tick).toHaveBeenCalledTimes(2)
      handle.enable()
      engine.destroy()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rolls back failed activation and releases duplicate identities', () => {
    const engine = createGraphEngine()
    const other = createGraphEngine()
    const cleanup = vi.fn()
    const dispose = vi.fn()
    const failing = {
      id: 'x',
      category: 'plugin' as const,
      activate(context: GraphExtensionContext) {
        context.onCleanup(cleanup)
        throw new Error('activation failed')
      },
      dispose
    }
    expect(() => installGraphExtension(engine, failing)).toThrow(
      'activation failed'
    )
    expect(cleanup).toHaveBeenCalledOnce()
    expect(dispose).toHaveBeenCalledOnce()
    const extension = { id: 'x', category: 'plugin' as const, activate() {} }
    const handle = installGraphExtension(engine, extension)
    expect(() => installGraphExtension(other, extension)).toThrow(
      'already installed'
    )
    expect(() => installGraphExtension(engine, { ...extension })).toThrow(
      'already installed'
    )
    handle.dispose()
    installGraphExtension(engine, { ...extension }, { enabled: false })
    engine.destroy()
    other.destroy()
    expect(() => installGraphExtension(engine, { ...extension })).toThrow()
  })

  it('drains remaining cleanups after errors and disposes disabled instances', () => {
    const engine = createGraphEngine()
    const cleanup = vi.fn()
    const dispose = vi.fn()
    const handle = installGraphExtension(engine, {
      id: 'errors',
      category: 'plugin',
      activate(context) {
        context.onCleanup(cleanup)
        context.onCleanup(() => {
          throw new Error('cleanup failed')
        })
      },
      dispose
    })
    expect(() => handle.dispose()).toThrow('cleanup failed')
    expect(cleanup).toHaveBeenCalledOnce()
    expect(dispose).toHaveBeenCalledOnce()
    expect(handle.disposed).toBe(true)
    const disabled = installGraphExtension(
      engine,
      { id: 'disabled', category: 'plugin', activate: vi.fn(), dispose },
      { enabled: false }
    )
    engine.destroy()
    expect(disabled.disposed).toBe(true)
    expect(dispose).toHaveBeenCalledTimes(2)
  })

  it('closes the old scope during reentrant activation without stealing new resources', () => {
    const engine = createGraphEngine()
    const cleanups: number[] = []
    let generation = 0
    const handle: GraphExtensionHandle = installGraphExtension(
      engine,
      {
        id: 'reentrant',
        category: 'plugin',
        activate(context) {
          const current = ++generation
          context.onCleanup(() => cleanups.push(current))
          if (current === 1) {
            handle.disable()
            handle.enable()
          }
          return () => cleanups.push(current * 10)
        }
      },
      { enabled: false }
    )
    handle.enable()
    expect(cleanups).toEqual([1, 10])
    expect(handle.enabled).toBe(true)
    handle.dispose()
    expect(cleanups).toEqual([1, 10, 20, 2])
    engine.destroy()
  })

  it('cleans returned resources when activation destroys the engine', () => {
    const engine = createGraphEngine()
    const cleanup = vi.fn()
    const dispose = vi.fn()
    const handle = installGraphExtension(engine, {
      id: 'terminal',
      category: 'plugin',
      activate(context) {
        context.engine.destroy()
        context.onCleanup(cleanup)
        return cleanup
      },
      dispose
    })
    expect(handle.disposed).toBe(true)
    expect(cleanup).toHaveBeenCalledTimes(2)
    expect(dispose).toHaveBeenCalledOnce()
  })
})

it('holds installation ownership until all terminal callbacks finish, even after errors', () => {
  const engine = createGraphEngine()
  const extension = {
    id: 'held',
    category: 'plugin' as const,
    activate() {},
    dispose() {
      expect(() => installGraphExtension(engine, extension)).toThrow(
        'already installed'
      )
      throw new Error('terminal failure')
    }
  }
  const handle = installGraphExtension(engine, extension)
  expect(() => handle.dispose()).toThrow('terminal failure')
  const replacement = installGraphExtension(engine, {
    ...extension,
    dispose: undefined
  })
  expect(replacement.enabled).toBe(true)
  engine.destroy()
})

it('cannot reactivate a disabled extension from an earlier destroy observer', () => {
  const engine = createGraphEngine()
  const activate = vi.fn()
  let activationError: unknown
  engine.onLifecycle('engine:destroyed', () => {
    try {
      handle.enable()
    } catch (error) {
      activationError = error
    }
  })
  const handle = installGraphExtension(
    engine,
    { id: 'disabled-during-destroy', category: 'plugin', activate },
    { enabled: false }
  )

  engine.destroy()

  expect(activationError).toMatchObject({
    message: expect.stringContaining('destroyed')
  })
  expect(activate).not.toHaveBeenCalled()
  expect(handle.disposed).toBe(true)
})
