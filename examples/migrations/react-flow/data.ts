import type { Edge, Node } from '@xyflow/react'

export interface Service extends Record<string, unknown> {
  label: string
  status: 'ok' | 'slow' | 'down'
}

const service = (
  id: string,
  label: string,
  status: Service['status'] = 'ok'
): Node<Service> => ({ id, data: { label, status }, position: { x: 0, y: 0 } })

const call = (source: string, target: string): Edge => ({
  id: `${source}-${target}`,
  source,
  target
})

export const nodes: Node<Service>[] = [
  service('web', 'Web shop'),
  service('gateway', 'Gateway'),
  service('checkout', 'Checkout', 'slow'),
  service('catalog', 'Catalog'),
  service('orders', 'Orders'),
  service('database', 'Database')
]

export const edges: Edge[] = [
  call('web', 'gateway'),
  call('gateway', 'checkout'),
  call('gateway', 'catalog'),
  call('checkout', 'orders'),
  call('orders', 'database'),
  call('catalog', 'database')
]

/** Added at runtime by the button in the example. */
export const payments = service('payments', 'Payments')
export const paymentsCall = call('checkout', 'payments')
