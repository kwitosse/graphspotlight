import { expect, it } from 'vitest'
import { toGraph } from './graph'

it('leaves out calls to a service that is not in the list', () => {
  const graph = toGraph({
    services: [
      { id: 'a', name: 'Orders', team: 'Shop', status: 'ok' },
      { id: 'b', name: 'Payments', team: 'Billing', status: 'down' }
    ],
    calls: [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'deleted' }
    ]
  })
  expect(graph.nodes.map((node) => node.label)).toEqual(['Orders', 'Payments'])
  expect(graph.edges).toMatchObject([{ source: 'a', target: 'b' }])
  expect(graph.edges).toHaveLength(1)
})
