import type { GraphEdge, GraphId } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphDetails,
  GraphHistory,
  GraphMergedEdges,
  type GraphMenuTarget,
  type GraphMergedEdge,
  type GraphMergedEdgesProps,
  type GraphMergedEdgesRef,
  type GraphMergeMenuTexts,
  type GraphRef,
  type GraphSelectField,
  type GraphDownloadMenuOptions,
  type GraphDownloadMenuTexts,
  type GraphSelectMenuOptions,
  type GraphSelectMenuTexts
} from '@graphspotlight/react'
import { useRef, useState } from 'react'

interface Account {
  kind: 'Person' | 'Company'
  country: string
}
interface Payment {
  kind: 'Card' | 'Transfer'
  amount: number
}

// Invented accounts: name, kind, country.
const accounts = `
Nora|Person|Norway
Mill Ltd|Company|Norway
Ocean Bank|Company|Malta
Joel|Person|Malta
Kite Travel|Company|Norway
Ada|Person|Norway
Pine Shop|Company|Malta
Harbor Inc|Company|Norway`

// From, to, how many payments, the usual amount.
const payments = `
Nora|Mill Ltd|26|120
Mill Ltd|Ocean Bank|38|900
Ocean Bank|Joel|3|15000
Joel|Kite Travel|14|300
Kite Travel|Mill Ltd|8|700
Mill Ltd|Kite Travel|5|650
Ocean Bank|Ada|18|80
Ada|Pine Shop|1|60
Pine Shop|Harbor Inc|9|2400
Harbor Inc|Ocean Bank|22|500
Nora|Ada|1|40`

const read = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((row) => row.split('|') as [string, string, string, string])
const graph = {
  nodes: read(accounts).map(([id, kind, country]) => ({
    id,
    label: id,
    data: { kind, country } as Account
  })),
  edges: read(payments).flatMap(([source, target, count, usual]) =>
    Array.from({ length: Number(count) }, (_, index) => ({
      id: `${source} to ${target} ${index + 1}`,
      source,
      target,
      label: 'Payment',
      data: {
        kind: index % 4 === 0 ? 'Card' : 'Transfer',
        amount: Number(usual) + index * 5
      } satisfies Payment
    }))
  )
}

type Lines = GraphMergedEdgesProps<Account, Payment>
const kindOf = ({ data }: GraphEdge<Payment>) => data?.kind
const amountOf = ({ data }: GraphEdge<Payment>) => data?.amount
const sum = ({ amount }: GraphMergedEdge<Payment>) =>
  `€ ${amount.toLocaleString('en')}`

const menu = (
  target: GraphMenuTarget<Account, Payment>,
  engine: GraphEngine<Account, Payment>
) => [
  ...getMergeMenuItems(engine, target),
  'separator' as const,
  ...getSelectMenuItems(engine, target),
  ...getDownloadMenuItems(engine, target, { fileName: 'payments' })
]

export function MergedPayments() {
  const [isMerged, setMerged] = useState(true)
  const [byKind, setByKind] = useState(false)
  const [bySum, setBySum] = useState(false)
  const [bothWays, setBothWays] = useState(false)
  const options: Lines = {
    by: byKind ? kindOf : undefined,
    bothWays,
    ...(bySum && { amount: amountOf, label: sum })
  }
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={isMerged}
          onChange={() => setMerged(!isMerged)}
        />{' '}
        Merge edges
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={byKind}
          onChange={() => setByKind(!byKind)}
        />{' '}
        One line for each kind
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={bySum}
          onChange={() => setBySum(!bySum)}
        />{' '}
        Show the sum
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={bothWays}
          onChange={() => setBothWays(!bothWays)}
        />{' '}
        One line for both directions
      </label>
      <Graph
        graph={graph}
        interactive={{ regionSelection: {} }}
        ariaLabel="Payments"
        style={{ width: '100%', height: 560, marginTop: 8 }}
      >
        {isMerged && <GraphMergedEdges<Account, Payment> {...options} />}
        <GraphDetails />
        <GraphContextMenu items={menu} />
        <GraphHistory />
        <GraphControls />
      </Graph>
    </>
  )
}

