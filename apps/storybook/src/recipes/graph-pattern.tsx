import {
  createChainSearch,
  createRingSearch,
  createStarSearch,
  createTriangleSearch,
  findPatternInSlices
} from '@graphspotlight/analytics'
import {
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphHistory,
  GraphPatternFinder,
  type GraphPatternField,
  type GraphPatternFinderChange,
  type GraphPatternFinderProps,
  type GraphPatternFinderRef,
  type GraphPatternFinderTarget,
  type GraphPatternShape,
  type GraphRef,
  type GraphStyleRules
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useRef, useState } from 'react'

// An invented insurance: customer, address, bank account.
const customers = `
Ada Kern|Elm Street 4|Account 101
Ben Roth|Elm Street 4|Account 101
Cleo Maas|Mill Lane 12|Account 102
Dina Holt|Mill Lane 12|Account 103
Emil Brandt|Harbor Road 7|Account 104
Finn Lorenz|Harbor Road 7|Account 104
Gita Vogel|Station Square 1|Account 105
Hugo Arndt|Station Square 1|Account 106
Iris Neumann|Station Square 1|Account 107
Jon Peters|Oak Avenue 30|Account 108
Kaya Stein|Lake View 9|Account 108
Leo Franke|Lake View 9|Account 109
Mara Engel|Church Hill 2|Account 110
Nils Bauer|Church Hill 2|Account 110
Olga Seidel|Church Hill 2|Account 111
Paul Winter|Garden Row 15|Account 112
Rosa Haas|North Gate 3|Account 113
Sven Kuhn|North Gate 3|Account 114`

const rows = customers
  .trim()
  .split('\n')
  .map((row) => row.split('|') as [string, string, string])
interface Party {
  type: 'customer' | 'address' | 'account'
}
const kinds: Party['type'][] = ['customer', 'address', 'account']
const graph = {
  nodes: kinds.flatMap((type, column) =>
    [...new Set(rows.map((row) => row[column]!))].map((id) => ({
      id,
      label: id,
      data: { type } satisfies Party
    }))
  ),
  edges: rows.flatMap(([customer, address, account]) => [
    {
      id: `${customer} lives`,
      source: customer,
      target: address,
      data: { type: 'lives at' }
    },
    {
      id: `${customer} pays`,
      source: customer,
      target: account,
      data: { type: 'pays from' }
    }
  ])
}
const suspicious = {
  selectedNodeIds: ['Ada Kern', 'Ben Roth', 'Elm Street 4', 'Account 101']
}
const styleRules: GraphStyleRules<Party> = {
  nodes: [
    {
      id: 'address',
      when: ({ data }) => data?.type === 'address',
      appearance: {
        node: { shape: 'square', fill: '#f59f00', stroke: '#b35c00' }
      }
    },
    {
      id: 'account',
      when: ({ data }) => data?.type === 'account',
      appearance: {
        node: { shape: 'diamond', fill: '#0ca678', stroke: '#087f5b' }
      }
    }
  ]
}

/** Two people who share an address and an account. Where else? */
export function SharedDetails() {
  return (
    <Graph
      graph={graph}
      styleRules={styleRules}
      defaultSelection={suspicious}
      ariaLabel="Customers"
      style={{ width: '100%', height: 620 }}
    >
      <GraphPatternFinder find={findPatternInSlices} defaultOpen />
      <GraphHistory position="bottom-right" />
      <GraphControls />
    </Graph>
  )
}

interface Account {
  country: string
}
interface Transfer {
  amount: number
}
// Invented transfers: from, to, amount.
const transfers = `
A1>A2 900, A2>A3 880, A3>A4 860, A4>A1 840, A2>B1 50
B1>B2 120, B1>B3 80, B1>B4 95, B1>B5 40, B5>C1 700
C1>C2 690, C2>C3 680, C3>C4 670, C4>D1 660
D1>D2 30, D2>D3 45, D3>D1 20, D3>E1 300
E1>E2 290, E2>E3 280, E3>E1 270, E2>F1 15
F1>F2 10, F1>F3 25, F1>F4 35`
const steps = [...transfers.matchAll(/(\w+)>(\w+) (\d+)/g)]
const abroad = ['A3', 'C2', 'C3', 'E2', 'F4']
const money = {
  nodes: [...new Set(steps.flatMap(([, from, to]) => [from!, to!]))].map(
    (id) => ({
      id,
      label: id,
      data: { country: abroad.includes(id) ? 'CH' : 'DE' } satisfies Account
    })
  ),
  edges: steps.map(([, source, target, amount]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    data: { amount: Number(amount) } satisfies Transfer
  }))
}
// Keep the lists outside the component.
const shapes = [
  createTriangleSearch(),
  createStarSearch(),
  createRingSearch(),
  createChainSearch()
]

/** Shapes need no selection. */
export function MoneyShapes() {
  const finder = useRef<GraphPatternFinderRef>(null)
  return (
    <Graph
      graph={money}
      ariaLabel="Transfers"
      style={{ width: '100%', height: 560 }}
    >
      <GraphPatternFinder
        ref={finder}
        find={findPatternInSlices}
        shapes={shapes}
        position="top-right"
      />
      <GraphContextMenu<Account, Transfer>
        items={(target) =>
          target.type === 'edge'
            ? [
                {
                  label: 'Find more like this',
                  onSelect: () =>
                    finder.current?.open({
                      nodeIds: [target.edge.source, target.edge.target]
                    })
                }
              ]
            : []
        }
      />
    </Graph>
  )
}

