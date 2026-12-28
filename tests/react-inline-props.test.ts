// @vitest-environment happy-dom
import * as React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import {
  createForceLayout,
  createGridLayout,
  type GraphLayout
} from '@graphspotlight/layouts'
import {
  OnDemandCanvasGraphRenderer,
  type PickResult
} from '@graphspotlight/renderer'
import { Graph, type GraphProps, type GraphRef } from '@graphspotlight/react'
import { loadGraphHoverDetails } from '@graphspotlight/interactions/internal'

// Tooltips and highlights load on demand. See on-demand-features.test.ts.
beforeAll(loadGraphHoverDetails)

import { createLargeGraph, expectSmallChange } from './fixtures/small-change.js'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

const { act } = React

const graph = {
  nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b' }, { id: 'c' }],
  edges: [{ id: 'ab', source: 'a', target: 'b', label: 'calls' }]
}
const camera = { center: { x: 30, y: 40 }, zoom: 1.75 }

let host: HTMLDivElement
let root: Root
const ref = React.createRef<GraphRef>()

beforeEach(() => {
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText' ? () => ({ width: 10 }) : () => context
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as never
  )
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

async function render(props: Partial<GraphProps> = {}, strict = false) {
  const element = React.createElement(Graph, {
    graph,
    viewport: undefined,
    ref,
    ...props
  } as GraphProps & React.RefAttributes<GraphRef>)
  await act(async () => {
    root.render(
      strict ? React.createElement(React.StrictMode, null, element) : element
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return ref.current!.getEngine()!
}

const positions = () =>
  ref
    .current!.getEngine()!
    .snapshot()
    .nodes.map((node) => node.position)

for (const graphUpdatePolicy of ['relayout', 'preserve'] as const) {
  it(`keeps camera, selection and moved nodes with inline props (${graphUpdatePolicy})`, async () => {
    const onReady = vi.fn()
    const props = () => ({
      graphUpdatePolicy,
      onReady,
      layout: createForceLayout({ iterations: 5 }),
      theme: { backgroundColor: '#123456' },
      interactionStyles: { hover: { node: { strokeWidth: 3 } } }
    })
    const engine = await render(props())
    ref.current!.setViewport(camera)
    ref.current!.setSelection({ selectedNodeIds: ['a'], selectedEdgeIds: [] })
    engine.updateNodePosition('a', { x: 7, y: 8 })
    const moved = positions()

    expect(await render(props())).toBe(engine)
    expect(onReady).toHaveBeenCalledOnce()
    expect(engine.getViewport()).toMatchObject(camera)
    expect(ref.current!.getSelection().selectedNodeIds).toEqual(['a'])
    expect(positions()).toEqual(moved)

    // A real theme change restyles without moving anything.
    expect(
      await render({ ...props(), theme: { backgroundColor: '#654321' } })
    ).toBe(engine)
    expect(engine.getViewport()).toMatchObject(camera)
    expect(positions()).toEqual(moved)
  })

  it(`runs a changed layout on the same engine (${graphUpdatePolicy})`, async () => {
    const base = { graphUpdatePolicy, fitToViewOnLayout: false }
    const engine = await render({
      ...base,
      layout: createGridLayout({ cellWidth: 100 })
    })
    ref.current!.setViewport(camera)
    ref.current!.setSelection({ selectedNodeIds: ['a'], selectedEdgeIds: [] })
    await render({ ...base, layout: createGridLayout({ cellWidth: 300 }) })
    expect(ref.current!.getEngine()).toBe(engine)
    const [a, b] = positions()
    expect(b!.x - a!.x).toBe(300)
    expect(engine.getViewport()).toMatchObject(camera)
    expect(ref.current!.getSelection().selectedNodeIds).toEqual(['a'])
  })
}

it('shows all nodes after a layout, unless the app says otherwise', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
  const layout = createGridLayout({ cellWidth: 400, columns: 3 })
  await render({ layout, fitToViewOnLayout: false })
  expect(ref.current!.getEngine()!.getViewport().zoom).toBe(1)
  await act(async () => root.render(null))
  const { zoom } = (await render({ layout })).getViewport()
  expect(800 * zoom).toBeLessThan(300)
})

it('finishes the first layout in strict mode with preserved updates', async () => {
  await render(
    { graphUpdatePolicy: 'preserve', layout: createGridLayout() },
    true
  )
  expect(positions()).not.toContain(null)
})

it('ignores the error of a layout that changed props replaced', async () => {
  const onError = vi.fn()
  const pending: GraphLayout = {
    name: 'pending',
    run: () => new Promise(() => {})
  }
  await render({ layout: pending, onError })
  await render({ layout: createGridLayout(), onError })
  expect(positions()).not.toContain(null)
  await render({ layout: pending, onError })
  await render({ layout: null, onError })
  expect(onError).not.toHaveBeenCalled()
})

it('shows cursor, neighbors and a React tooltip on hover', async () => {
  const pick = vi
    .spyOn(OnDemandCanvasGraphRenderer.prototype, 'pick')
    .mockReturnValue(null)
  const engine = await render({
    layout: createGridLayout(),
    highlightNeighbors: true,
    tooltip: (item) =>
      item.type === 'node:tooltip'
        ? React.createElement('strong', null, item.nodeId)
        : null
  })
  const surface = host.firstElementChild as HTMLDivElement
  const hover = async (id: string | null) => {
    const node = engine.viewSnapshot().nodes.find((entry) => entry.id === id)
    const point = { x: 5, y: 6 }
    pick.mockReturnValue(
      (node
        ? {
            type: 'node',
            nodeId: node.id,
            nodeKey: node.key,
            node,
            screenPoint: point,
            worldPoint: point
          }
        : {
            type: 'canvas',
            screenPoint: point,
            worldPoint: point
          }) as unknown as PickResult
    )
    await act(async () => {
      surface.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: 5,
          clientY: 6,
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true
        })
      )
      await new Promise((resolve) => setTimeout(resolve, 330))
    })
  }
  await hover('a')
  expect(surface.style.cursor).toBe('pointer')
  expect(engine.getInteractionState().highlightedNodeIds).toEqual(['a', 'b'])
  const tooltip = surface.querySelector('.graphspotlight-tooltip')!
  expect(tooltip.innerHTML).toBe('<strong>a</strong>')
  await hover(null)
  expect(surface.style.cursor).toBe('')
  expect(engine.getInteractionState().highlightedNodeIds).toEqual([])
  expect(surface.querySelector('.graphspotlight-tooltip')).toBeNull()
})

it('keeps the keyboard focus in the item list when theme, layout or styles change', async () => {
  const engine = await render({ layout: createGridLayout() })
  const list = host.querySelector<HTMLElement>('[role="listbox"]')!
  await act(async () => {
    list.focus()
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
  })

  const changes: Partial<GraphProps>[] = [
    { theme: { backgroundColor: '#123456' } },
    { layout: createGridLayout({ columns: 1 }) },
    { interactionStyles: { focus: { node: { strokeWidth: 5 } } } }
  ]
  for (const change of changes) {
    expect(await render({ layout: createGridLayout(), ...change })).toBe(engine)
    expect(document.activeElement).toBe(list)
    expect(engine.getInteractionState().focusedNodeId).toBe('b')
  }
})

it('keeps all other records when one node of a large graph changes', async () => {
  await loadLargeGraphTools()
  const graph = createLargeGraph()
  const props = { graphUpdatePolicy: 'preserve', layout: null } as const
  await expectSmallChange(
    await render({ ...props, graph }),
    graph,
    async (next) => void (await render({ ...props, graph: next }))
  )
})
