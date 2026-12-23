import type { Edge, Node } from 'vis-network'

export interface Service extends Node {
  id: string
  label: string
  group: 'ok' | 'slow' | 'down'
}

const service = (
  id: string,
  label: string,
  group: Service['group'] = 'ok'
): Service => ({ id, label, group })

const call = (from: string, to: string): Edge => ({
  id: `${from}-${to}`,
  from,
  to,
  arrows: 'to'
})

export const services: Service[] = [
  service('web', 'Web shop'),
  service('gateway', 'Gateway'),
  service('checkout', 'Checkout', 'slow'),
  service('catalog', 'Catalog'),
  service('orders', 'Orders'),
  service('database', 'Database')
]

export const calls: Edge[] = [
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
