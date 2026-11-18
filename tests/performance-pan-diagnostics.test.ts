import { afterEach, expect, it, vi } from 'vitest'
import type { GraphEngine } from '@graphora/engine'
import { PanRenderDiagnostics } from '../examples/performance/medium-graph/src/pan-diagnostics'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('observes one existing render without adding frames or replacing its boundary', async () => {
  let time = 0
  vi.spyOn(performance, 'now').mockImplementation(() => time)
  let nextHandle = 0
  const queued = new Map<number, FrameRequestCallback>()
  const requestFrame = vi.fn((callback: FrameRequestCallback) => {
    queued.set(++nextHandle, callback)
    return nextHandle
  })
  vi.stubGlobal('requestAnimationFrame', requestFrame)
  vi.stubGlobal('cancelAnimationFrame', (handle: number) =>
    queued.delete(handle)
  )
  const listeners = new Map<string, () => void>()
  const engine = {
    onLifecycle(type: string, listener: () => void) {
      listeners.set(type, listener)
      return () => listeners.delete(type)
    }
  } as unknown as GraphEngine
  const renderer = {
    beginRenderMeasurement: vi.fn(),
    finishRenderMeasurement: vi.fn(() => 5)
  }
  const diagnostics = new PanRenderDiagnostics()
  const measured = diagnostics.measure(engine, renderer, async () => {
    diagnostics.update(() => {
      diagnostics.scheduler.schedule(() => {
        time = 12
        listeners.get('render:before')!()
        time = 18
        listeners.get('render:after')!()
      })
      time = 2
    })
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    return 20
  })
  // One existing engine RAF and the original boundary's first RAF.
  expect(queued.size).toBe(2)
  time = 10
  const firstFrame = [...queued.values()]
  queued.clear()
  firstFrame.forEach((callback) => callback(10))
  // Only the original boundary's second RAF remains.
  expect(queued.size).toBe(1)
  time = 20
  const secondFrame = [...queued.values()]
  queued.clear()
  secondFrame.forEach((callback) => callback(20))
  await expect(measured).resolves.toBe(20)
  expect(requestFrame).toHaveBeenCalledTimes(3)
  expect(queued.size).toBe(0)
  expect(listeners.size).toBe(0)
  expect(diagnostics.evidence).toEqual({
    viewportUpdateCpuMs: 2,
    preparationCpuMs: 2,
    canvasRenderCpuMs: 5,
    initialFrameWaitMs: 8,
    trailingFrameWaitMs: 2,
    renderCount: 1,
    schedulerCallbackCount: 1
  })
})

it('releases lifecycle observers and measurement on a failed original boundary', async () => {
  const listeners = new Set<() => void>()
  const engine = {
    onLifecycle(_type: string, listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  } as unknown as GraphEngine
  const renderer = {
    beginRenderMeasurement: vi.fn(),
    finishRenderMeasurement: vi.fn(() => 0)
  }
  const diagnostics = new PanRenderDiagnostics()
  const failure = new Error('original workload failed')
  await expect(
    diagnostics.measure(engine, renderer, () => Promise.reject(failure))
  ).rejects.toBe(failure)
  expect(listeners.size).toBe(0)
  expect(renderer.finishRenderMeasurement).toHaveBeenCalledTimes(1)
  expect(diagnostics.evidence).toBeUndefined()
})
