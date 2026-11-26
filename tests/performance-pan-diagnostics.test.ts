import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { GraphEngine } from '@graphora/engine'
import { PanRenderDiagnostics } from '../examples/performance/medium-graph/src/pan-diagnostics'
import { assertComparablePanPair } from '../scripts/performance-pan-profile.mjs'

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

function archivedPanComparison() {
  const [run, ...records] = readFileSync(
    new URL(
      '../docs/evidence/performance-pan-2026-11-18/comparison.jsonl',
      import.meta.url
    ),
    'utf8'
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  return {
    profile: run.environment.fixture,
    samples: records.filter((record) => record.type === 'sample')
  }
}

it('accepts all archived baseline and candidate pan pairs on their recorded profile', () => {
  const { profile, samples } = archivedPanComparison()
  expect(samples).toHaveLength(24)
  for (let index = 0; index < samples.length; index += 2) {
    const [first, second] = samples.slice(index, index + 2)
    expect([first.revision, second.revision].sort()).toEqual([
      'baseline',
      'candidate'
    ])
    expect([first.shape, first.instrumentation, first.pair]).toEqual([
      second.shape,
      second.instrumentation,
      second.pair
    ])
    const [baseline, candidate] =
      first.revision === 'baseline' ? [first, second] : [second, first]
    expect(() =>
      assertComparablePanPair(baseline.evidence, candidate.evidence, profile)
    ).not.toThrow()
  }
})

it('checks actual pan mode and workload while keeping explicitly selected controls valid', () => {
  const { profile, samples } = archivedPanComparison()
  const baseline = samples[0].evidence
  const candidate = samples[1].evidence
  const changed = {
    ...candidate,
    layoutMode: 'main-thread',
    displayDetail: 'auto',
    labeled: true
  }

  expect(() =>
    assertComparablePanPair(
      baseline,
      { ...candidate, displayDetail: 'auto' },
      profile
    )
  ).toThrow('Unexpected candidate display detail')
  expect(() =>
    assertComparablePanPair(
      baseline,
      { ...candidate, layoutMode: 'main-thread' },
      profile
    )
  ).toThrow('Unexpected candidate layout mode')
  expect(() =>
    assertComparablePanPair(baseline, { ...candidate, labeled: true }, profile)
  ).toThrow('Unexpected candidate label mode')
  expect(() =>
    assertComparablePanPair(
      baseline,
      {
        ...candidate,
        workload: {
          ...candidate.workload,
          pickingIterations: candidate.workload.pickingIterations - 1
        }
      },
      profile
    )
  ).toThrow('Different interaction workload')
  expect(() =>
    assertComparablePanPair(
      baseline,
      { ...candidate, workload: undefined },
      profile
    )
  ).toThrow('Missing candidate interaction workload')
  expect(() =>
    assertComparablePanPair(changed, changed, {
      ...profile,
      layout: 'main',
      detail: 'auto',
      labels: 'all'
    })
  ).not.toThrow()
})
