import Graph from 'graphology'

export interface Service {
  label: string
  status: 'ok' | 'slow' | 'down'
  x: number
  y: number
}

export const graph = new Graph<Service>({ type: 'directed' })

const service = (
  key: string,
  label: string,
  x: number,
  y: number,
  status: Service['status'] = 'ok'
) => graph.addNode(key, { label, status, x, y })

const call = (source: string, target: string) =>
  graph.addEdgeWithKey(`${source}-${target}`, source, target)

// Sigma.js needs a position for every node. Its y axis points up.
service('web', 'Web shop', 0, 4)
service('gateway', 'Gateway', 0, 3)
service('checkout', 'Checkout', -1, 2, 'slow')
service('catalog', 'Catalog', 1, 2)
service('orders', 'Orders', -1, 1)
service('database', 'Database', 0, 0)
call('web', 'gateway')
call('gateway', 'checkout')
call('gateway', 'catalog')
call('checkout', 'orders')
call('orders', 'database')
call('catalog', 'database')

/** Called at runtime by the button in the example. */
export function addPayments() {
  service('payments', 'Payments', -2, 1)
  call('checkout', 'payments')
}
