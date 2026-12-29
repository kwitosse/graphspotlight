import { connectNodes } from '@graphspotlight/analytics'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphPathFinder,
  type GraphNeighborhoodDirection,
  type GraphNoPathReason,
  type GraphPath,
  type GraphPathFinderRef
} from '@graphspotlight/react'
import { useRef, useState } from 'react'

// Invented services with the time of each call in milliseconds.
const calls: readonly [from: string, to: string, milliseconds: number][] = [
  ['Website', 'Gateway', 5],
  ['Mobile app', 'Gateway', 8],
  ['Gateway', 'Catalog', 12],
  ['Gateway', 'Cart', 9],
  ['Gateway', 'Login', 6],
  ['Catalog', 'Search', 14],
  ['Cart', 'Checkout', 11],
  ['Checkout', 'Payments', 160],
  ['Checkout', 'Queue', 2],
  ['Queue', 'Billing', 4],
  ['Billing', 'Payments', 25],
  ['Payments', 'Ledger', 7],
  ['Checkout', 'Stock', 18],
  ['Stock', 'Warehouse', 30]
]
const services = {
  nodes: [
    ...new Set(calls.flatMap(([from, to]) => [from, to])),
    'Office printer'
  ].map((id) => ({ id, label: id })),
  edges: calls.map(([source, target, milliseconds]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    directed: true,
    label: `${milliseconds} ms`,
    data: { milliseconds }
  }))
}
const groups = [
  {
    id: 'finance',
    label: 'Finance',
    nodeIds: ['Billing', 'Payments', 'Ledger']
  }
]
const closed = ['finance']
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 150 })
/** Defined once, because a new function searches again. */
const latency = ({ data }: { data?: { milliseconds: number } }) =>
  data?.milliseconds ?? 0
const inMilliseconds = (sum: number) => `${sum} ms`

export function CallPaths() {
  const finder = useRef<GraphPathFinderRef>(null)
  const [direction, setDirection] = useState<GraphNeighborhoodDirection>('out')
  const [fastest, setFastest] = useState(false)
  const [maxSteps, setMaxSteps] = useState(8)
  const [nodeIds, setNodeIds] = useState<GraphPath['nodeIds'] | null>(null)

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
        <button
          type="button"
          onClick={() =>
            finder.current?.open({ sourceId: 'Website', targetId: 'Ledger' })
          }
        >
          From the website to the ledger
        </button>
        <button
          type="button"
          onClick={() =>
            finder.current?.open({
              sourceId: 'Website',
              targetId: 'Search',
              moreIds: ['Stock']
            })
          }
        >
          What connects three services?
        </button>
        <label>
          <input
            type="checkbox"
            checked={fastest}
            onChange={(event) => setFastest(event.target.checked)}
          />{' '}
          Least time instead of fewest steps
        </label>
        <label>
          <input
            type="checkbox"
            checked={direction === 'both'}
            onChange={(event) =>
              setDirection(event.target.checked ? 'both' : 'out')
            }
          />{' '}
          Also against the arrows
        </label>
        <label>
          At most{' '}
          <input
            type="number"
            min={1}
            max={8}
            value={maxSteps}
            onChange={(event) =>
              setMaxSteps(Math.max(1, event.target.valueAsNumber || 1))
            }
          />{' '}
          steps
        </label>
      </form>
      <Graph
        graph={services}
        groups={groups}
        defaultCollapsedGroupIds={closed}
        layout={layout}
        ariaLabel="Calls between services"
        style={{ width: '100%', height: 600 }}
      >
        <GraphPathFinder
          ref={finder}
          direction={direction}
          weight={fastest ? latency : undefined}
          formatWeight={inMilliseconds}
          maxSteps={maxSteps}
          openGroups
          connect={connectNodes}
          onPathChange={({ path, connection }) =>
            setNodeIds((path ?? connection)?.nodeIds ?? null)
          }
        />
        <GraphControls />
      </Graph>
      <output aria-label="Path">
        {nodeIds?.join(' > ') ?? 'No path in the graph yet.'}
      </output>
    </>
  )
}

const reasons: Record<GraphNoPathReason, string> = {
  none: 'Es gibt keine Verbindung.',
  'too-long': 'Der kürzeste Weg hat zu viele Schritte.',
  direction: 'Es gibt nur einen Weg gegen die Pfeile.',
  hidden: 'Ein Filter verdeckt einen Teil des Wegs.'
}
const german = {
  title: 'Weg suchen',
  from: 'Von',
  to: 'Nach',
  choose: 'Klick auf einen Knoten oder tippe seinen Namen.',
  swap: 'Tauschen',
  close: 'Schließen',
  previous: 'Voriger Weg',
  next: 'Nächster Weg',
  steps: (count: number) => (count === 1 ? '1 Schritt' : `${count} Schritte`),
  position: (position: number, count: number) => `Weg ${position} von ${count}`,
  same: 'Wähle zwei verschiedene Knoten.',
  noPath: (reason: GraphNoPathReason, from: string, to: string) =>
    `Kein Weg von ${from} nach ${to}. ${reasons[reason]}`,
  noResults: 'Keine Treffer',
  hidden: 'ausgeblendet',
  results: (count: number) => `${count} Treffer`
}

/** Starts with both ends, stays above the graph and is translated. */
export function CallPathsInGerman() {
  return (
    <Graph
      graph={services}
      layout={layout}
      ariaLabel="Aufrufe zwischen Diensten"
      style={{ width: '100%', height: 420 }}
    >
      <GraphPathFinder
        position="top-right"
        sourceId="Website"
        targetId="Office printer"
        direction="both"
        maxPaths={3}
        fitToView={false}
        labels={german}
      />
    </Graph>
  )
}