const fields: GraphPatternField<Account, Transfer>[] = [
  {
    id: 'country',
    label: 'Land',
    nodeValue: ({ data }) => data?.country,
    formatValue: (code) => (code === 'CH' ? 'Schweiz' : 'Deutschland')
  },
  {
    id: 'size',
    label: 'Größe der Zahlung',
    edgeValue: ({ data }) => ((data?.amount ?? 0) > 500 ? 'groß' : 'klein')
  }
]
/** Any function can search, also one that asks a server. */
const busiest: GraphPatternShape<Account, Transfer> = {
  id: 'largest',
  label: 'Größte Zahlung',
  meaning: 'Die Zahlung mit dem höchsten Betrag.',
  run: ({ edges }) => {
    const [largest] = [...edges].sort(
      (a, b) => (b.data?.amount ?? 0) - (a.data?.amount ?? 0)
    )
    return {
      matches: largest
        ? [
            {
              nodeIds: [largest.source, largest.target],
              edgeIds: [largest.id]
            }
          ]
        : [],
      status: 'complete'
    }
  }
}
const germanShapes: GraphPatternShape<Account, Transfer>[] = [
  createRingSearch({
    directed: true,
    label: 'Kreise',
    meaning: 'Geld, das zum ersten Konto zurückkommt.'
  }),
  createChainSearch({ minNodes: 5, label: 'Ketten', meaning: 'Lange Wege.' }),
  busiest
]
const labels: GraphPatternFinderProps['labels'] = {
  title: 'Muster suchen',
  more: 'Mehr davon finden',
  choose: 'Wähle zuerst zwei oder mehr verbundene Konten.',
  apart: 'Die gewählten Konten sind nicht verbunden.',
  tooMany: (most) => `Wähle höchstens ${most} Konten.`,
  shapes: 'Oder eine Form suchen',
  same: 'Überall gleich',
  edgeField: (field) => `Zahlung: ${field}`,
  direction: 'Richtung der Zahlung',
  searching: 'Sucht …',
  failed: 'Die Suche ist fehlgeschlagen.',
  found: (count, isMore, isAll) =>
    count === 0
      ? 'Nichts gefunden.'
      : `${isAll ? '' : 'Mindestens '}${count} ${isMore ? 'weitere ' : ''}${count === 1 ? 'Stelle' : 'Stellen'}`,
  position: (position, count) => `Stelle ${position} von ${count}`,
  all: (count) => `Alle ${count} Stellen zeigen`,
  previous: 'Vorige Stelle',
  next: 'Nächste Stelle',
  close: 'Schließen'
}
const groups = [
  { id: 'E', label: 'Bank E', nodeIds: ['E1', 'E2', 'E3'] },
  { id: 'F', label: 'Bank F', nodeIds: ['F1', 'F2', 'F3', 'F4'] }
]
const closed = ['E']
const chain: GraphPatternFinderTarget = { nodeIds: ['C1', 'C2', 'C3'] }

/** With your own fields and buttons, and a closed group. */
export function FindInGerman() {
  const [view, setView] = useState<GraphRef<Account, Transfer> | null>(null)
  const [change, setChange] = useState<GraphPatternFinderChange | null>(null)
  const finder = useRef<GraphPatternFinderRef>(null)
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <GraphPatternFinder<Account, Transfer>
          ref={finder}
          view={view}
          find={findPatternInSlices}
          shapes={germanShapes}
          fields={fields}
          defaultFields={['size']}
          maxMatches={50}
          fitToView={false}
          openGroups
          labels={labels}
          onMatchChange={setChange}
          className="finder"
          style={{ marginBottom: 8 }}
        />
        <button type="button" onClick={() => finder.current?.open(chain)}>
          Große Zahlungen in Folge
        </button>
        <button
          type="button"
          onClick={() => finder.current?.open({ shapeId: 'rings' })}
        >
          Geld im Kreis
        </button>
        <button type="button" onClick={() => finder.current?.close()}>
          Suche beenden
        </button>
        <output aria-label="Gefunden">
          {change
            ? `${change.shapeId ?? change.nodeIds?.join(', ')}: ${change.matches.length}, ${change.status}, ${change.index ?? 'alle'}`
            : 'keine Suche'}
        </output>
      </div>
      <Graph
        graph={money}
        groups={groups}
        defaultCollapsedGroupIds={closed}
        onReady={setView}
        ariaLabel="Überweisungen"
        style={{ width: '100%', height: 560 }}
      />
    </>
  )
}

const { theme } = createFjordTheme('dark')
/** On a narrow graph, the places stay visible above the panel. */
export function FindOnPhone() {
  return (
    <Graph
      graph={money}
      theme={theme}
      ariaLabel="Transfers on a phone"
      style={{ width: 360, maxWidth: '100%', height: 560 }}
    >
      <GraphPatternFinder find={findPatternInSlices} shapes={shapes} />
    </Graph>
  )
}
