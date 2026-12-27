// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GraphLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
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
