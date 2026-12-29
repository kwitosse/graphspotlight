import { useMemo, useState } from 'react'
import { createOrganicLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

type Kind = 'app' | 'server' | 'database'
const tones: Record<Kind, Tone> = {
  app: 'blue',
  server: 'teal',
  database: 'amber'
}
const names: Record<Kind, string[]> = {
  app: ['Website', 'Phone app', 'Till', 'Back office'],
  server: ['Login', 'Orders', 'Search', 'Payments', 'Mail', 'Stock'],
  database: ['Users', 'Sales', 'Catalog', 'Archive']
}
const calls: Record<string, string[]> = {
  Website: ['Login', 'Search', 'Orders'],
  'Phone app': ['Login', 'Orders'],
  Till: ['Payments', 'Stock'],
  'Back office': ['Stock', 'Mail', 'Archive'],
  Login: ['Users'],
  Orders: ['Sales', 'Payments', 'Mail', 'Stock'],
  Search: ['Catalog'],
  Payments: ['Sales'],
  Stock: ['Catalog'],
  Sales: ['Archive']
}
const graph = {
  nodes: (Object.keys(names) as Kind[]).flatMap((kind) =>
    names[kind].map((name) => card(name, { kind }))
  ),
  edges: Object.entries(calls).flatMap(([source, targets]) =>
    targets.map((target) => ({ id: `${source} to ${target}`, source, target }))
  )
}
const rendererFactory = cardRenderer<{ kind: Kind }>()
const wholeGraph = { padding: 24, extent: 'rendered' } as const

export function OrganicRules() {
  const look = useLook()
  const [inLine, setInLine] = useState(true)
  const [layered, setLayered] = useState(true)
  const [together, setTogether] = useState(false)
  const layout = useMemo(
    () =>
      createOrganicLayout<{ kind: Kind }>({
        nodeGap: 24,
        rows: inLine ? [names.database] : [],
        topToBottom: layered
          ? names.server.flatMap((server) => [
              ...names.app.map((app) => [app, server]),
              ...names.database.map((database) => [server, database])
            ])
          : [],
        ...(together && { together: 'kind' })
      }),
    [inLine, layered, together]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ data }: { data?: { kind: Kind } }) =>
            cardStyle(look.tones[tones[data!.kind]])
        }
      ]
    }),
    [look]
  )
  const active = [
    inLine && 'the databases are on one line',
    layered && 'the servers are between apps and databases',
    together && 'each kind stays together'
  ].filter(Boolean)
  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={inLine}
            onChange={(event) => setInLine(event.target.checked)}
          />
          Databases on one line
        </label>
        <label>
          <input
            type="checkbox"
            checked={layered}
            onChange={(event) => setLayered(event.target.checked)}
          />
          Apps on top, databases below
        </label>
        <label>
          <input
            type="checkbox"
            checked={together}
            onChange={(event) => setTogether(event.target.checked)}
          />
          Keep each kind together
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Apps, servers and databases of a shop"
        graph={graph}
        layout={layout}
        layoutOptions={{ animate: true }}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={wholeGraph}
      />
      <p className="status" role="status">
        {active.length > 0
          ? 'Rules: ' + active.join(', ') + '.'
          : 'No rules: the links alone decide.'}
      </p>
    </>
  )
}
