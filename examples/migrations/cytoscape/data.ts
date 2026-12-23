import type { ElementDefinition } from 'cytoscape'

export interface Service {
  id: string
  label: string
  status: 'ok' | 'slow' | 'down'
}

const service = (
  id: string,
  label: string,
  status: Service['status'] = 'ok'
): ElementDefinition => ({ data: { id, label, status } })

const call = (source: string, target: string): ElementDefinition => ({
  data: { id: `${source}-${target}`, source, target }
})

export const elements: ElementDefinition[] = [
  service('web', 'Web shop'),
  service('gateway', 'Gateway'),
  service('checkout', 'Checkout', 'slow'),
  service('catalog', 'Catalog'),
  service('orders', 'Orders'),
  service('database', 'Database'),
  call('web', 'gateway'),
  call('gateway', 'checkout'),
  call('gateway', 'catalog'),
  call('checkout', 'orders'),
  call('orders', 'database'),
  call('catalog', 'database')
]

/** Added at runtime by the button in the example. */
export const payments = [
  service('payments', 'Payments'),
  call('checkout', 'payments')
]
