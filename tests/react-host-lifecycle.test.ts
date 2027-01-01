// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { createGridLayout, type GraphLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'
import { loadGraphHoverDetails } from '@graphspotlight/interactions/internal'

// Tooltips and highlights load on demand. See on-demand-features.test.ts.
beforeAll(loadGraphHoverDetails)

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

it('sets the touch style that a strict policy removes from server HTML', async () => {
  const element = React.createElement(Graph, { graph, ref })
  const page = document.createElement('div')
  document.body.append(page)
  page.innerHTML = renderToString(element)
  const host = page.firstElementChild as HTMLElement
  host.removeAttribute('style')
  let hydrated: Root
  await act(async () => {
    hydrated = hydrateRoot(page, element)
  })
  await settle()
  expect(host.style.touchAction).toBe('none')
  await act(async () => hydrated.unmount())
  page.remove()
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
    // It fills a larger host too, until somebody moves the camera.
    const { zoom } = ref.current!.getViewport()!
    await resizeHost(300, 300)
    expect(ref.current!.getViewport()!.zoom).toBeGreaterThan(zoom)
    expect(visibleNodes()).toBe(30)
    ref.current!.setViewport({ zoom: 3 })
    await resizeHost(200, 200)
    expect(ref.current!.getViewport()!.zoom).toBe(3)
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

describe('a layout that takes a while', () => {
  /** Places every node in one row, like a layout in a Web Worker would. */
  const slowRow = (y = 0): GraphLayout => ({
    name: 'slow-row',
    capabilities: { abortSignal: true },
    async run({ nodes }) {
      await new Promise((resolve) => setTimeout(resolve, 80))
      return {
        positions: nodes.map(({ id, key }, i) => ({
          id,
          key,
          position: { x: i * 100, y }
        })),
        bounds: null
      }
    }
  })

  it('gives way to a layout the app starts, without an error', async () => {
    const onError = vi.fn()
    await render({ layout: slowRow(), onError }, 20)
    await act(async () => {
      await ref.current!.getEngine()!.runLayout()
    })
    await settle(100)
    expect(onError).not.toHaveBeenCalled()
    expect(positions()).not.toContain(null)
  })

  it('starts again when the app adds a node to the engine', async () => {
    const onError = vi.fn()
    await render({ layout: slowRow(), onError }, 20)
    ref.current!.getEngine()!.store.addNode({ id: 'late' })
    await settle(200)
    expect(onError).not.toHaveBeenCalled()
    expect(positions()).toHaveLength(4)
    expect(positions()).not.toContain(null)
  })

  it('applies a new layout although live data arrives meanwhile', async () => {
    const placed = {
      ...graph,
      nodes: graph.nodes.map((node, i) => ({
        ...node,
        position: { x: 0, y: i * 50 }
      }))
    }
    const props = { graphUpdatePolicy: 'preserve', layout: null } as const
    await render({ ...props, graph: placed })
    const layout = slowRow(7)
    await render({ ...props, graph: placed, layout }, 20)
    const nodes = [...placed.nodes, { id: 'new', position: { x: 1, y: 1 } }]
    await render({ ...props, graph: { ...placed, nodes }, layout }, 200)
    expect(positions().map((position) => position!.y)).toEqual([7, 7, 7, 7])
  })
})

describe('data that the engine rejects at first', () => {
  const broken = {
    ...graph,
    edges: [{ id: 'a', source: 'web', target: 'nobody' }]
  }

  it('reports it to onError and shows the repaired data', async () => {
    const onError = vi.fn()
    const children = React.createElement(GraphControls)
    await render({ graph: broken, onError, children })
    expect(onError).toHaveBeenCalledOnce()
    expect(String(onError.mock.calls[0]![0])).toContain('nobody')
    // Other props do not report the same data again.
    await render({ graph: broken, onError, children, ariaLabel: 'Services' })
    expect(onError).toHaveBeenCalledOnce()

    await render({ onError, children })
    expect(onError).toHaveBeenCalledOnce()
    expect(positions()).toHaveLength(3)
    expect(container.querySelector('button[title="Zoom in"]')).not.toBeNull()
  })

  it('goes to the console without onError and leaves the page alone', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const children = React.createElement('p', null, 'Rest of the page')
    await render({ graph: broken, children })
    expect(logged).toHaveBeenCalledOnce()
    expect(String(logged.mock.calls[0]![0])).toContain('nobody')
    expect(container.textContent).toContain('Rest of the page')
    await render({ children })
    expect(positions()).toHaveLength(3)

    const viewFilters = [
      {
        id: 'no-stock',
        kind: 'node-filter' as const,
        predicate: (node: { id: unknown }) => node.id !== 'stock'
      }
    ]
    await render({ children, viewFilters })
    await render({ graph: broken, children, viewFilters: [...viewFilters] })
    expect(logged).toHaveBeenCalledTimes(2)
    const shown = ref.current!.getEngine()!.viewSnapshot().nodes
    expect(shown.map(({ id }) => id)).toEqual(['web', 'orders'])
    logged.mockRestore()
  })
})

it('keeps the size of the host when a stored viewport is applied', async () => {
  await render({ viewport: { center: { x: 0, y: 0 }, zoom: 1 } })
  const stored = ref.current!.getViewport()!
  await resizeHost(300, 200)
  const now = () => {
    const { width, height, zoom } = ref.current!.getViewport()!
    return { width, height, zoom }
  }
  await render({ viewport: { ...stored, zoom: 1.5 } })
  expect(now()).toEqual({ width: 300, height: 200, zoom: 1.5 })
  ref.current!.setViewport({ ...stored, zoom: 2 })
  expect(now()).toEqual({ width: 300, height: 200, zoom: 2 })
})

it('reports a viewport beyond the zoom limits once', async () => {
  const onViewportChange = vi.fn()
  await render({ viewport: { zoom: 1 }, onViewportChange })
  for (let i = 0; i < 3; i++)
    await render({ viewport: { zoom: 100 }, onViewportChange })
  expect(onViewportChange).toHaveBeenCalledOnce()
  expect(onViewportChange.mock.calls[0]![0].zoom).toBe(8)
})

describe('an item that changes under a resting pointer', () => {
  const placed = {
    ...graph,
    nodes: graph.nodes.map((node, i) => ({
      ...node,
      position: { x: i * 100, y: 0 }
    }))
  }
  const base = {
    graph: placed,
    tooltip: (item) => (item.type === 'node:tooltip' ? item.node.label : null),
    highlightNeighbors: true,
    defaultViewport: { center: { x: 0, y: 0 }, zoom: 1 }
  }
  const tooltip = () =>
    container.querySelector('[role="tooltip"]')?.textContent ?? null
  const highlighted = () =>
    ref.current!.getEngine()!.getInteractionState().highlightedNodeIds
  const hoverWeb = async () => {
    await act(async () =>
      container.firstElementChild!.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: 300,
          clientY: 200,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true
        })
      )
    )
    await settle(250)
    expect(tooltip()).toBe('web')
    expect(highlighted()).toEqual(['web', 'orders'])
  }

  it('ends the hover of a removed node', async () => {
    const onHoverChange = vi.fn()
    await render({ ...base, onHoverChange })
    await hoverWeb()
    const nodes = placed.nodes.slice(1)
    await render({ ...base, onHoverChange, graph: { nodes, edges: [] } })
    expect(tooltip()).toBeNull()
    expect(highlighted()).toEqual([])
    expect(onHoverChange).toHaveBeenLastCalledWith(null)
  })

  it('turns the highlight around the selection on and off', async () => {
    const selected = {
      ...base,
      defaultSelection: { selectedNodeIds: ['web'] }
    }
    await render(selected)
    expect(highlighted()).toEqual([])
    await render({ ...selected, highlightNeighborsOn: 'selection' })
    expect(highlighted()).toEqual(['web', 'orders'])
    await render({ ...selected, highlightNeighborsOn: 'hover' })
    expect(highlighted()).toEqual([])
  })

  it('follows feedback that is turned off and on', async () => {
    await render(base)
    await hoverWeb()
    await render({ ...base, highlightNeighbors: false })
    expect(highlighted()).toEqual([])
    await render({ ...base, highlightNeighbors: true })
    expect(highlighted()).toEqual(['web', 'orders'])
    await render({ ...base, interactive: false })
    expect(highlighted()).toEqual([])
    expect(tooltip()).toBeNull()
  })
})
