import {
  Graph,
  GraphControls,
  GraphFilter,
  GraphTable,
  type GraphFilterFacet,
  type GraphRef,
  type GraphTableEdgeColumn,
  type GraphTableNodeColumn,
  type GraphTableSort
} from '@graphspotlight/react'
import { useState } from 'react'

interface Supplier {
  country: string
  staff: number
  since: Date
  goods: string[]
}
interface Delivery {
  tons: number
}

// Invented suppliers of a bicycle maker.
const suppliers: readonly [
  name: string,
  country: string,
  staff: number,
  since: string,
  goods: string[]
][] = [
  ['Radwerk', 'Germany', 420, '2009-03-01', ['bicycles']],
  ['Alu North', 'Norway', 1300, '2012-06-15', ['aluminum']],
  ['Tube & Co', 'Italy', 85, '2015-01-10', ['frames', 'forks']],
  ['Gearhaus', 'Germany', 640, '2010-09-01', ['gears', 'chains']],
  ['Kettler Chains', 'Austria', 54, '2018-04-20', ['chains']],
  ['Rubber Way', 'Portugal', 210, '2011-11-05', ['tires']],
  ['Spoke Studio', 'Italy', 32, '2020-02-01', ['wheels']],
  ['Brake Bros', 'Spain', 140, '2016-08-12', ['brakes']],
  ['Cork Hands', 'Portugal', 18, '2021-05-30', ['grips']],
  ['Leather Line', 'Italy', 27, '2019-10-08', ['saddles', 'grips']],
  ['Paint Port', 'Spain', 95, '2013-07-22', ['paint']],
  ['Box Folk', 'Germany', 60, '2017-03-14', ['packaging']]
]
const deliveries: readonly [from: string, to: string, tons: number][] = [
  ['Alu North', 'Tube & Co', 48],
  ['Alu North', 'Gearhaus', 22],
  ['Alu North', 'Spoke Studio', 9],
  ['Tube & Co', 'Radwerk', 40],
  ['Gearhaus', 'Radwerk', 17],
  ['Kettler Chains', 'Gearhaus', 6],
  ['Rubber Way', 'Spoke Studio', 12],
  ['Spoke Studio', 'Radwerk', 20],
  ['Brake Bros', 'Radwerk', 5],
  ['Cork Hands', 'Radwerk', 1],
  ['Leather Line', 'Radwerk', 2],
  ['Paint Port', 'Tube & Co', 3],
  ['Box Folk', 'Radwerk', 7]
]
const graph = {
  nodes: suppliers.map(([name, country, staff, since, goods]) => ({
    id: name,
    label: name,
    data: { country, staff, since: new Date(since), goods }
  })),
  edges: deliveries.map(([source, target, tons]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    directed: true,
    data: { tons }
  }))
}
const facets: GraphFilterFacet<Supplier, Delivery>[] = [
  { label: 'Country', nodeValue: (node) => node.data?.country }
]

/** The columns come from the data. */
export function SuppliersWithTable() {
  const [view, setView] = useState<GraphRef<Supplier, Delivery> | null>(null)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
        gridAutoRows: 460,
        gap: 12
      }}
    >
      <Graph graph={graph} onReady={setView} ariaLabel="Suppliers">
        <GraphFilter facets={facets} />
        <GraphControls />
      </Graph>
      <GraphTable view={view} className="suppliers" />
    </div>
  )
}

// Defined once, because new columns read all rows again.
const nodeColumns: GraphTableNodeColumn<Supplier>[] = [
  { label: 'Lieferant', value: (node) => node.label, width: 160 },
  { label: 'Land', value: (node) => node.data?.country },
  {
    id: 'staff',
    label: 'Mitarbeitende',
    value: (node) => node.data?.staff,
    text: (node) => (node.data?.staff ?? 0).toLocaleString('de')
  }
]
const edgeColumns: GraphTableEdgeColumn<Supplier, Delivery>[] = [
  { label: 'Von', value: (_edge, source) => source.label },
  { label: 'Nach', value: (_edge, _source, target) => target.label },
  {
    id: 'tons',
    label: 'Menge',
    width: 120,
    value: (edge) => edge.data?.tons,
    text: (edge) => `${edge.data?.tons ?? 0} t`
  }
]
const largestFirst: GraphTableSort = { column: 'tons', direction: 'descending' }
const german = {
  nodes: 'Lieferanten',
  edges: 'Lieferungen',
  count: (shown: number, total: number) =>
    shown === total ? `${shown}` : `${shown} von ${total}`,
  show: 'Im Graphen zeigen',
  copy: 'Kopieren',
  save: 'Als CSV speichern',
  copied: (rows: number) => `${rows} Zeilen kopiert`,
  notCopied: 'Der Browser hat das Kopieren nicht erlaubt.',
  selectAll: 'Alle auswählen',
  select: 'Auswählen',
  empty: 'Nichts zu sehen'
}
const countries = [...new Set(suppliers.map(([, country]) => country))].map(
  (country) => ({
    id: country,
    label: country,
    nodeIds: suppliers.flatMap(([name, own]) => (own === country ? [name] : []))
  })
)
const closed = ['Italy']

/** Your own columns, below a graph with a closed group. */
export function DeliveriesInGerman() {
  const [view, setView] = useState<GraphRef<Supplier, Delivery> | null>(null)
  return (
    <>
      <Graph
        graph={graph}
        groups={countries}
        defaultCollapsedGroupIds={closed}
        onReady={setView}
        ariaLabel="Lieferungen nach Radwerk"
        style={{ height: 400 }}
      />
      <GraphTable
        view={view}
        nodeColumns={nodeColumns}
        edgeColumns={edgeColumns}
        defaultItems="edges"
        defaultSort={largestFirst}
        openGroups
        zoom={0.8}
        fileName="lieferungen.csv"
        labels={german}
        style={{ height: 300, marginTop: 12 }}
      />
    </>
  )
}
