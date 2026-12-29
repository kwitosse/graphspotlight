// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GraphLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import {
  Graph,
  GraphContextMenu,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'db', label: 'Database' }
  ],
  edges: [
    { id: 'go', source: 'gateway', target: 'orders' },
    { id: 'od', source: 'orders', target: 'db' }
  ]
}
/** Remembers the size that it was told, and puts the nodes into a row. */
const errors: unknown[] = []
const sizes: (number | undefined)[][] = []
const layout: GraphLayout = {
  name: 'row',
  capabilities: { nodeGeometry: 'optional' },
  run: ({ nodes }, context) => {
    sizes.push(
      nodes.map(
        ({ key }) =>
          context?.geometry?.nodes.find((node) => node.key === key)?.size.width
      )
    )
    return {
      positions: nodes.map(({ id, key }, i) => ({
        id,
        key,
        position: { x: i * 300, y: 0 }
      })),
      bounds: {
        minX: 0,
        minY: 0,
        maxX: nodes.length * 300,
        maxY: 0,
        width: nodes.length * 300,
        height: 0
      },
      ...(context?.geometry && { provenance: context.geometry.provenance })
    }
  }
}

let root: Root
let container: HTMLElement
const ref = React.createRef<GraphRef>()
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
  })
async function render(props: Partial<GraphProps> = {}) {
  await act(async () =>
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Graph, {
          graph,
          ref,
          layout,
          onError: (error) => errors.push(error),
          style: { height: 400 },
          ...props
        } as GraphProps)
      )
    )
  )
  await settle()
}
const cards = () => [
  ...container.querySelectorAll<HTMLElement>('[data-graphspotlight-card]')
]
const card = (text: string) =>
  cards().find(({ textContent }) => textContent?.includes(text))!

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  // A card is as wide as its text.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      return (this.textContent?.length ?? 0) * 10
    }
  )
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60)
  sizes.length = 0
  errors.length = 0
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  expect(errors).toEqual([])
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('renderNode', () => {
  it('draws the content of every node and tells the layout its size', async () => {
    await render({ renderNode: ({ label }) => label })
    expect(cards().map(({ textContent }) => textContent)).toEqual([
      'Gateway',
      'Orders',
      'Database'
    ])
    expect(sizes.at(-1)).toEqual([70, 60, 80])
    expect(card('Orders').style.transform).toContain('translate(300px,0px)')
    expect(card('Orders').style.visibility).toBe('visible')
  })

  describe('in a large graph', () => {
    // 40 columns that are 100 apart, so that a view of 800 shows a part of them.
    const gridOf = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: `n${i}`,
        label: `n${i}`,
        position: { x: (i % 40) * 100, y: Math.floor(i / 40) * 100 }
      }))
    const show = (nodes: ReturnType<typeof gridOf>) =>
      render({
        graph: { nodes, edges: [] },
        layout: null,
        graphUpdatePolicy: 'preserve',
        defaultViewport: { center: { x: 400, y: 450 }, zoom: 1 },
        renderNode: ({ label }) => label
      })
    const shown = () => new Set(cards().map(({ textContent }) => textContent))
    const visible = () =>
      new Set(
        cards()
          .filter(({ style }) => style.visibility === 'visible')
          .map(({ textContent }) => textContent)
      )
    const { setTimeout: wait } = globalThis
    let waiting: (() => void)[]
    const pan = (x: number) =>
      act(async () => {
        ref.current!.setViewport({ center: { x, y: 450 } })
        await new Promise((resolve) => wait(resolve, 60))
      })
    const rest = async (most: number) => {
      let steps = 0
      for (; waiting.length > 0 && steps < most; steps++)
        await act(async () => waiting.splice(0).at(-1)!())
      return steps
    }

    beforeEach(async () => {
      await loadLargeGraphTools()
      // The steps at rest wait until the test asks for them.
      waiting = []
      vi.stubGlobal('setTimeout', (callback: () => void, delay?: number) =>
        delay === 32 ? waiting.push(callback) : wait(callback, delay)
      )
    })

    it('adds cards in small steps while the camera moves and keeps them', async () => {
      await show(gridOf(400))
      const before = shown()
      expect(before.size).toBeGreaterThan(50)
      expect(before.size).toBeLessThan(200)
      await pan(700)
      const moving = shown()
      const added = [...moving].filter((id) => !before.has(id))
      expect(added.length).toBeGreaterThan(0)
      // At most two frames.
      expect(added.length).toBeLessThanOrEqual(8)
      await rest(1)
      expect(shown().size).toBeGreaterThan(moving.size)
      await rest(40)
      expect(waiting).toEqual([])
      // Way back, no card has to be built again.
      expect([...before].filter((id) => !shown().has(id))).toEqual([])
      // Cards come before the camera gets there, but not from far away.
      expect(shown().has('n178')).toBe(true)
      expect(shown().has('n195')).toBe(false)
      // A jump shows everything at once.
      await pan(3500)
      expect(shown().has('n195')).toBe(true)
      expect(shown().has('n173')).toBe(true)
    })

    it('lets cards go once there are too many', async () => {
      const nodes = Array.from({ length: 8_000 }, (_, i) => ({
        id: `n${i}`,
        label: `n${i}`,
        position: { x: (i % 200) * 35, y: Math.floor(i / 200) * 45 }
      }))
      await show(nodes)
      const first = [...shown()]
      expect(first.length).toBeGreaterThan(500)
      await pan(5_250)
      const all = shown().size
      expect(all).toBeGreaterThan(1_000)
      expect(await rest(100)).toBeGreaterThan(5)
      expect(waiting).toEqual([])
      expect(shown().size).toBe(1_000)
      expect(first.some((id) => !shown().has(id))).toBe(true)
      expect(shown().has('n2150')).toBe(true)
    })

    it('hides cards out of view when their nodes move, until they are needed', async () => {
      const nodes = gridOf(400)
      await show(nodes)
      await rest(40)
      expect(visible().has('n175')).toBe(true)
      await show(
        nodes.map((node) =>
          node.id === 'n175'
            ? { ...node, position: { x: 1_510, y: 400 } }
            : node
        )
      )
      expect(shown().has('n175')).toBe(true)
      expect(visible().has('n175')).toBe(false)
      expect(visible().has('n174')).toBe(true)
      await pan(1_200)
      expect(card('n175').style.transform).toContain('translate(1510px')
      expect(visible().has('n175')).toBe(true)
    })
  })

  it('paints the canvas only when it shows something else', async () => {
    await loadLargeGraphTools()
    let fills = 0
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
      () =>
        new Proxy(
          {},
          {
            get: (_, key) =>
              key === 'measureText'
                ? (text: string) => ({ width: text.length * 6 })
                : key === 'fillRect'
                  ? () => fills++
                  : () => undefined,
            set: () => true
          }
        ) as never
    )
    // Small graphs are read again as a whole.
    const others = Array.from({ length: 300 }, (_, i) => ({
      id: `other${i}`,
      position: { x: i * 200, y: 5_000 }
    }))
    const show = (change: object, edgeLabel?: string) =>
      render({
        layout: null,
        graphUpdatePolicy: 'preserve',
        renderNode: ({ label, data }) =>
          `${label} ${(data as { load?: number } | undefined)?.load}`,
        graph: {
          nodes: [
            ...graph.nodes.map((node, i) => ({
              ...node,
              position: { x: i * 300, y: 0 },
              ...(i === 1 && change)
            })),
            ...others
          ],
          edges: graph.edges.map((edge) => ({ ...edge, label: edgeLabel }))
        }
      })
    await show({ data: { load: 1 } })
    const count = async (change: object, edgeLabel?: string) => {
      fills = 0
      await show(change, edgeLabel)
      return fills
    }
    expect(await count({ data: { load: 2 } })).toBe(0)
    expect(card('Orders').textContent).toBe('Orders 2')
    // The sizes stay known, although nothing measures an unchanged card.
    expect(ref.current!.getEngine()!.getNodeMeasurements()).toHaveLength(303)
    expect(
      await count({ data: { load: 2 }, position: { x: 300, y: 90 } })
    ).toBeGreaterThan(0)
    expect(
      await count({ data: { load: 3 }, position: { x: 300, y: 90 } }, 'calls')
    ).toBeGreaterThan(0)
  })

  it('leaves the canvas alone when only the look of a card changes', async () => {
    await loadLargeGraphTools()
    let fills = 0
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
      () =>
        new Proxy(
          {},
          {
            get: (_, key) =>
              key === 'measureText'
                ? (text: string) => ({ width: text.length * 6 })
                : key === 'fillRect'
                  ? () => fills++
                  : () => undefined,
            set: () => true
          }
        ) as never
    )
    await render({
      renderNode: ({ label, selected }) => `${label}${selected ? ' *' : ''}`
    })
    const select = (nodes: string[], edges: string[] = []) =>
      act(async () => {
        fills = 0
        ref.current!.setSelection({
          selectedNodeIds: nodes,
          selectedEdgeIds: edges
        })
        ref.current!.render()
      })
    await select(['orders'])
    expect(card('Orders').textContent).toBe('Orders *')
    expect(fills).toBe(0)
    await select([], ['go'])
    expect(fills).toBeGreaterThan(0)
  })

  it('updates content from the state of the app without a layout', async () => {
    const show = (text: string) =>
      render({ renderNode: ({ label }) => `${label} ${text}` })
    await show('one')
    const runs = sizes.length
    await show('two')
    expect(card('Orders').textContent).toBe('Orders two')
    expect(sizes).toHaveLength(runs)
  })

  it('tells a card that it is pinned and leaves the marker to it', async () => {
    const renderNode: GraphProps['renderNode'] = ({ label, pinned }) =>
      `${label}${pinned ? ' (pinned)' : ''}`
    await render({ renderNode, pinnedNodeIds: ['orders'] })
    expect(card('Orders').textContent).toBe('Orders (pinned)')
    const pin = () => ref.current!.getEngine()!.getTheme().pin
    expect(pin()).toBe(false)
    await act(async () => void ref.current!.getEngine()!.unpinNodes())
    expect(card('Orders').textContent).toBe('Orders')
    await render({ renderNode, theme: { pin: { text: '!' } } })
    expect(pin()).toMatchObject({ text: '!' })
    await render()
    expect(pin()).toBeTruthy()
  })

  it('shows the selection and arranges new data', async () => {
    await render({
      renderNode: ({ label, selected }) => `${label}${selected ? ' *' : ''}`
    })
    await act(async () => {
      ref.current!.setSelection({
        selectedNodeIds: ['orders'],
        selectedEdgeIds: []
      })
      ref.current!.render()
    })
    expect(card('Orders').textContent).toBe('Orders *')
    await render({
      renderNode: ({ label }) => label,
      graph: {
        nodes: [...graph.nodes, { id: 'mail', label: 'Mail service' }],
        edges: graph.edges
      }
    })
    expect(cards()).toHaveLength(4)
    expect(sizes.at(-1)?.[3]).toBe(120)
  })

  it('adds and removes the cards with the property', async () => {
    await render()
    expect(cards()).toHaveLength(0)
    await render({ renderNode: ({ label }) => label })
    expect(cards()).toHaveLength(3)
    await render()
    expect(cards()).toHaveLength(0)
  })

  it('opens the context menu on a card, but not on its button', async () => {
    await render({
      renderNode: ({ label }) =>
        React.createElement(
          'div',
          null,
          React.createElement('b', null, label),
          React.createElement('button', null, 'More')
        ),
      children: React.createElement(GraphContextMenu, {
        items: () => [{ label: 'Hide', onSelect: () => undefined }]
      })
    })
    const rightClick = async (selector: string) => {
      const event = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true
      })
      await act(async () => {
        card('Orders').querySelector(selector)!.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    expect(await rightClick('button')).toBe(false)
    expect(await rightClick('b')).toBe(true)
    expect(document.querySelector('[role="menu"]')?.textContent).toBe('Hide')
  })

  it('renders on a server', () => {
    expect(
      renderToString(
        React.createElement(Graph, { graph, renderNode: ({ label }) => label })
      )
    ).toContain('<div')
  })
})

