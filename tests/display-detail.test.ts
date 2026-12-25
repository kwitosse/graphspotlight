import { describe, expect, it } from 'vitest'
import { normalizeDisplayDetailOptions } from '@graphspotlight/renderer/internal'
import { resolveDisplayDetail } from '@graphspotlight/renderer'

const context = { zoom: 1, visibleNodeCount: 100, visibleEdgeCount: 100 }
describe('display detail policy', () => {
  it('has compatible defaults and explicit modes with opt-in arrow suppression', () => {
    expect(resolveDisplayDetail({}, context)).toEqual({
      mode: 'off',
      nodeLabels: 'all',
      edgeLabels: 'all',
      nodeVisuals: 'all',
      edgeVisuals: 'all',
      moving: false,
      arrows: true
    })
    expect(resolveDisplayDetail({ mode: 'minimal' }, context).nodeLabels).toBe(
      'important'
    )
    expect(
      resolveDisplayDetail({ mode: 'structure-only' }, context).arrows
    ).toBe(true)
    expect(
      resolveDisplayDetail(
        { mode: 'structure-only', hideArrows: true },
        context
      )
    ).toEqual({
      mode: 'structure-only',
      nodeLabels: 'none',
      edgeLabels: 'none',
      nodeVisuals: 'none',
      edgeVisuals: 'none',
      moving: false,
      arrows: false
    })
    expect(Object.isFrozen(normalizeDisplayDetailOptions({}))).toBe(true)
  })
  it('uses exact zoom/count boundaries and independent hysteresis for each label kind', () => {
    const options = { mode: 'auto' as const }
    const resolve = (
      zoom: number,
      nodes = 100,
      previous?: ReturnType<typeof resolveDisplayDetail>
    ) =>
      resolveDisplayDetail(
        options,
        { ...context, zoom, visibleNodeCount: nodes },
        previous
      )
    expect(resolve(0.5).nodeLabels).toBe('all')
    const low = resolve(0.49)
    expect(low.nodeLabels).toBe('important')
    expect(resolve(0.59, 100, low).nodeLabels).toBe('important')
    expect(resolve(0.6, 100, low).nodeLabels).toBe('all')
    expect(resolve(0.6, 100, low).edgeLabels).toBe('important')
    const dense = resolve(1, 1000)
    expect(dense.nodeLabels).toBe('important')
    expect(dense.edgeLabels).toBe('all')
    expect(resolve(1, 900, dense).nodeLabels).toBe('important')
    expect(resolve(1, 899, dense).nodeLabels).toBe('all')
    expect(
      resolve(0.5, 100, resolveDisplayDetail({ mode: 'minimal' }, context))
        .nodeLabels
    ).toBe('all')
  })
  it('rejects invalid public configuration and contexts', () => {
    for (const options of [
      { nodeMinZoom: NaN },
      { edgeMinZoom: -1 },
      { nodeCountThreshold: 0 },
      { edgeCountThreshold: 1.5 },
      { zoomHysteresis: Infinity },
      { countHysteresis: 1 },
      { countHysteresis: -0.1 },
      { mode: 'bad' },
      { reduceDuringMotion: 'yes' }
    ])
      expect(() => normalizeDisplayDetailOptions(options as never)).toThrow()
    for (const patch of [
      { zoom: 0 },
      { zoom: Infinity },
      { visibleNodeCount: -1 },
      { visibleEdgeCount: 0.5 },
      { moving: 1 }
    ]) {
      const invalidContext = { ...context, ...patch }
      // @ts-expect-error Verify invalid moving values supplied by JavaScript callers.
      expect(() => resolveDisplayDetail({}, invalidContext)).toThrow()
    }
  })
  it('restores independent steady hysteresis after motion and respects explicit modes', () => {
    const options = { mode: 'auto' as const }
    const moving = resolveDisplayDetail(options, {
      ...context,
      zoom: 0.55,
      moving: true
    })
    expect(moving.nodeLabels).toBe('important')
    expect(moving.nodeVisuals).toBe('important')
    const resting = resolveDisplayDetail(
      options,
      { ...context, zoom: 0.55 },
      moving
    )
    expect(resting.nodeLabels).toBe('all')
    // Actual zoom reduction during motion still retains its own hysteresis.
    const low = resolveDisplayDetail(options, {
      ...context,
      zoom: 0.49,
      moving: true
    })
    expect(
      resolveDisplayDetail(options, { ...context, zoom: 0.55 }, low).nodeLabels
    ).toBe('important')
    expect(
      resolveDisplayDetail(options, { ...context, zoom: 0.6 }, low).nodeLabels
    ).toBe('all')
    expect(
      resolveDisplayDetail(
        { mode: 'auto', reduceDuringMotion: false },
        { ...context, moving: true }
      ).nodeLabels
    ).toBe('all')
    expect(
      resolveDisplayDetail({ mode: 'off' }, { ...context, moving: true })
        .nodeVisuals
    ).toBe('all')
    expect(
      resolveDisplayDetail(
        { mode: 'structure-only' },
        { ...context, moving: true }
      ).nodeVisuals
    ).toBe('none')
  })
})
