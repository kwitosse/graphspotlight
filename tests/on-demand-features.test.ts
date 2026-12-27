// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphHoverEffects,
  type GraphHoverEffectOptions
} from '@graphspotlight/interactions/internal'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer,
  SlimCanvasGraphRenderer,
  type CanvasGraphRendererOptions,
  type PickResult
} from '@graphspotlight/renderer'

// Each test file has its own modules, so the first test of a feature is also
// the first use of its code.

let host: HTMLDivElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  Object.defineProperties(host, {
    clientWidth: { value: 400 },
    clientHeight: { value: 300 }
  })
  const context = new Proxy(
    { measureText: (text: string) => ({ width: text.length * 7 }) },
    {
      get: (target, key) =>
        key in target ? Reflect.get(target, key) : () => undefined
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as never
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  host.remove()
})

const graph = {
  nodes: [
    { id: 'a', position: { x: -100, y: -50 } },
    { id: 'b', position: { x: 100, y: 50 } },
    { id: 'c', position: { x: -100, y: 50 } },
    { id: 'd', position: { x: 100, y: -50 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'cd', source: 'c', target: 'd' }
  ]
}

function draw(options?: CanvasGraphRendererOptions) {
  const renderer = new OnDemandCanvasGraphRenderer(options)
  const engine = createGraphEngine({ graph, renderer })
  engine.mount(host)
  const flow = (activeEdgeIds: readonly string[]) => ({
    enabled: true,
    activeEdgeIds,
    sourceContext: () => ({
      source: engine.snapshot(),
      view: engine.viewSnapshot()
    })
  })
  return { engine, renderer, flow }
}

it('applies options that wait for the effects in their order', async () => {
  const { engine, renderer, flow } = draw({
    crossings: { enabled: true, minZoom: 0 }
  })
  renderer.setEdgeFlow(flow(['cd']))
  renderer.setEdgeFlow(flow(['ab']))
  renderer.setEdgeFlowPaused(true)
  renderer.setStyleTransitions({ enabled: true })
  engine.render()
  // The graph is on screen meanwhile.
  expect(renderer.getEdgeCrossings()).toBeNull()
  expect(renderer.getEdgeFlowReport()).toBeNull()
  expect(renderer.getStyleTransitionReport()).toBeNull()

  await vi.waitFor(() => {
    engine.render()
    expect(renderer.getEdgeFlowReport()).not.toBeNull()
  })
  expect(renderer.getEdgeFlowReport()).toMatchObject({
    pauseReason: 'app-paused',
    eligibleEdgeIds: ['ab']
  })
  expect(renderer.getEdgeCrossings()?.bridges).toHaveLength(1)
  expect(renderer.getStyleTransitionReport()).not.toBeNull()

  // Later renderers have the effects at once.
  const next = draw({ crossings: { enabled: true, minZoom: 0 } })
  next.engine.render()
  expect(next.renderer.getEdgeCrossings()?.bridges).toHaveLength(1)
  next.engine.destroy()
  engine.destroy()
})

it('counts as the full renderer and reports invalid options later', async () => {
  vi.resetModules()
  const fresh = await import('@graphspotlight/renderer')
  const renderer = new fresh.OnDemandCanvasGraphRenderer()
  const reportError = vi.fn()
  vi.stubGlobal('reportError', reportError)
  expect(() => renderer.setEdgeCrossings({ radius: -1 })).not.toThrow()
  renderer.setEdgeCrossings({ enabled: true })
  await vi.waitFor(() => expect(reportError).toHaveBeenCalledOnce())
  expect(reportError.mock.lastCall![0]).toBeInstanceOf(RangeError)
  expect(() => renderer.setEdgeCrossings({ radius: -1 })).toThrow(RangeError)

  expect(new OnDemandCanvasGraphRenderer()).toBeInstanceOf(CanvasGraphRenderer)
  expect(new CanvasGraphRenderer()).toBeInstanceOf(CanvasGraphRenderer)
  expect(new SlimCanvasGraphRenderer()).not.toBeInstanceOf(CanvasGraphRenderer)
  class Own extends CanvasGraphRenderer {}
  expect(new CanvasGraphRenderer()).not.toBeInstanceOf(Own)
  expect(new Own()).toBeInstanceOf(Own)
  expect(null).not.toBeInstanceOf(CanvasGraphRenderer)
})

it('starts the tooltip and the highlight for a pointer that already waits', async () => {
  const { engine } = draw()
  let options: GraphHoverEffectOptions = { cursorFeedback: true }
  const effects = createGraphHoverEffects(host, engine, () => options)
  const node = engine.viewSnapshot().nodes[0]!
  const point = { x: 10, y: 20 }
  effects.hover({
    type: 'node',
    nodeId: node.id,
    nodeKey: node.key,
    node,
    screenPoint: point,
    worldPoint: point
  } as unknown as PickResult)
  // The cursor needs no further code.
  expect(host.style.cursor).toBe('pointer')

  options = { ...options, highlightNeighbors: true, tooltip: () => 'Hello' }
  engine.render()
  expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
  await vi.waitFor(() => {
    expect(engine.getInteractionState().highlightedNodeIds).toEqual(['a', 'b'])
    expect(host.querySelector('[role=tooltip]')?.textContent).toBe('Hello')
  })
  effects.dispose()
  expect(host.querySelector('[role=tooltip]')).toBeNull()
  expect(host.style.cursor).toBe('')
  engine.destroy()
})

it('draws again once the code for node images is there', async () => {
  const { engine, renderer } = draw()
  const render = vi.spyOn(renderer, 'render')
  const loaded = vi.fn()
  vi.stubGlobal(
    'Image',
    class {
      crossOrigin = ''
      removeAttribute() {}
      set src(url: string) {
        loaded(url)
      }
    }
  )
  engine.setStyleRules({
    nodes: [{ id: 'photo', appearance: { node: { image: '/person.png' } } }]
  })
  engine.render()
  render.mockClear()
  expect(loaded).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(loaded).toHaveBeenCalledWith('/person.png'))
  expect(render).toHaveBeenCalled()
  engine.destroy()
})
