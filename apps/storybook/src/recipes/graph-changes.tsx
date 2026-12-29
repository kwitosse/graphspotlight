import type { RawGraph } from '@graphspotlight/core'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphChanges,
  GraphControls,
  type GraphChangeSet,
  type GraphChangesRef,
  type GraphChangesTexts,
  type GraphRef
} from '@graphspotlight/react'
import { useRef, useState } from 'react'

interface Service {
  readonly owner: string
  readonly replicas: number
  readonly deployed: string
}
type Release = Readonly<
  Record<string, readonly [owner: string, replicas: number, name?: string]>
>
type Calls = readonly (readonly [from: string, to: string])[]

const toGraph = (
  services: Release,
  calls: Calls,
  deployed: string
): RawGraph<Service> => ({
  nodes: Object.entries(services).map(([id, [owner, replicas, name]]) => ({
    id,
    label: name ?? id,
    data: { owner, replicas, deployed }
  })),
  edges: calls.map(([source, target]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    directed: true
  }))
})

// An invented shop, before and after its spring release.
const winter = toGraph(
  {
    Website: ['Web', 4],
    'Mobile app': ['Web', 2],
    Gateway: ['Platform', 3],
    Catalog: ['Shop', 2],
    Cart: ['Shop', 2],
    Login: ['Platform', 2],
    Search: ['Shop', 1],
    Payments: ['Finance', 2],
    Billing: ['Finance', 1],
    'Report job': ['Finance', 1],
    Stock: ['Logistics', 2]
  },
  [
    ['Website', 'Gateway'],
    ['Mobile app', 'Gateway'],
    ['Gateway', 'Catalog'],
    ['Gateway', 'Cart'],
    ['Gateway', 'Login'],
    ['Catalog', 'Search'],
    ['Cart', 'Payments'],
    ['Cart', 'Stock'],
    ['Payments', 'Billing'],
    ['Billing', 'Report job']
  ],
  '2027-01-12'
)
const spring = toGraph(
  {
    Website: ['Web', 4],
    'Mobile app': ['Web', 2],
    Gateway: ['Platform', 6],
    Catalog: ['Shop', 2],
    Cart: ['Shop', 2],
    Login: ['Security', 2, 'Sign-in'],
    Search: ['Shop', 1],
    Payments: ['Finance', 2],
    Billing: ['Finance', 1],
    Stock: ['Logistics', 2],
    Queue: ['Platform', 3],
    Reviews: ['Shop', 1]
  },
  [
    ['Website', 'Gateway'],
    ['Mobile app', 'Gateway'],
    ['Gateway', 'Catalog'],
    ['Gateway', 'Cart'],
    ['Gateway', 'Login'],
    ['Catalog', 'Search'],
    ['Catalog', 'Reviews'],
    ['Cart', 'Payments'],
    ['Cart', 'Queue'],
    ['Queue', 'Stock'],
    ['Payments', 'Billing']
  ],
  '2027-04-20'
)
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 130 })
const groups = [
  { id: 'finance', label: 'Finance', nodeIds: ['Payments', 'Billing'] }
]
/** Every release has another date, so it would mark every service. */
const withoutDate = (item: {
  type: string
  node?: { data?: Service }
}): Record<string, unknown> | null => {
  const { owner, replicas } = item.node?.data ?? {}
  return item.type === 'node' ? { owner, replicas } : null
}

const toText = (changes: GraphChangeSet) => {
  const nodes = [
    ...changes.addedNodeIds,
    ...changes.removedNodeIds,
    ...changes.changedNodeIds
  ]
  const edges = [
    ...changes.addedEdgeIds,
    ...changes.removedEdgeIds,
    ...changes.changedEdgeIds
  ]
  return `${nodes.length} services and ${edges.length} calls differ`
}

export function SpringRelease() {
  const changes = useRef<GraphChangesRef>(null)
  const [compares, setCompares] = useState(true)
  const [found, setFound] = useState<GraphChangeSet | null>(null)
  return (
    <>
      <form
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 16,
          marginBottom: 12
        }}
      >
        <label>
          <input
            type="checkbox"
            checked={compares}
            onChange={(event) => setCompares(event.target.checked)}
          />{' '}
          Compare with January
        </label>
        <button type="button" onClick={() => changes.current?.next()}>
          Go to the next change
        </button>
        <button type="button" onClick={() => changes.current?.previous()}>
          Back to the previous one
        </button>
        <button
          type="button"
          onClick={() => changes.current?.setVersion('after')}
        >
          Show April without marks
        </button>
      </form>
      <Graph<Service>
        graph={spring}
        layout={layout}
        fitToViewOnLayout
        groups={groups}
        ariaLabel="Services of the shop"
        style={{ width: '100%', height: 640 }}
      >
        <GraphChanges<Service>
          ref={changes}
          position="top-left"
          before={compares ? winter : null}
          fields={withoutDate}
          defaultOpen
          openGroups
          onChangesChange={setFound}
        />
        <GraphControls position="bottom-right" />
      </Graph>
      <output aria-label="Differences">
        {found ? toText(found) : 'Nothing to compare.'}
      </output>
    </>
  )
}

const german: GraphChangesTexts = {
  title: 'Änderungen',
  version: 'Version',
  before: 'Vorher',
  both: 'Beide',
  after: 'Nachher',
  added: 'Neu',
  removed: 'Entfernt',
  changed: 'Geändert',
  previous: 'Vorige Änderung',
  next: 'Nächste Änderung',
  count: (count) => (count === 1 ? '1 Änderung' : `${count} Änderungen`),
  position: (position, count) => `${position} von ${count}`,
  noChanges: 'Keine Änderungen',
  unchanged: 'Unverändertes',
  show: 'Zeigen',
  fade: 'Abblenden',
  hide: 'Ausblenden',
  more: 'Mehr zeigen',
  hidden: 'Von einem Filter ausgeblendet',
  none: 'leer',
  field: (name) =>
    ({
      label: 'Name',
      source: 'Von',
      target: 'Nach',
      directed: 'Gerichtet',
      owner: 'Team',
      replicas: 'Kopien',
      deployed: 'Stand'
    })[name] ?? name
}
const germanDate = new Intl.DateTimeFormat('de', { dateStyle: 'medium' })

/** Starts with the earlier version, stands next to the graph, is translated. */
export function SpringReleaseInGerman() {
  const [view, setView] = useState<GraphRef<Service> | null>(null)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <Graph<Service>
        graph={spring}
        layout={layout}
        fitToViewOnLayout
        onReady={setView}
        ariaLabel="Dienste des Shops"
        style={{ flex: '1 1 320px', height: 480 }}
      />
      <GraphChanges<Service>
        view={view}
        className="changes"
        style={{ flex: '0 1 288px' }}
        before={winter}
        defaultVersion="before"
        defaultUnchanged="hide"
        formatValue={(value, name) =>
          name === 'deployed'
            ? germanDate.format(new Date(String(value)))
            : undefined
        }
        labels={german}
      />
    </div>
  )
}