describe('GraphRef', () => {
  it('returns the renderer and the element for companion packages', async () => {
    await render()
    expect(ref.current!.getRenderer()).toBeInstanceOf(CanvasGraphRenderer)
    expect(ref.current!.getElement()).toBe(container.firstElementChild)
  })

  it('opens closed groups before it centers a node', async () => {
    const onCollapsedGroupsChange = vi.fn()
    await render({
      groups: [
        { id: 'outer', label: 'Outer', nodeIds: ['orders'] },
        { id: 'inner', label: 'Inner', parentId: 'outer', nodeIds: ['db'] }
      ],
      defaultCollapsedGroupIds: ['outer', 'inner'],
      onCollapsedGroupsChange
    })
    expect(ref.current!.centerOnNode('db')).toBe(false)
    expect(ref.current!.centerOnNode('nobody', { reveal: true })).toBe(false)
    expect(onCollapsedGroupsChange).not.toHaveBeenCalled()
    await act(async () => {
      expect(ref.current!.centerOnNode('db', { reveal: true })).toBe(true)
    })
    await settle()
    expect(onCollapsedGroupsChange).toHaveBeenCalledWith([])
    expect(ref.current!.getViewport()!.center).toEqual(
      ref.current!.getEngine()!.store.getNode('db')!.position
    )
  })

  it('opens closed branches before it centers a node', async () => {
    await render({
      collapsible: true,
      defaultCollapsedNodeIds: ['gateway', 'orders']
    })
    expect(ref.current!.centerOnNode('db')).toBe(false)
    await act(async () => {
      expect(ref.current!.centerOnNode('db', { reveal: true })).toBe(true)
    })
    await settle()
    expect(ref.current!.getViewport()!.center).toEqual(
      ref.current!.getEngine()!.store.getNode('db')!.position
    )
  })
})

it('leaves the other nodes in place with rearrangeOnCollapse={false}', async () => {
  const tree = { collapsible: true, collapsedNodeIds: [] as string[] }
  await render({ ...tree, rearrangeOnCollapse: false })
  const runs = sizes.length
  await render({
    ...tree,
    collapsedNodeIds: ['orders'],
    rearrangeOnCollapse: false
  })
  expect(sizes).toHaveLength(runs)
  await render({ ...tree, collapsedNodeIds: [] })
  expect(sizes.length).toBeGreaterThan(runs)
})
