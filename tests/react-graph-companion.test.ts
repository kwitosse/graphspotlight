import * as React from 'react'
import { Window } from 'happy-dom'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  Graph,
  GraphCompanion,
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

async function mountWithList(
  graphProps: Partial<GraphProps>,
  listProps: { selectionMode?: 'single' } = {}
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
    proposals,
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
