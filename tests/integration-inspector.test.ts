import { describe, expect, it, vi } from 'vitest'
import { createInspectorFixture } from '../examples/vanilla/integration-inspector/src/fixture.js'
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
