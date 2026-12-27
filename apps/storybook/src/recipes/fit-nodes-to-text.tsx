import { useMemo } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef, type RawGraph } from '@graphspotlight/react'
import type { BuiltInNodeShape, NodeLabelFit } from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const names: Record<string, string> = {
  shop: 'Shop',
  checkout: 'Checkout and payment service',
  payments: 'Payments',
  ledger:
    'General ledger of the holding company with all bookings since the merger',
  mail: 'WWW MAIL GATEWAY',
  japan: '東京データセンターの在庫管理システム'
}
const graph: RawGraph = {
  nodes: Object.entries(names).map(([id, label]) => ({ id, label })),
  edges: [
    { source: 'shop', target: 'checkout' },
    { source: 'checkout', target: 'payments' },
    { source: 'checkout', target: 'japan' },
    { source: 'payments', target: 'ledger' },
    { source: 'payments', target: 'mail' }
  ]
}
const layout = createHierarchicalLayout({ direction: 'LR' })

export interface FitControls extends NodeLabelFit {
  readonly shape: BuiltInNodeShape
}

export function FitNodesToText({
  shape,
  padding,
  maxWidth,
  maxLines,
  webgl,
  view
}: FitControls & {
  readonly webgl: boolean
  readonly view: React.Ref<GraphRef>
}) {
  const theme = useMemo(
    () => ({
      // `fitLabel: true` is enough. These options are all optional.
      node: { shape, fitLabel: { padding, maxWidth, maxLines } }
    }),
    [shape, padding, maxWidth, maxLines]
  )
  return (
    <Graph
      key={String(webgl)}
      ref={view}
      graph={graph}
      layout={layout}
      theme={theme}
      rendererFactory={webgl ? () => new WebGLGraphRenderer() : undefined}
      fitToViewOnLayout
      ariaLabel="Services with names of any length"
    />
  )
}
