// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RenderSnapshot } from '@graphspotlight/renderer'
import {
  Graph,
  GraphRow,
  type GraphProps,
  type GraphRef,
  type GraphRowPath,
  type GraphRowTarget
} from '@graphspotlight/react'

interface Table {
  readonly rows: readonly string[]
}

const HEAD = 30
const ROW = 20
const WIDTH = 100
const table = (id: string, x: number, y: number, ...rows: string[]) => ({
  id,
  position: { x, y },
  data: { rows }
})
const link = (from: string, to: string) => {
  const [source, sourceRow] = from.split('.')
  const [target, targetRow] = to.split('.')
  return {
    id: `${from}>${to}`,
    source,
    target,
    attributes: {
      ...(sourceRow && { sourceRow }),
      ...(targetRow && { targetRow })
    }
  }
}
const graph = {
  nodes: [
    table('a', 0, 0, 'id', 'name'),
    table('b', 300, 50, 'id', 'a_id'),
    table('c', 600, 0, 'b_id'),
    table('below', 20, 300, 'id')
  ],
  edges: [
    link('a.id', 'b.a_id'),
    link('b.a_id', 'c.b_id'),
    link('a.name', 'below.id'),
    link('c', 'a')
  ]
}

let root: Root
let container: HTMLElement
let snapshot: RenderSnapshot
const errors: unknown[] = []
const ref = React.createRef<GraphRef>()
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40))
  })
async function render(props: Partial<GraphProps<Table>> = {}) {
  await act(async () =>
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Graph<Table>, {
          graph,
          ref: ref as React.Ref<GraphRef<Table>>,
          layout: null,
          renderNode: ({ data }) =>
            React.createElement(
              'section',
              null,
              data!.rows.map((id) =>
                React.createElement(GraphRow, { key: id, id }, id)
              )
            ),
          onReady: ({ getRenderer }) =>
            getRenderer()!.addLayer({
              id: 'look',
              type: 'html',
              coordinates: 'screen',
              input: 'pass-through',
              mount(_, context) {
                snapshot = context.snapshot as RenderSnapshot
              },
              update(_, context) {
                snapshot = context.snapshot as RenderSnapshot
              }
            }),
          onError: (error) => errors.push(error),
          style: { height: 400 },
          ...props
        })
      )
    )
  )
  await settle()
}
const edge = (id: string) => snapshot.edges.find((edge) => edge.id === id)!
const row = (node: number, id: string) => {
  const cards = container.querySelectorAll('[data-graphspotlight-card]')
  return cards
    .item(node)
    .querySelector<HTMLElement>(`[data-graphspotlight-row="${id}"]`)!
}
const press = (element: HTMLElement, key: string) =>
  act(async () => {
    element.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    )
  })
const onPath = () =>
  [...container.querySelectorAll('[data-on-path]')].map(
    ({ textContent }) => textContent
  )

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
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(WIDTH)
  // A card has a title and its rows below each other.
  const heightOf = (card: Element) =>
    HEAD + ROW * card.querySelectorAll('[data-graphspotlight-row]').length
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
    function (this: HTMLElement) {
      return heightOf(this)
    }
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const card = this.closest('[data-graphspotlight-card]')
      if (!card) return new DOMRect(0, 0, 800, 400)
      // The camera shows everything at half its size.
      if (card === this)
        return new DOMRect(10, 10, WIDTH / 2, heightOf(card) / 2)
      const rows = [...card.querySelectorAll('[data-graphspotlight-row]')]
      const top = HEAD + ROW * rows.indexOf(this)
      return new DOMRect(10, 10 + top / 2, WIDTH / 2, ROW / 2)
    }
  )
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

