import * as React from 'react'
import { Window } from 'happy-dom'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { GraphCompanion, type GraphRef } from '@graphspotlight/react'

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
  expect([...engine.getInteractionState().selectedNodeIds]).toEqual(['orders'])
  expect(setSelection).toHaveBeenCalledTimes(1)
  expect([...setSelection.mock.calls[0]![0].selectedNodeIds!]).toEqual([
    'orders'
  ])

  await act(async () => root.unmount())
  expect(host.children).toHaveLength(0)
  engine.destroy()
  await window.happyDOM.close()
})
