import { useMemo, useState } from 'react'
import type { GraphStyleRules, GraphViewFilter } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

interface Service {
  failing: boolean
}

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', data: { failing: false } },
    { id: 'orders', label: 'Orders', data: { failing: false } },
    { id: 'accounts', label: 'Accounts', data: { failing: false } },
    { id: 'payments', label: 'Payments', data: { failing: true } },
    { id: 'stock', label: 'Stock', data: { failing: false } }
  ],
  edges: [
    { source: 'gateway', target: 'orders', directed: true },
    { source: 'gateway', target: 'accounts', directed: true },
    { source: 'orders', target: 'payments', directed: true },
    { source: 'orders', target: 'stock', directed: true },
    { source: 'accounts', target: 'payments', directed: true }
  ]
}
const layout = createHierarchicalLayout<Service>({
  direction: 'LR',
  rankSpacing: 170,
  nodeSpacing: 80
})
// Curves leave a node on the right and arrive on the left.
const theme = { edge: { shape: 'curve-horizontal' as const } }

export function ServiceMap() {
  const [onlyHealthy, setOnlyHealthy] = useState(false)
  const [markFailing, setMarkFailing] = useState(true)
  const [opened, setOpened] = useState('')

  // useMemo keeps both references stable while nothing changes.
  const styleRules = useMemo<GraphStyleRules<Service>>(
    () => ({
      nodes: markFailing
        ? [
            {
              id: 'failing',
              when: (node) => node.data?.failing === true,
              appearance: { node: { fill: '#dc2626', stroke: '#991b1b' } }
            }
          ]
        : []
    }),
    [markFailing]
  )
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () =>
      onlyHealthy
        ? [
            {
              id: 'healthy',
              kind: 'node-filter',
              predicate: (node) => node.data?.failing !== true
            }
          ]
        : [],
    [onlyHealthy]
  )

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={markFailing}
          onChange={(event) => setMarkFailing(event.target.checked)}
        />{' '}
        Mark failing services
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={onlyHealthy}
          onChange={(event) => setOnlyHealthy(event.target.checked)}
        />{' '}
        Hide failing services
      </label>
      <Graph<Service>
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        theme={theme}
        styleRules={styleRules}
        viewFilters={viewFilters}
        onNodeDoubleClick={({ nodeId }) => setOpened(String(nodeId))}
        ariaLabel="Service map"
        style={{ width: '100%', height: 320 }}
      />
      <p role="status">
        {opened ? `Opened ${opened}.` : 'Double-click a service to open it.'}
      </p>
    </>
  )
}
