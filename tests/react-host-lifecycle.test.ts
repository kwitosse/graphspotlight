// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGridLayout } from '@graphspotlight/layouts'
import { Graph, type GraphProps, type GraphRef } from '@graphspotlight/react'

const graph = {
  nodes: ['web', 'orders', 'stock'].map((id) => ({ id, label: id })),
  edges: [{ id: 'a', source: 'web', target: 'orders' }]
}

let root: Root
let container: HTMLElement
let size: { width: number; height: number }
let observers: Set<() => void>
const ref = React.createRef<GraphRef>()

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
async function render(props: Partial<GraphProps>, ms?: number) {
  await act(async () =>
    root.render(React.createElement(Graph, { graph, ref, ...props }))
  )
  await settle(ms)
}
async function resizeHost(width: number, height: number) {
  size = { width, height }
  await act(async () => {
    for (const notify of observers) notify()
  })
  await settle()
}
const positions = () =>
  ref
    .current!.getEngine()!
    .snapshot()
    .nodes.map(({ position }) => position)
function visibleNodes() {
  const engine = ref.current!.getEngine()!
  const { center, zoom, width, height } = engine.getViewport()
  return engine
    .viewSnapshot()
    .nodes.filter(
      ({ position }) =>
        position !== null &&
        Math.abs(position.x - center.x) * zoom <= width / 2 &&
        Math.abs(position.y - center.y) * zoom <= height / 2
    ).length
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  size = { width: 600, height: 400 }
  observers = new Set()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly notify: () => void
      constructor(callback: (entries: unknown[]) => void) {
        this.notify = () =>
          callback([
            { contentRect: new DOMRect(0, 0, size.width, size.height) }
          ])
      }
      observe() {
        observers.add(this.notify)
      }
      unobserve() {}
      disconnect() {
        observers.delete(this.notify)
      }
    }
  )
  // happy-dom has no Canvas. Any call and any property is fine here.
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => size.width
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
    () => size.height
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, size.width, size.height)
  )
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a graph in a host without a size', () => {
  const far = {
    ...graph,
    nodes: Array.from({ length: 30 }, (_, i) => ({ id: i ? `n${i}` : 'web' })),
    edges: []
  }

  it('arranges the nodes and frames them once the host is shown', async () => {
    size = { width: 0, height: 0 }
    const onError = vi.fn()
    await render({
      graph: far,
      layout: createGridLayout({ columns: 2 }),
      fitToViewOnLayout: { padding: 24, extent: 'rendered' },
      onError
    })
    expect(onError).not.toHaveBeenCalled()
    expect(positions()).not.toContain(null)
    // An opening animation can start with less room than the padding.
    await resizeHost(600, 10)
    await resizeHost(600, 400)
    expect(visibleNodes()).toBe(30)
  })

  it('frames the automatic arrangement once the host is shown', async () => {
    size = { width: 0, height: 0 }
    await render({ graph: far }, 300)
    await resizeHost(200, 200)
    expect(visibleNodes()).toBe(30)
    // Later size changes leave the camera alone.
    const { zoom } = ref.current!.getViewport()!
    await resizeHost(300, 300)
    expect(ref.current!.getViewport()!.zoom).toBe(zoom)
  })

  it('leaves a camera alone that the app set in the meantime', async () => {
    size = { width: 0, height: 0 }
    await render({
      layout: createGridLayout({ columns: 2 }),
      fitToViewOnLayout: true
    })
    ref.current!.setViewport({ zoom: 3 })
    await resizeHost(600, 400)
    expect(ref.current!.getViewport()!.zoom).toBe(3)
  })
})
