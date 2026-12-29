import {
  Graph,
  GraphControls,
  GraphEventTimeline,
  GraphFilter,
  type GraphEventTimelineProps,
  type GraphEventTimelineRef,
  type GraphEventTimelineSort,
  type GraphEventTimelineTexts,
  type GraphFilterFacet,
  type GraphRef
} from '@graphspotlight/react'
import { useRef, useState } from 'react'

interface Account {
  bank: string
}
interface Transfer {
  sentAt: string
  euros: number
}

// Invented accounts. One pays five others within minutes, and they pass it on.
const accounts: readonly [name: string, bank: string][] = [
  ['Harbor Trade', 'North Bank'],
  ['Mila', 'North Bank'],
  ['Jonas', 'City Bank'],
  ['Aylin', 'City Bank'],
  ['Pedro', 'River Bank'],
  ['Nora', 'River Bank'],
  ['Quick Cash', 'City Bank']
]
const between = (
  source: string,
  target: string,
  ...payments: readonly [sentAt: string, euros: number][]
) => payments.map((payment) => [source, target, ...payment] as const)
const transfers = [
  ...between(
    'Mila',
    'Jonas',
    ['2026-02-03T18:20', 40],
    ['2026-03-02T09:05', 55]
  ),
  ...between('Aylin', 'Mila', ['2026-02-09T12:41', 25]),
  ...between(
    'Pedro',
    'Nora',
    ['2026-02-14T20:10', 80],
    ['2026-03-21T10:00', 80]
  ),
  ...between('Nora', 'Aylin', ['2026-02-22T08:30', 120]),
  ...between('Harbor Trade', 'Mila', ['2026-03-14T10:02', 990]),
  ...between('Harbor Trade', 'Jonas', ['2026-03-14T10:03', 980]),
  ...between('Harbor Trade', 'Aylin', ['2026-03-14T10:05', 995]),
  ...between('Harbor Trade', 'Pedro', ['2026-03-14T10:06', 970]),
  ...between('Harbor Trade', 'Nora', ['2026-03-14T10:09', 985]),
  ...between('Mila', 'Quick Cash', ['2026-03-14T10:31', 960]),
  ...between('Jonas', 'Quick Cash', ['2026-03-14T10:34', 950]),
  ...between('Aylin', 'Quick Cash', ['2026-03-14T10:52', 970]),
  ...between('Pedro', 'Quick Cash', ['2026-03-14T11:07', 940]),
  ...between('Nora', 'Quick Cash', ['2026-03-15T08:15', 955])
]
const colors: Record<string, string> = {
  'North Bank': '#4c78ff',
  'City Bank': '#ec7424',
  'River Bank': '#12a594'
}
const graph = {
  nodes: accounts.map(([name, bank]) => ({
    id: name,
    label: name,
    data: { bank },
    attributes: { 'graphora:style': { fill: colors[bank] } }
  })),
  edges: transfers.map(([source, target, sentAt, euros], index) => ({
    id: `transfer ${index + 1}`,
    source,
    target,
    directed: true,
    data: { sentAt, euros }
  }))
}
const facets: GraphFilterFacet<Account, Transfer>[] = [
  { label: 'Bank', nodeValue: (node) => node.data?.bank }
]
type View = GraphRef<Account, Transfer>
const nextToEachOther = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
  gridAutoRows: 440,
  gap: 12
}

/** The time comes from the date in `data`. */
export function TransfersOverTime() {
  const [view, setView] = useState<View | null>(null)
  return (
    <div style={nextToEachOther}>
      <Graph graph={graph} onReady={setView} ariaLabel="Accounts">
        <GraphFilter facets={facets} />
        <GraphControls />
      </Graph>
      <GraphEventTimeline
        view={view}
        className="transfers"
        style={{ minWidth: 0 }}
      />
    </div>
  )
}

// Defined once, because new functions read all events again.
const byBank: GraphEventTimelineProps<Account, Transfer>['groupBy'] = (node) =>
  node.data?.bank
const sentAt: GraphEventTimelineProps<Account, Transfer>['edgeTime'] = (edge) =>
  edge.data && new Date(edge.data.sentAt)
const february: readonly [Date, Date] = [
  new Date('2026-02-01'),
  new Date('2026-03-01')
]
const german: GraphEventTimelineTexts = {
  timeline: 'Überweisungen im Lauf der Zeit',
  rows: 'Konten',
  events: 'Überweisungen',
  count: (events) => `${events} Überweisungen`,
  sort: 'Konten sortieren',
  sortFirst: 'Erste Überweisung',
  sortLast: 'Letzte Überweisung',
  sortName: 'Name',
  sortEvents: 'Meiste Überweisungen',
  zoomIn: 'Näher',
  zoomOut: 'Weiter weg',
  showAll: 'Alles zeigen',
  pin: (name) => `${name} oben halten`,
  start: 'Anfang',
  end: 'Ende',
  empty: 'Keine Überweisungen'
}
const WEEK = 7 * 24 * 60 * 60 * 1000
const mostFirst: GraphEventTimelineSort = 'events'

/** Rows by bank, a pinned row, and a graph that fades what is out of sight. */
export function TransfersByBank() {
  const [view, setView] = useState<View | null>(null)
  const [shown, setShown] = useState('')
  const timeline = useRef<GraphEventTimelineRef>(null)
  return (
    <>
      <div style={nextToEachOther}>
        <Graph graph={graph} onReady={setView} ariaLabel="Konten" />
        <GraphEventTimeline
          ref={timeline}
          view={view}
          edgeTime={sentAt}
          groupBy={byBank}
          defaultSort={mostFirst}
          defaultPinned={['Quick Cash']}
          defaultRange={february}
          fadeOutside
          labels={german}
          onRangeChange={(range) =>
            setShown(
              range
                .map((time) => new Date(time).toISOString().slice(0, 10))
                .join(' – ')
            )
          }
        />
      </div>
      <button
        type="button"
        onClick={() =>
          timeline.current?.setRange([
            new Date('2026-03-14T09:55'),
            new Date('2026-03-14T11:15')
          ])
        }
      >
        14. März
      </button>{' '}
      <button
        type="button"
        onClick={() => {
          const [start, end] = timeline.current?.getRange() ?? [0, 0]
          timeline.current?.setRange([start + WEEK, end + WEEK])
        }}
      >
        Eine Woche weiter
      </button>{' '}
      <button type="button" onClick={() => timeline.current?.showAll()}>
        Ganze Zeit
      </button>{' '}
      <output aria-label="Zeitraum">{shown}</output>
    </>
  )
}
