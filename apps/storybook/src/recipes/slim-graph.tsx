import { useState } from 'react'
import { SlimGraph } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-payments', source: 'orders', target: 'payments' }
  ]
}

export function SlimServiceMap() {
  const [selected, setSelected] = useState('')
  return (
    <>
      <SlimGraph
        graph={graph}
        ariaLabel="Service map"
        style={{ width: '100%', height: 260 }}
        onSelectionChange={({ selectedNodeIds }) =>
          setSelected(selectedNodeIds.join(', '))
        }
      />
      <output aria-label="Selected service">{selected || 'None'}</output>
    </>
  )
}
