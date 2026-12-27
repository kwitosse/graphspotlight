import { useMemo, useState } from 'react'
import { Graph, type GraphItemListOptions } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true
    },
    {
      id: 'orders-payments',
      source: 'orders',
      target: 'payments',
      directed: true
    }
  ]
}

const german: GraphItemListOptions = {
  label: 'Dienste und Verbindungen',
  nodesLabel: 'Dienste',
  edgesLabel: 'Verbindungen',
  instructions:
    'Pfeiltasten wechseln den Eintrag, die Leertaste wählt ihn aus. Alt mit Pfeiltaste folgt den Verbindungen.',
  itemLabel: (item) =>
    item.type === 'node'
      ? String(item.node.label)
      : `${item.source?.label} nutzt ${item.target?.label}`,
  connectionDescription: ({ label, position, count, missing }) =>
    position
      ? `Verbindung ${position} von ${count} von ${label}`
      : missing
        ? `${label} hat keine ${missing === 'out' ? 'ausgehende' : 'eingehende'} Verbindung`
        : `Verbindungen: ${count}`,
  movedLabel: (item, { x, y }) =>
    item.type === 'node'
      ? `${item.node.label}: ${x} nach rechts, ${y} nach unten`
      : ''
}

export function KeyboardServiceMap({
  access
}: {
  access: 'on' | 'german' | 'off'
}) {
  const [selected, setSelected] = useState('')
  const itemList = useMemo(
    () => (access === 'german' ? german : access === 'on'),
    [access]
  )
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Service map"
        itemList={itemList}
        // Without the list, let Tab reach the graph for your own keys.
        tabIndex={access === 'off' ? 0 : undefined}
        style={{ width: '100%', height: 260 }}
        onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) =>
          setSelected([...selectedNodeIds, ...selectedEdgeIds].join(', '))
        }
      />
      <output aria-label="Selected items">{selected || 'None'}</output>
    </>
  )
}
