import { useState } from 'react'
import type { GraphStyleRules } from '@graphspotlight/engine'
import {
  Graph,
  GraphLegend,
  type GraphLegendItem,
  type GraphLegendProps,
  type GraphLegendSection,
  type GraphRef
} from '@graphspotlight/react'
import {
  createCategoricalStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'

interface Service {
  readonly kind?: string
  readonly requests: number
}
interface Call {
  readonly planned: boolean
  readonly via: 'Request' | 'Message'
}

// Invented services: name, kind and requests per minute.
const services = [
  ['Website', 'App', 900],
  ['Mobile app', 'App', 700],
  ['Orders', 'Service', 520],
  ['Payments', 'Service', 260],
  ['Search', 'Service', 640],
  ['Orders data', 'Database', 480],
  ['Payments data', 'Database', 210],
  ['Mail', undefined, 60]
] as const
const calls = [
  ['Website', 'Orders'],
  ['Website', 'Search'],
  ['Mobile app', 'Orders'],
  ['Orders', 'Payments'],
  ['Orders', 'Orders data'],
  ['Payments', 'Payments data'],
  ['Mobile app', 'Search', 'planned'],
  ['Payments', 'Mail', 'planned']
] as const
const graph = {
  nodes: services.map(([id, kind, requests]) => ({
    id,
    label: id,
    data: { kind, requests } as Service
  })),
  edges: calls.map(([source, target, planned]) => ({
    id: `${source}-${target}`,
    source,
    target,
    data: {
      planned: planned !== undefined,
      via: target === 'Mail' || target === 'Payments' ? 'Message' : 'Request'
    } as Call
  }))
}

// The same scales style the graph and fill the legend.
const colors = createCategoricalStyleScale({
  categories: ['App', 'Service', 'Database'],
  colors: ['#2563eb', '#d97706', '#059669'],
  missing: '#64748b'
})
const lines = createCategoricalStyleScale({
  categories: ['Request', 'Message'],
  colors: ['#94a3b8', '#c026d3'],
  missing: '#94a3b8'
})
const sizes = createRadiusStyleScale({
  domain: [0, 1000],
  range: [6, 24],
  missing: 6
})
const styleRules: GraphStyleRules<Service, Call> = {
  nodes: [
    {
      id: 'service',
      appearance: ({ data }) => ({
        node: {
          fill: colors.map(data?.kind),
          radius: sizes.map(data?.requests)
        }
      })
    }
  ],
  edges: [
    {
      id: 'planned',
      when: ({ data }) => data?.planned === true,
      appearance: {
        edge: { strokeDash: [6, 4] }
      }
    },
    {
      id: 'call',
      appearance: ({ data }) => ({ edge: { stroke: lines.map(data?.via) } })
    }
  ]
}

const kinds: GraphLegendSection<Service, Call> = {
  title: 'Kind',
  scale: colors,
  nodeValue: (service) => service.data?.kind
}
const requests: GraphLegendSection = {
  title: 'Requests per minute',
  scale: sizes
}
const callTypes: GraphLegendSection<Service, Call> = {
  title: 'Calls',
  scale: lines,
  edgeValue: (call) => call.data?.via
}
const planned: GraphLegendItem<Service, Call> = {
  label: 'Planned',
  color: '#64748b',
  size: 2,
  dashed: true,
  edge: (call) => call.data?.planned === true
}

export function ServiceLegend() {
  return (
    <Graph
      graph={graph}
      styleRules={styleRules}
      ariaLabel="Services"
      style={{ width: '100%', height: 520 }}
    >
      <GraphLegend<Service, Call>
        position="top-left"
        sections={[kinds, requests, { ...callTypes, items: [planned] }]}
      />
    </Graph>
  )
}

/** Entries without a scale, in another language and next to the graph. */
export function OutsideLegend() {
  const [view, setView] = useState<GraphRef<Service, Call> | null>(null)
  const legend: GraphLegendProps<Service, Call> = {
    view,
    label: 'Legende',
    className: 'service-legend',
    style: { width: 'fit-content' },
    sections: [
      {
        title: 'Anfragen',
        items: [
          { label: 'Viele', node: ({ data }) => (data?.requests ?? 0) >= 500 },
          { label: 'Wenige', node: ({ data }) => (data?.requests ?? 0) < 500 }
        ]
      }
    ]
  }
  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <Graph<Service, Call>
        graph={graph}
        onReady={setView}
        ariaLabel="Dienste"
        style={{ flex: 1, minWidth: 0, height: 360 }}
      />
      <GraphLegend {...legend} />
    </div>
  )
}
