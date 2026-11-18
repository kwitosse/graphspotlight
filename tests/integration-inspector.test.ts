import { describe, expect, it, vi } from 'vitest'
import { createInspectorFixture } from '../examples/vanilla/integration-inspector/src/fixture.js'
import { createReproductionGate } from '../examples/vanilla/integration-inspector/src/reproduction.js'
import { exportInspector } from '../examples/vanilla/integration-inspector/src/inspector.js'

describe('application-owned integration inspector', () => {
  it('creates a real stale view even before the first filter action', () => {
    const f = createInspectorFixture()
    try {
      f.staleView()
      expect(f.engine.getViewState().status).toBe('stale')
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
  it('records real filter decisions and ordered fill contributions without evaluating on read/export', () => {
    const f = createInspectorFixture()
    try {
      f.filter()
      f.fill()
      expect(f.inspector.read().filter.validity).toBe('unavailable')
      f.inspector.enable()
      expect(f.inspector.read().fill.validity).toBe('unavailable')
      expect(f.filter()).toBe(true)
      expect(f.fill()).toBe(true)
      expect(f.engine.snapshot().nodes).toHaveLength(3)
      expect(f.engine.viewSnapshot().nodes.map((n) => n.id)).toEqual([
        'visible',
        'plain'
      ])
      expect(f.engine.viewSnapshot().edges).toHaveLength(1)
      expect(f.inspector.read().filter).toMatchObject({
        validity: 'current',
        evidence: { decision: false }
      })
      expect(f.inspector.read().fill).toMatchObject({
        validity: 'current',
        evidence: { contributions: ['blue', 'amber'] }
      })
      const calls = { ...f.calls },
        version = f.engine.snapshot().version
      f.inspector.read()
      exportInspector(f.inspector)
      exportInspector(f.inspector)
      expect(f.calls).toEqual(calls)
      expect(f.engine.snapshot().version).toBe(version)
      expect(f.filter(true)).toBe(false)
      expect(f.engine.getViewState().status).toBe('current')
      expect(f.inspector.read().filter).toMatchObject({
        validity: 'current',
        attempt: 'failed'
      })
      expect(f.fill(true)).toBe(false)
      expect(f.inspector.read().fill).toMatchObject({
        validity: 'historical',
        attempt: 'failed',
        evidence: { contributions: ['blue', 'amber'] }
      })
      f.staleView()
      expect(f.engine.getViewState().status).toBe('stale')
      expect(exportInspector(f.inspector).view?.status).toBe('stale')
      expect(f.inspector.read().filter.validity).toBe('historical')
      f.recover()
      f.fill()
      expect(f.inspector.read().fill.validity).toBe('current')
      f.engine.setStyleRules({})
      expect(f.inspector.read().fill.validity).toBe('historical')
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
  it('correlates actual terminals, true reasons, rejections and bounds the history', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    try {
      const expected = {
        completed: ['completed', 'unavailable'],
        stale: ['stale', 'graph-changed'],
        superseded: ['cancelled', 'superseded'],
        cancelled: ['cancelled', 'cancelled'],
        failed: ['failed', 'unavailable']
      } as const
      for (const scenario of Object.keys(
        expected
      ) as (keyof typeof expected)[]) {
        const run = await f.layout(scenario)
        expect(
          f.inspector.read().terminals.find((row) => row.run === run)
        ).toMatchObject({
          correlated: true,
          status: expected[scenario][0],
          reason: expected[scenario][1]
        })
      }
      for (let n = 0; n < 20; n++) await f.layout('completed')
      expect(f.inspector.read().terminals).toHaveLength(16)
      expect(f.inspector.read().evicted).toBeGreaterThan(0)
      expect(f.inspector.read().diagnostics.entries.length).toBeLessThanOrEqual(
        16
      )
      const job = f.pending()
      job.reject()
      expect(await job.settled).toBe('rejected')
      expect(
        f.inspector.read().terminals.find((row) => row.run === job.handle.runId)
          ?.status
      ).toBe('failed')
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
  it('disable and dispose release listeners without cancelling jobs; reset begins fresh evidence', async () => {
    const f = createInspectorFixture()
    const originalSubscribe = f.engine.onAnyLifecycle.bind(f.engine)
    const removers: ReturnType<typeof vi.fn>[] = []
    const subscribe = vi
      .spyOn(f.engine, 'onAnyLifecycle')
      .mockImplementation((listener) => {
        const remove = vi.fn(originalSubscribe(listener))
        removers.push(remove)
        return remove
      })
    f.filter()
    f.inspector.read()
    expect(subscribe).not.toHaveBeenCalled()
    f.inspector.enable()
    f.filter()
    f.fill()
    const job = f.pending()
    f.inspector.disable()
    expect(removers).toHaveLength(2)
    expect(removers.every((remove) => remove.mock.calls.length === 1)).toBe(
      true
    )
    const historical = f.inspector.read()
    expect(historical.filter.validity).toBe('historical')
    f.fill()
    expect(f.inspector.read().fill.evidence).toEqual(historical.fill.evidence)
    f.inspector.enable()
    expect(f.inspector.read().filter.validity).toBe('historical')
    f.inspector.reset()
    expect(f.inspector.read().filter.evidence).toBeNull()
    f.inspector.dispose()
    f.inspector.dispose()
    expect(removers.every((remove) => remove.mock.calls.length === 1)).toBe(
      true
    )
    expect(f.engine.getDiagnostics().runtime.activeLayouts).toBe(1)
    job.resolve()
    expect(await job.settled).toBe('resolved')
    expect(f.inspector.read().disposed).toBe(true)
    expect(exportInspector(f.inspector).scalarFreshness).toBe('historical')
    f.inspector.enable()
    expect(f.inspector.read().enabled).toBe(false)
    f.engine.destroy()
  })
  it('destroy preserves its own cancellation reason and reads only safe diagnostics', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    f.filter()
    f.fill()
    const run = await f.layout('destroyed')
    for (const method of [
      'snapshot',
      'getViewState',
      'getStyleRules',
      'getViewConfiguration',
      'getViewport',
      'viewSnapshot'
    ] as const)
      vi.spyOn(f.engine, method).mockImplementation(() => {
        throw new Error('unsafe destroyed getter')
      })
    expect(
      f.inspector.read().terminals.find((row) => row.run === run)
    ).toMatchObject({ reason: 'destroyed', status: 'cancelled' })
    expect(exportInspector(f.inspector).runtime?.destroyed).toBe(true)
    expect(exportInspector(f.inspector).source).toBeNull()
    f.inspector.dispose()
  })
  it('returns isolated proof/history/export copies and invalidates refreshed callbacks without version changes', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    try {
      f.filter()
      f.fill()
      await f.layout('completed')
      const before = f.inspector.read()
      const exportedBefore = exportInspector(f.inspector)
      const copy = f.inspector.read()
      copy.fill.evidence!.contributions.push('blue')
      copy.filter.evidence!.decision = true
      copy.terminals[0]!.reason = 'cancelled'
      copy.terminals.length = 0
      Reflect.set(copy.diagnostics.state!.runtime, 'destroyed', true)
      const exported = exportInspector(f.inspector)
      exported.fill.evidence!.contributions.length = 0
      exported.filter.evidence!.decision = true
      exported.source!.nodes = 900
      exported.layouts[0]!.reason = 'cancelled'
      exported.layouts.length = 0
      expect(f.inspector.read()).toEqual(before)
      expect(exportInspector(f.inspector)).toEqual(exportedBefore)
      const source = f.engine.snapshot().version
      const view = f.engine.viewSnapshot()
      const rules = f.engine.getStyleRules()
      const calls = f.calls.fill
      f.engine.refreshStyles()
      expect(f.calls.fill).toBeGreaterThan(calls)
      expect(f.engine.snapshot().version).toBe(source)
      expect(f.engine.viewSnapshot()).toBe(view)
      expect(f.engine.getStyleRules().nodes.map((rule) => rule.id)).toEqual(
        rules.nodes.map((rule) => rule.id)
      )
      expect(f.inspector.read().fill).toMatchObject({
        validity: 'historical',
        callbacksSinceCommit: 2,
        evidence: before.fill.evidence
      })
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
  it('observes real view and geometry stale terminals without inventing missed handle correlation', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    try {
      const viewJob = f.pending()
      f.filter()
      expect(await viewJob.settled).toBe('rejected')
      expect(
        f.inspector
          .read()
          .terminals.find((row) => row.run === viewJob.handle.runId)
      ).toMatchObject({
        status: 'stale',
        reason: 'view-changed',
        correlated: true
      })
      viewJob.resolve()
      f.engine.setLayoutGeometry(f.engine.createLayoutGeometry())
      const geometryJob = f.pending()
      f.engine.setLayoutGeometry(
        f.engine.createLayoutGeometry({ metricsRevision: 'fixture-remeasured' })
      )
      expect(await geometryJob.settled).toBe('rejected')
      expect(
        f.inspector
          .read()
          .terminals.find((row) => row.run === geometryJob.handle.runId)
      ).toMatchObject({
        status: 'stale',
        reason: 'geometry-changed',
        correlated: true
      })
      geometryJob.resolve()
      const resetJob = f.pending()
      f.inspector.reset()
      resetJob.resolve()
      expect(await resetJob.settled).toBe('resolved')
      expect(
        f.inspector
          .read()
          .terminals.find((row) => row.run === resetJob.handle.runId)
      ).toMatchObject({ status: 'completed', correlated: false })
      f.inspector.disable()
      const missedJob = f.pending()
      f.inspector.enable()
      missedJob.resolve()
      expect(await missedJob.settled).toBe('resolved')
      f.inspector.correlate(missedJob.handle.runId)
      expect(
        f.inspector
          .read()
          .terminals.find((row) => row.run === missedJob.handle.runId)
      ).toMatchObject({ status: 'completed', correlated: false })
      const disabledJob = f.pending()
      f.inspector.disable()
      f.inspector.enable()
      disabledJob.resolve()
      expect(await disabledJob.settled).toBe('resolved')
      // The start was seen in an older generation. It cannot validate the new observation.
      expect(
        f.inspector
          .read()
          .terminals.find((row) => row.run === disabledJob.handle.runId)
      ).toMatchObject({ status: 'completed', correlated: false })
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
  it('disposes with history and keeps only historical copies without host reads', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    f.filter()
    f.fill()
    await f.layout('completed')
    f.inspector.dispose()
    const original = exportInspector(f.inspector)
    expect(original.layouts).toHaveLength(1)
    expect(original.fill.evidence?.contributions).toEqual(['blue', 'amber'])
    expect(original.scalarFreshness).toBe('historical')
    expect(original.fill.validity).toBe('historical')
    const getters = [
      'getDiagnostics',
      'snapshot',
      'getViewState',
      'getStyleRules',
      'getViewConfiguration',
      'getViewport',
      'viewSnapshot'
    ] as const
    const spies = getters.map((method) =>
      vi.spyOn(f.engine, method).mockImplementation(() => {
        throw new Error('disposed host read')
      })
    )
    const copy = exportInspector(f.inspector)
    copy.fill.evidence!.contributions.length = 0
    copy.layouts.length = 0
    expect(exportInspector(f.inspector)).toEqual(original)
    expect(f.inspector.read().terminals).toHaveLength(1)
    expect(spies.every((spy) => spy.mock.calls.length === 0)).toBe(true)
    spies.forEach((spy) => spy.mockRestore())
    f.engine.destroy()
  })
  it('reports a rejected reproduction as failed and ignores late completion after teardown', async () => {
    const secret = 'PRIVATE-SENTINEL-reproduction-error'
    const states: unknown[] = []
    const failed = createReproductionGate(
      async () => {
        throw new Error(secret)
      },
      (state) => states.push(state)
    )
    await failed.run()
    expect(states).toEqual([{ status: 'pending' }, { status: 'failed' }])
    expect(JSON.stringify(states)).not.toContain(secret)
    failed.dispose()
    let complete!: (value: string) => void
    const runner = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          complete = resolve
        })
    )
    const publish = vi.fn()
    const late = createReproductionGate(runner, publish)
    const pending = late.run()
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledWith({ status: 'pending' })
    late.dispose()
    late.dispose()
    complete(secret)
    await pending
    await late.run()
    expect(publish).toHaveBeenCalledTimes(1)
    expect(runner).toHaveBeenCalledTimes(1)
  })
  it('exports explicit scalars without sentinel labels, item/rule/job IDs, URLs or errors', async () => {
    const f = createInspectorFixture()
    f.inspector.enable()
    const secret = 'PRIVATE-SENTINEL-user:password@invalid'
    try {
      f.engine.store.addNode({
        id: secret,
        label: secret,
        data: { credential: secret },
        attributes: { image: `https://${secret}` }
      })
      f.filter()
      f.fill()
      await f.layout('failed')
      const failed = f.engine.startLayout({
        name: secret,
        run: () => {
          throw new Error(secret)
        }
      })
      await expect(failed.finished).rejects.toBeDefined()
      const exported = exportInspector(f.inspector),
        json = JSON.stringify(exported)
      expect(json).not.toContain(secret)
      expect(json).not.toContain('fixture-blue')
      expect(json).not.toContain('visible-edge')
      expect(json).not.toContain('Synthetic layout failure')
      expect(json).not.toContain('runId')
      expect(
        exported.layouts.every(
          (row) =>
            Object.keys(row).sort().join() ===
            'correlated,generation,reason,sourceVersion,status'
        )
      ).toBe(true)
      expect(exported.genericStyleProvenance).toBe('unavailable')
    } finally {
      f.inspector.dispose()
      f.engine.destroy()
    }
  })
})
