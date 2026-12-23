import * as React from 'react'
import { Window } from 'happy-dom'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  Graph,
  GraphCompanion,
  type GraphCompanionProps,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'

it('lists the graph, reports a list selection through the view and cleans up', async () => {
  const window = new Window()
  const host = window.document.createElement('div')
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway' },
        { id: 'orders', label: 'Orders' }
      ]
    },
    resizeObserverFactory: null
  })
  const setSelection = vi.fn<GraphRef['setSelection']>()
  const view = {
    getEngine: () => engine,
    setSelection
  } as unknown as GraphRef
  const render = (current: GraphRef | null) =>
    React.createElement(GraphCompanion, { view: current, label: 'Services' })

  let root!: ReactTestRenderer
  await act(async () => {
    root = create(render(null), { createNodeMock: () => host })
  })
  expect(host.children).toHaveLength(0)

  await act(async () => root.update(render(view)))
  expect(host.querySelector('[aria-label="Services"]')).not.toBeNull()
  const orders = host.querySelector<
    InstanceType<typeof window.HTMLInputElement>
  >('[aria-label="Select node Orders"]')!
  orders.checked = true
  orders.dispatchEvent(new window.Event('change'))
  expect(setSelection).toHaveBeenCalledTimes(1)
  expect([...setSelection.mock.calls[0]![0].selectedNodeIds!]).toEqual([
    'orders'
  ])

  await act(async () => root.unmount())
  expect(host.children).toHaveLength(0)
  engine.destroy()
  await window.happyDOM.close()
})

it('replaces the selection in single mode', async () => {
  const list = await mountWithList({}, { selectionMode: 'single' })
  list.check('Orders')
  list.check('Gateway')
  expect(list.checked()).toEqual(['Gateway'])
  expect(list.proposals).toEqual([['orders'], ['gateway']])
  await list.close()
})

it('only proposes changes to a controlled selection', async () => {
  const list = await mountWithList({
    selection: { selectedNodeIds: ['gateway'] }
  })
  list.check('Orders')
  expect(list.proposals).toEqual([['gateway', 'orders']])
  expect(list.checked()).toEqual(['Gateway'])
  await list.close()
})

const services = {
  nodes: [
    { id: 'n1', label: 'Gateway', data: { team: 'Platform', port: 443 } },
    { id: 'n2', label: 'Orders', data: { team: 'Shop', tags: ['core'] } }
  ],
  edges: [
    { id: 'e1', source: 'n1', target: 'n2' },
    { id: 'e2', source: 'n1', target: 'n2', label: 'reads' }
  ]
}

it('names edges by their nodes and leaves them out on request', async () => {
  const list = await mountWithList({ graph: services })
  expect(list.names()).toEqual([
    'Gateway',
    'Orders',
    'Gateway → Orders',
    'reads'
  ])
  await list.close()

  const nodes = await mountWithList({ graph: services }, { edges: false })
  expect(nodes.names()).toEqual(['Gateway', 'Orders'])
  expect(
    [...nodes.host.querySelectorAll('h2')].map(({ hidden }) => hidden)
  ).toEqual([false, true])
  await nodes.close()
})

it('finds nodes by their data or by text from the app', async () => {
  const list = await mountWithList({ graph: services }, { edges: false })
  list.search('platform')
  expect(list.names()).toEqual(['Gateway'])
  list.search('443')
  expect(list.names()).toEqual(['Gateway'])
  await list.close()

  const custom = await mountWithList(
    { graph: services },
    { edges: false, searchText: ({ id }) => (id === 'n2' ? 'checkout' : '') }
  )
  custom.search('checkout')
  expect(custom.names()).toEqual(['Orders'])
  custom.search('platform')
  expect(custom.names()).toEqual([])
  await custom.close()
})

it('selects with Enter and drops the focus ring when people leave', async () => {
  const list = await mountWithList({}, { selectionMode: 'single' })
  list.window.document.body.append(list.surface, list.host)
  const [, orders] =
    list.host.querySelectorAll<
      InstanceType<typeof list.window.HTMLInputElement>
    >('input[type=radio]')
  orders!.focus()
  expect(list.engine.getInteractionState().focusedNodeId).toBe('orders')
  orders!.dispatchEvent(
    new list.window.KeyboardEvent('keydown', { key: 'Enter' })
  )
  expect(list.checked()).toEqual(['Orders'])
  orders!.blur()
  await Promise.resolve()
  expect(list.engine.getInteractionState()).toMatchObject({
    focusedNodeId: null,
    selectedNodeIds: ['orders']
  })
  await list.close()
})

it('returns to the accepted radio button when the app rejects a change', async () => {
  const list = await mountWithList(
    { selection: { selectedNodeIds: ['gateway'] } },
    { selectionMode: 'single' }
  )
  list.check('Orders')
  expect(list.proposals).toEqual([['orders']])
  expect(list.checked()).toEqual(['Gateway'])
  await list.close()
})

async function mountWithList(
  graphProps: Partial<GraphProps>,
  listProps: Omit<GraphCompanionProps<unknown, unknown>, 'view'> = {}
) {
  const window = new Window()
  const surface = window.document.createElement('div')
  const host = window.document.createElement('div')
  const proposals: unknown[] = []
  let view: GraphRef | null = null
  const rendererFactory = () =>
    ({
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn(() => null),
      destroy: vi.fn()
    }) as never
  let graphRoot!: ReactTestRenderer
  let listRoot!: ReactTestRenderer
  await act(async () => {
    graphRoot = create(
      React.createElement(Graph, {
        graph: {
          nodes: [
            { id: 'gateway', label: 'Gateway' },
            { id: 'orders', label: 'Orders' }
          ]
        },
        rendererFactory,
        onReady: (ready) => (view = ready),
        onSelectionChange: (next) => proposals.push([...next.selectedNodeIds]),
        ...graphProps
      }),
      { createNodeMock: () => surface }
    )
  })
  await act(async () => {
    listRoot = create(
      React.createElement(GraphCompanion, { view, ...listProps }),
      { createNodeMock: () => host }
    )
  })
  const boxes = () => [
    ...host.querySelectorAll<InstanceType<typeof window.HTMLInputElement>>(
      '[aria-label^="Select node "]'
    )
  ]
  const name = (box: ReturnType<typeof boxes>[number]) =>
    box.getAttribute('aria-label')!.replace('Select node ', '')
  return {
    host,
    surface,
    window,
    engine: view!.getEngine()!,
    proposals,
    names: () =>
      [...host.querySelectorAll('li')].map((row) => row.textContent!.trim()),
    search(text: string) {
      const input = host.querySelector('input')!
      input.value = text
      input.dispatchEvent(new window.Event('input'))
    },
    check(label: string) {
      const box = boxes().find((item) => name(item) === label)!
      box.checked = true
      box.dispatchEvent(new window.Event('change'))
    },
    checked: () =>
      boxes()
        .filter((box) => box.checked)
        .map(name),
    async close() {
      await act(async () => {
        listRoot.unmount()
        graphRoot.unmount()
      })
      await window.happyDOM.close()
    }
  }
}
