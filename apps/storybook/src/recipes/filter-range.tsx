import {
  Graph,
  GraphControls,
  GraphFilter,
  type GraphFilterFacet,
  type GraphFilterProps,
  type GraphFilterRange,
  type GraphFilterRanges
} from '@graphspotlight/react'
import { useState } from 'react'

interface Account {
  country: string
}
interface Transfer {
  amount: number
  day: Date
}

// Invented accounts and transfers. The numbers only look random.
const countries = ['Austria', 'Italy', 'Portugal', 'Sweden']
const names = 'Alder Birch Cedar Dogwood Elm Fir Ginkgo Hazel Ivy Juniper'
  .split(' ')
  .flatMap((tree) => ['Bakery', 'Books', 'Bikes'].map((shop) => [tree, shop]))
  .map((words) => words.join(' '))
const graph = {
  nodes: names.map((id, index) => ({
    id,
    label: id,
    data: { country: countries[(index * 7) % 4]! } satisfies Account
  })),
  edges: Array.from({ length: 58 }, (_, index) => {
    const from = (index * 11) % 30
    const to = (from + 1 + ((index * index) % 7)) % 30
    return {
      id: `transfer-${index + 1}`,
      source: names[from]!,
      target: names[to]!,
      directed: true,
      data: {
        // Two shares together make middle amounts more common.
        amount: 20 + (((index * 577) % 97) + ((index * 31) % 89)) * 5,
        day: new Date(2026, 0, 1 + ((index * 53) % 180))
      } satisfies Transfer
    }
  })
}

const euros = new Intl.NumberFormat('en', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0
})
// Keep the list outside the component.
const facets: GraphFilterFacet<Account, Transfer>[] = [
  {
    label: 'Amount',
    range: true,
    edgeValue: ({ data }) => data?.amount,
    formatValue: (value) => euros.format(Number(value))
  },
  { label: 'Day', range: true, edgeValue: ({ data }) => data?.day },
  { label: 'Country', nodeValue: ({ data }) => data?.country }
]

export function Transfers() {
  const [others, setOthers] = useState<'hide' | 'fade'>('hide')
  const [hideUnconnected, setHideUnconnected] = useState(true)
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Transfers"
        style={{ width: '100%', height: 640 }}
      >
        <GraphFilter
          facets={facets}
          others={others}
          hideUnconnected={hideUnconnected}
          defaultOpen
        />
        <GraphControls />
      </Graph>
      <label>
        <input
          type="checkbox"
          checked={others === 'fade'}
          onChange={({ target }) => setOthers(target.checked ? 'fade' : 'hide')}
        />{' '}
        Fade the rest
      </label>{' '}
      <label>
        <input
          type="checkbox"
          checked={hideUnconnected}
          onChange={({ target }) => setHideUnconnected(target.checked)}
        />{' '}
        Without lonely accounts
      </label>
    </>
  )
}

const above500: GraphFilterRange = [500, null]
/** It starts with the large transfers, in another language. */
const german: GraphFilterProps<Account, Transfer> = {
  facets: [
    {
      id: 'amount',
      label: 'Betrag',
      range: true,
      edgeValue: ({ data }) => data?.amount
    }
  ],
  defaultRanges: { amount: above500 },
  labels: {
    filter: 'Filtern',
    from: 'Von',
    to: 'Bis',
    ranges: (count) => (count === 1 ? '1 Bereich' : `${count} Bereiche`)
  }
}

export function LargeTransfers() {
  const [ranges, setRanges] = useState<GraphFilterRanges>({ amount: above500 })
  const [from, to] = ranges.amount ?? [null, null]
  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Überweisungen"
        style={{ width: '100%', height: 360 }}
      >
        <GraphFilter {...german} onRangesChange={setRanges} />
      </Graph>
      <output>
        {from === null && to === null
          ? 'Alle Überweisungen'
          : `Von ${from ?? 'Anfang'} bis ${to ?? 'Ende'}`}
      </output>
    </>
  )
}
