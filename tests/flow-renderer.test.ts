import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineRenderScheduler
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createEdgeBundlingRenderer
} from '@graphspotlight/renderer'

function harness(bundled = false, configured = true, transitions = false) {
  let id = 0
  const pending = new Map<number, (time?: number) => void>()
  const scheduler: GraphEngineRenderScheduler = {
    schedule(callback) {
      const handle = ++id
      pending.set(handle, callback)
      return handle
    },
    cancel(handle) {
      pending.delete(handle as number)
    }
  }
  const measureText = vi.fn((text: string) => ({
    width: text.length * 7,
    actualBoundingBoxAscent: 9,
    actualBoundingBoxDescent: 3,
    fontBoundingBoxAscent: 11,
    fontBoundingBoxDescent: 3
  }))
  const events = vi.fn(),
    sourceContext = vi.fn(() => ({
      source: engine.snapshot(),
      view: engine.viewSnapshot()
    }))
  const host = {
    clientWidth: 600,
    clientHeight: 400,
    style: {},
    appendChild: vi.fn(),
    removeChild: vi.fn(),
    ownerDocument: {
      addEventListener: events,
      removeEventListener: events,
      createElement() {
        const context = new Proxy(
          { measureText },
          {
            get(target, key) {
              return key in target ? Reflect.get(target, key) : () => {}
            }
          }
        )
        return {
          width: 0,
          height: 0,
          style: {},
          parentNode: null,
          setAttribute: vi.fn(),
          getContext: () => context,
          toDataURL: () => 'data:image/png;base64,aA=='
        }
      }
    }
  } as unknown as HTMLElement
  const canvas = new CanvasGraphRenderer({
    pixelRatio: () => 1,
    ...(transitions
      ? {
          styleTransitions: {
            enabled: true,
            durationMs: 100,
            easing: 'linear' as const
          }
        }
      : {}),
    crossings: { enabled: true, radius: 16 },
    ...(configured
      ? {
          edgeFlow: {
            enabled: true,
            activeEdgeIds: ['one', 'two'],
            sourceContext
          }
        }
      : {})
  })
  const render = vi.spyOn(canvas, 'render')
  const adapter = bundled
    ? createEdgeBundlingRenderer(canvas, {
        enabled: true,
        minLength: 80,
        minEdges: 2,
        cellSize: 160
      })
    : canvas
  const engine: GraphEngine = createGraphEngine({
    renderer: adapter,
    renderScheduler: scheduler,
    graph: {
      nodes: [
        { id: 'a', label: 'Source A', position: { x: -120, y: 20 } },
        { id: 'b', label: 'Source B', position: { x: -120, y: 40 } },
        { id: 'c', label: 'Target C', position: { x: 120, y: 20 } },
        { id: 'd', label: 'Target D', position: { x: 120, y: 40 } }
      ],
      edges: [
        { id: 'one', source: 'a', target: 'c', directed: true },
        { id: 'two', source: 'b', target: 'd', directed: true }
      ]
    }
  })
  const step = (time: number) => {
    const [handle, callback] = pending.entries().next().value!
    pending.delete(handle)
    callback(time)
  }
  engine.mount(host)
  return {
    engine,
    canvas,
    adapter,
    pending,
    step,
    render,
    sourceContext,
    measureText,
    events
  }
}
describe('live Canvas flow and detached presentation', () => {
  it.each([false, true])(
    'shares one ENV scope and canonical phase cache with color transitions (bundled=%s)',
    (bundled) => {
      const {
        engine,
        canvas,
        pending,
        step,
        render,
        events,
        sourceContext,
        measureText
      } = harness(bundled, true, true)
      step(0)
      expect(events).toHaveBeenCalledTimes(1)
      engine.setStyleRules({
        nodes: [
          {
            id: 'color',
            when: () => true,
            appearance: { node: { fill: '#ffffff' } }
          }
        ],
        edges: [
          {
            id: 'edge-color',
            when: () => true,
            appearance: { edge: { stroke: '#ffffff' } }
          }
        ]
      })
      step(10)
      expect(canvas.getStyleTransitionReport()!.activeChannels).toBeGreaterThan(
        0
      )
      const canonical = render.mock.calls.at(-1)![0],
        metrics = measureText.mock.calls.length,
        owners = sourceContext.mock.calls.length
      const internals = canvas as unknown as {
        cachedScene: unknown
        edgeFlow: { cache: { plan: unknown } }
      }
      const scene = internals.cachedScene,
        paths = internals.edgeFlow.cache.plan
      step(60)
      expect(render.mock.calls.at(-1)![0]).toBe(canonical)
      expect(internals.cachedScene).toBe(scene)
      expect(internals.edgeFlow.cache.plan).toBe(paths)
      expect(measureText.mock.calls.length).toBe(metrics)
      expect(sourceContext.mock.calls.length).toBe(owners)
      const report = canvas.getStyleTransitionReport()!,
        flow = canvas.getEdgeFlowReport()!
      expect(report.paints[0].progress).toBe(0.5)
      expect(flow.phase).toBeGreaterThan(0)
      expect(pending.size).toBe(1)
      const svg = canvas.exportSvg()
      expect(svg.styleTransitions!.paints.length).toBeGreaterThan(0)
      expect(svg.svg).toContain(report.paints[0].current)
      const selected = canvas.exportImage({
        scope: 'selection',
        nodeIds: ['a'],
        edgeIds: [],
        pixelRatio: 2
      })
      expect(
        selected.styleTransitions!.paints.every(
          (paint) => paint.kind === 'node' && paint.key === 'a'
        )
      ).toBe(true)
      expect(selected.styleTransitions!.paints.length).toBeGreaterThan(0)
      expect(canvas.pick({ x: 180, y: 220 })).toMatchObject({
        type: 'node',
        nodeId: 'a'
      })
      expect(canvas.getStyleTransitionReport()).toBe(report)
      expect(canvas.getEdgeFlowReport()).toBe(flow)
      expect(internals.cachedScene).toBe(scene)
      const oldCapability = canvas.frame!
      canvas.setStyleTransitions({ enabled: true, durationMs: 200 })
      oldCapability.onError(new Error('obsolete composition'))
      step(70)
      expect(canvas.getStyleTransitionReport()!.status).not.toBe('failed')
      canvas.setEdgeFlow({ enabled: false })
      canvas.finishCurrentStyleTransitions()
      step(80)
      expect(pending.size).toBe(0)
      engine.destroy()
      expect(events).toHaveBeenCalledTimes(2)
    }
  )
  it('retains an explicit app pause requested before flow is configured', () => {
    const { engine, canvas, pending, step, sourceContext } = harness(
      false,
      false
    )
    step(0)
    canvas.setEdgeFlowPaused(true)
    expect(canvas.frame).toBeUndefined()
    canvas.setEdgeFlow({ enabled: true, activeEdgeIds: ['one'], sourceContext })
    step(16)
    expect(canvas.getEdgeFlowReport()!.pauseReason).toBe('app-paused')
    expect(pending.size).toBe(0)
    canvas.setEdgeFlowPaused(false)
    step(32)
    expect(canvas.frame!.needsFrame()).toBe(true)
    step(48)
    expect(canvas.getEdgeFlowReport()!.phase).toBeGreaterThan(0)
    engine.destroy()
  })
  it.each([false, true])(
    'reuses real prepared scene/metrics/paths and preserves live state through exports (bundled=%s)',
    (bundled) => {
      const {
        engine,
        canvas,
        adapter,
        pending,
        step,
        render,
        sourceContext,
        measureText,
        events
      } = harness(bundled)
      step(0)
      const frame = render.mock.calls[0][0]
      const privateRenderer = canvas as unknown as {
        cachedScene: { scene: { crossings: unknown } }
        edgeFlow: { cache: { plan: unknown } }
      }
      const scene = privateRenderer.cachedScene,
        crossing = scene.scene.crossings,
        plan = privateRenderer.edgeFlow.cache.plan
      const metrics = measureText.mock.calls.length
      expect(metrics).toBeGreaterThan(0)
      expect(events).toHaveBeenCalledTimes(1)
      expect(sourceContext).toHaveBeenCalledTimes(1)
      expect(canvas.getEdgeFlowReport()!.dots.length).toBeGreaterThan(0)
      expect(scene).toBeTruthy()
      expect(plan).toBeTruthy()
      expect(pending.size).toBe(1)
      if (bundled) {
        expect(
          'getBundlingReport' in adapter &&
            adapter.getBundlingReport()!.bundles.length
        ).toBeGreaterThan(0)
        expect(frame.edges.some((edge) => edge.route !== undefined)).toBe(true)
      }
      step(16)
      expect(render).toHaveBeenCalledTimes(2)
      expect(render.mock.calls[1][0]).toBe(frame)
      expect(render.mock.calls[1][1]).toEqual({ timeMs: 16 })
      expect(privateRenderer.cachedScene).toBe(scene)
      expect(privateRenderer.cachedScene.scene.crossings).toBe(crossing)
      expect(privateRenderer.edgeFlow.cache.plan).toBe(plan)
      expect(measureText).toHaveBeenCalledTimes(metrics)
      expect(sourceContext).toHaveBeenCalledTimes(1)
      const live = canvas.getEdgeFlowReport()!
      expect(live.phase).toBeGreaterThan(0)
      const bundledReport =
        'getBundlingReport' in adapter ? adapter.getBundlingReport() : null
      const bitmap = adapter.exportImage!({
        scope: 'selection',
        edgeIds: ['one'],
        pixelRatio: 2
      })
      const vector = adapter.exportSvg!({
        scope: 'selection',
        edgeIds: ['one']
      })
      expect(bitmap.edgeFlow!.phase).toBe(live.phase)
      expect(vector.edgeFlow!.phase).toBe(live.phase)
      expect(vector.edgeFlow!.eligibleEdgeIds).toEqual(['one'])
      expect(vector.svg).toContain('<circle')
      expect(vector.svg).not.toMatch(/<animate|<script|NaN|Infinity/)
      expect(canvas.getEdgeFlowReport()).toBe(live)
      expect(privateRenderer.cachedScene).toBe(scene)
      expect(privateRenderer.edgeFlow.cache.plan).toBe(plan)
      if ('getBundlingReport' in adapter)
        expect(adapter.getBundlingReport()).toBe(bundledReport)
      expect(pending.size).toBe(1)
      const afterExports = measureText.mock.calls.length
      step(32)
      expect(measureText).toHaveBeenCalledTimes(afterExports)
      canvas.setEdgeFlowPaused(true)
      step(48)
      expect(pending.size).toBe(0)
      expect(canvas.getEdgeFlowReport()!.pauseReason).toBe('app-paused')
      engine.destroy()
    }
  )
  it('default Canvas has no frame capability/listeners/continuations', () => {
    const { engine, canvas, pending, step, events, render } = harness(
      false,
      false
    )
    expect(canvas.frame).toBeUndefined()
    step(0)
    expect(render).toHaveBeenCalledTimes(1)
    expect(events).not.toHaveBeenCalled()
    expect(pending.size).toBe(0)
    engine.destroy()
  })
})