const lineTexts: GraphMergeMenuTexts = {
  open: (count) => `${count} Zahlungen zeigen`,
  close: 'Als eine Linie zeigen',
  closeAll: 'Alle zusammenfassen'
}
const selectTexts: GraphSelectMenuTexts = {
  similar: (count, field, value) =>
    value === null
      ? `Alle ${count} mit gleichem Wert auswählen: ${field}`
      : `Alle ${count} auswählen: ${field} ${value}`,
  neighbors: 'Mit Nachbarn auswählen',
  all: 'Alles auswählen',
  invert: 'Auswahl umkehren'
}
const downloadTexts: GraphDownloadMenuTexts = {
  png: 'Als PNG speichern',
  svg: 'Als SVG speichern',
  pdf: 'Als PDF speichern'
}
const downloadOptions: GraphDownloadMenuOptions = {
  fileName: 'zahlungen',
  labels: downloadTexts
}
const fields: GraphSelectField<Account, Payment>[] = [
  { label: 'Land', nodeValue: ({ data }) => data?.country },
  { label: 'Art', nodeValue: ({ data }) => data?.kind, edgeValue: kindOf }
]
const selectOptions: GraphSelectMenuOptions<Account, Payment> = {
  fields,
  labels: selectTexts
}

/** The data of a line shows in the details and works in style rules. */
const describe = ({ edges }: GraphMergedEdge<Payment>): Payment => ({
  kind: edges.some((edge) => kindOf(edge) === 'Card') ? 'Card' : 'Transfer',
  amount: edges.reduce((total, edge) => total + (amountOf(edge) ?? 0), 0)
})
/** Names the open lines. */
const nameOpen = ({ id, isOpen, edges }: GraphMergedEdge) =>
  isOpen ? [`${edges[0]!.source} (${id})`] : []

/** The app remembers what is open, and buttons outside open and close it. */
export function PaymentsInGerman() {
  const lines = useRef<GraphMergedEdgesRef>(null)
  const [view, setView] = useState<GraphRef<Account, Payment> | null>(null)
  const [opened, setOpened] = useState<readonly GraphId[]>([])
  return (
    <>
      <button onClick={() => lines.current?.open('Nora to Mill Ltd 1')}>
        Zahlungen von Nora zeigen
      </button>{' '}
      <button
        onClick={() =>
          lines.current?.getOpened().forEach((id) => lines.current?.close(id))
        }
      >
        Zusammenfassen
      </button>{' '}
      <output
        aria-label="Offene Linien"
        title={[
          ...(view?.getEngine()?.viewSnapshot().mergedEdges?.values() ?? [])
        ]
          .flatMap(nameOpen)
          .join(', ')}
      >
        {opened.length}
      </output>
      <Graph
        graph={graph}
        ariaLabel="Zahlungen"
        onReady={setView}
        style={{ width: '100%', height: 480, marginTop: 8 }}
      >
        <GraphDetails
          labels={{ connections: 'Verbunden mit', edges: 'Zahlungen' }}
        />
        <GraphContextMenu<Account, Payment>
          items={(target, engine) => [
            ...getMergeMenuItems(engine, target, lineTexts),
            ...getSelectMenuItems(engine, target, selectOptions),
            ...getDownloadMenuItems(engine, target, downloadOptions)
          ]}
        />
      </Graph>
      {/* Outside the graph, it needs the view. */}
      <GraphMergedEdges
        ref={lines}
        view={view}
        label={({ edges }: GraphMergedEdge<Payment>) =>
          edges.length === 1 ? '1 Zahlung' : `${edges.length} Zahlungen`
        }
        data={describe}
        defaultOpened={opened}
        onOpenedChange={setOpened}
      />
    </>
  )
}
