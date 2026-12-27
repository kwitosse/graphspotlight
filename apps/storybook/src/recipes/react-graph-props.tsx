import { useMemo, useRef, useState } from 'react'
import type {
  GraphEdgeAnchorResolver,
  GraphStyleRules,
  GraphViewFilter
} from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphCenterOptions,
  type GraphRef,
  type GraphSvgExport,
  type GraphSvgExportOptions
} from '@graphspotlight/react'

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
// The two calls to Payments arrive at separate points on its left side.
const edgeAnchors: GraphEdgeAnchorResolver<Service> = ({ edge, target }) =>
  edge.target === 'payments'
    ? {
        target: {
          x: target.position.x - target.size.width / 2,
          y: target.position.y + (edge.source === 'orders' ? -5 : 5)
        }
      }
    : null
// `replace` turns off the built-in hover and selection look.
const interactionStyles = { hover: { node: { stroke: '#f59e0b' } } }
const closeUp: GraphCenterOptions = { zoom: 1.6, durationMs: 200 }

export function ServiceMap() {
  const map = useRef<GraphRef<Service>>(null)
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

  function save(file: { readonly dataUrl: string } | null, name: string) {
    if (!file) return
    const link = document.createElement('a')
    link.href = file.dataUrl
    link.download = name
    link.click()
  }
  function savePng() {
    const options = { scope: 'graph', scale: 'fit', pixelRatio: 2 } as const
    save(map.current?.exportImage(options) ?? null, 'service-map.png')
  }
  function saveSvg() {
    const options: GraphSvgExportOptions = { scope: 'graph', padding: 24 }
    const image: GraphSvgExport | null = map.current?.exportSvg(options) ?? null
    save(image, 'service-map.svg')
  }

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
      </label>{' '}
      <button
        type="button"
        onClick={() => map.current?.centerOnNode('gateway', closeUp)}
      >
        Center on Gateway
      </button>{' '}
      <button type="button" onClick={savePng}>
        Save as PNG
      </button>{' '}
      <button type="button" onClick={saveSvg}>
        Save as SVG
      </button>
      <Graph<Service>
        ref={map}
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        theme={theme}
        styleRules={styleRules}
        edgeAnchors={edgeAnchors}
        interactionStyles={interactionStyles}
        interactionStyleMode="replace"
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