describe('GraphRow', () => {
  it('ends lines beside the rows that an edge names', async () => {
    await render()
    // Cards a and b are 70 high. Their rows are 5 and 25 below the middle.
    expect(edge('a.id>b.a_id')).toMatchObject({
      sourceAnchor: { x: 50, y: 5 },
      targetAnchor: { x: 250, y: 75 }
    })
    // Without names, an edge leads to the node.
    expect(edge('c>a').sourceAnchor).toBeUndefined()
    // Right angles between the cards, or the shape of the theme.
    expect(edge('a.id>b.a_id').route).toEqual([
      { x: 0, y: 0 },
      { x: 150, y: 5 },
      { x: 150, y: 75 },
      { x: 300, y: 50 }
    ])
    await render({ theme: { edge: { shape: 'curve-horizontal' } } })
    expect(edge('a.id>b.a_id').route).toBeUndefined()
  })

  it('leads around cards that are above each other', async () => {
    await render()
    const { sourceAnchor, targetAnchor, route } = edge('a.name>below.id')
    expect([sourceAnchor?.x, targetAnchor?.x]).toEqual([50, 70])
    expect(route!.slice(1, -1).map(({ x }) => x)).toEqual([94, 94])
  })

  it('follows a card that changes', async () => {
    await render()
    const next = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === 'a' ? table('a', 0, 0, 'new', 'other', 'id') : node
      )
    }
    await render({ graph: next })
    // The card is 90 high now, and the row is its last one.
    expect(edge('a.id>b.a_id').sourceAnchor).toEqual({ x: 50, y: 35 })
    // The line to a row that is gone ends at the border of the card.
    expect(edge('a.name>below.id').sourceAnchor).toBeUndefined()
  })

  it('keeps the points of the app', async () => {
    const own = { source: { x: 1, y: 2 } }
    await render({
      edgeAnchors: ({ edge }) => (edge.id === 'a.id>b.a_id' ? own : null)
    })
    expect(edge('a.id>b.a_id').sourceAnchor).toEqual(own.source)
    expect(edge('b.a_id>c.b_id').sourceAnchor).toEqual({ x: 350, y: 75 })
    await render({ edgeAnchors: null })
    expect(edge('a.id>b.a_id').sourceAnchor).toEqual({ x: 50, y: 5 })
  })

  it('highlights where a row comes from and where it leads', async () => {
    const changes: [GraphRowTarget | null, GraphRowPath | null][] = []
    const highlight = { highlightedNodeIds: ['below'] }
    await render({
      highlight,
      onSelectedRowChange: (row, path) => changes.push([row, path])
    })
    await press(row(1, 'a_id'), 'Enter')
    const path = {
      rows: [
        { nodeId: 'b', rowId: 'a_id' },
        { nodeId: 'c', rowId: 'b_id' },
        { nodeId: 'a', rowId: 'id' }
      ],
      nodeIds: ['b', 'c', 'a'],
      edgeIds: ['b.a_id>c.b_id', 'a.id>b.a_id']
    }
    expect(changes).toEqual([[{ nodeId: 'b', rowId: 'a_id' }, path]])
    expect(onPath()).toEqual(['id', 'a_id', 'b_id'])
    expect(row(1, 'a_id').getAttribute('aria-pressed')).toBe('true')
    const state = () => ref.current!.getEngine()!.getInteractionState()
    expect(state().highlightedNodeIds).toEqual(path.nodeIds)
    expect(state().highlightedEdgeIds).toEqual(path.edgeIds)
    // Another highlight of the app waits until no row is selected.
    await render({ highlight: { ...highlight } })
    expect(state().highlightedNodeIds).toEqual(path.nodeIds)

    await press(row(1, 'a_id'), 'Escape')
    expect(onPath()).toEqual([])
    expect(state().highlightedNodeIds).toEqual(['below'])
    expect(state().highlightedEdgeIds).toEqual([])
  })

  it('lets the app decide with selectedRow', async () => {
    const onSelectedRowChange = vi.fn()
    await render({ selectedRow: null, onSelectedRowChange })
    await press(row(0, 'id'), ' ')
    expect(onSelectedRowChange).toHaveBeenCalledOnce()
    expect(onPath()).toEqual([])
    await render({ selectedRow: { nodeId: 'a', rowId: 'name' } })
    expect(onPath()).toEqual(['name', 'id'])
    // A node that is not there dims nothing.
    await render({ selectedRow: { nodeId: 'gone', rowId: 'id' } })
    expect(
      ref.current!.getEngine()!.getInteractionState().highlightedNodeIds
    ).toEqual([])
  })

  it('clears the row when another node is selected', async () => {
    const onSelectedRowChange = vi.fn()
    await render({ onSelectedRowChange, itemList: true })
    await press(row(0, 'id'), 'Enter')
    // Only the rows of a selected card are stops for the Tab key.
    expect(row(0, 'id').tabIndex).toBe(0)
    expect(row(0, 'name').tabIndex).toBe(-1)
    const list = container.querySelector<HTMLElement>('[role="listbox"]')!
    await act(async () => list.focus())
    for (const key of ['Home', 'ArrowDown', 'Enter']) await press(list, key)
    expect(onSelectedRowChange).toHaveBeenLastCalledWith(null, null)
    expect(row(1, 'id').tabIndex).toBe(0)
  })

  it('is plain content when nothing can be selected', async () => {
    await render({ interactive: false })
    expect(row(0, 'id').hasAttribute('role')).toBe(false)
    expect(
      renderToString(React.createElement(GraphRow, { id: 'x' }, 'Alone'))
    ).toBe('<div data-graphspotlight-row="x">Alone</div>')
  })

  it('keeps the card sizes when the same nodes come in a new graph', async () => {
    await render()
    const sizes = () => ref.current!.getEngine()!.getNodeMeasurements()
    const before = sizes()
    expect(before).toHaveLength(4)
    await render({ graph: { ...graph } })
    expect(sizes()).toEqual(before)
  })
})
