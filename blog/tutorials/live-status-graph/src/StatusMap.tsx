import { useEffect, useMemo, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import type { GraphStyleRules, RawGraph } from '@graphspotlight/react'
import { createAtlasTheme } from '@graphspotlight/renderer'
import type { Service, State } from './feed'
import { connect } from './live'
import type { Live, OpenStream } from './live'

const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 120,
  nodeSpacing: 110
})
const fit = { padding: 28, extent: 'rendered' } as const
const looks = {
  ok: { shape: 'circle', fill: '#2f9e6e', stroke: '#1d6b4a' },
  slow: { shape: 'diamond', fill: '#f2b134', stroke: '#8a5a00', radius: 21 },
  down: { shape: 'square', fill: '#d6453d', stroke: '#8c1d18', radius: 21 }
} as const
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'status',
      appearance: ({ data }) => data && { node: looks[data.status] }
    }
  ]
}

function toGraph({ services, calls }: State): RawGraph<Service> {
  const known = new Set(services.map(({ id }) => id))
  const edges = calls
    .filter((call) => call.every((id) => known.has(id)))
    .map(([source, target]) => ({ id: `${source}>${target}`, source, target }))
  return {
    nodes: services.map(({ id, status, since }) => ({
      id,
      label: id + (status === 'ok' ? '' : `\n${status}`),
      data: { id, status, since }
    })),
    // The Map keeps one edge if the same call is listed twice.
    edges: [...new Map(edges.map((edge) => [edge.id, edge])).values()]
  }
}

const time = (date: string | Date) => new Date(date).toLocaleTimeString()

export function StatusMap(props: { open: OpenStream; mode: 'light' | 'dark' }) {
  const { open, mode } = props
  const [live, setLive] = useState<Live>()
  const [selectedId, setSelectedId] = useState<string>()
  useEffect(() => connect(open, setLive), [open])

  const state = live?.state
  const graph = useMemo(() => state && toGraph(state), [state])
  const atlas = useMemo(() => createAtlasTheme(mode), [mode])
  if (!live || !graph) return <p>Waiting for the server…</p>

  const { services } = live.state
  const troubled = services
    .filter(({ status }) => status !== 'ok')
    .map(({ id, status }) => `${id} ${status}`)
  const selected = services.find(({ id }) => id === selectedId)
  let details = 'Select a service to see its details.'
  if (selected)
    details = `${selected.id}: ${selected.status} since ${time(selected.since)}`
  else if (selectedId) details = `${selectedId} is no longer in the data.`

  return (
    <section className="status-map" data-lost={live.dataFrom !== undefined}>
      <p className="connection" role="status">
        {live.dataFrom
          ? `Connection lost. Data from ${time(live.dataFrom)}.`
          : 'Live'}
      </p>
      <Graph
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        fitToViewOnLayout={fit}
        theme={atlas.theme}
        interactionStyles={atlas.interactionStyles}
        styleRules={styleRules}
        ariaLabel="Service status"
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          setSelectedId(id?.toString())
        }
      />
      <p>In trouble: {troubled.join(', ') || 'none'}</p>
      <p>{details}</p>
    </section>
  )
}
