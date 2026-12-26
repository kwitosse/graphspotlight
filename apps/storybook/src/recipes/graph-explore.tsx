import {
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphDetails,
  GraphFilter,
  GraphSearch,
  type GraphFilterFacet,
  type GraphMenuTarget
} from '@graphspotlight/react'
import { useState } from 'react'

interface Service {
  team: string
  language: string
  requestsPerMinute: number
  onCall?: string
}
interface Call {
  protocol: string
}

// An invented shop: name, team, language, requests per minute, person on call.
const services = `
Web shop|Storefront|TypeScript|5200|Mira
Mobile app|Storefront|Kotlin|3900|Mira
Gateway|Platform|Go|9100|Jonas
Accounts|Platform|Go|1800|Jonas
Notifications|Platform|TypeScript|640|
Catalog|Storefront|TypeScript|4300|Aylin
Search index|Storefront|Rust|2700|Aylin
Cart|Checkout|TypeScript|1500|Chidi
Orders|Checkout|Kotlin|880|Chidi
Payments|Checkout|Kotlin|860|Léa
Invoices|Checkout|Python|210|Léa
Stock|Logistics|Go|1200|Tomás
Shipping|Logistics|Python|430|Tomás
Returns|Logistics|Python|60|
Reports|Data|Python|25|Sana
Event log|Data|Rust|7400|Sana`

// Who calls whom, and how.
const calls = `
Web shop>Gateway|HTTP
Mobile app>Gateway|HTTP
Gateway>Accounts|gRPC
Gateway>Catalog|gRPC
Gateway>Cart|gRPC
Gateway>Orders|gRPC
Catalog>Search index|HTTP
Catalog>Stock|gRPC
Cart>Stock|gRPC
Orders>Payments|gRPC
Orders>Event log|Events
Payments>Invoices|HTTP
Payments>Event log|Events
Event log>Notifications|Events
Event log>Shipping|Events
Event log>Reports|Events
Shipping>Stock|gRPC
Returns>Orders|HTTP
Returns>Stock|gRPC`

const rows = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((row) => row.split('|'))

const graph = {
  nodes: rows(services).map(([id, team, language, requests, onCall]) => ({
    id: id!,
    label: id!,
    data: {
      team: team!,
      language: language!,
      requestsPerMinute: Number(requests),
      onCall: onCall || undefined
    } satisfies Service
  })),
  edges: rows(calls).map(([id, protocol]) => {
    const [source, target] = id!.split('>')
    return {
      id: id!,
      source: source!,
      target: target!,
      data: { protocol: protocol! } satisfies Call
    }
  })
}

const facets: GraphFilterFacet<Service, Call>[] = [
  { label: 'Team', nodeValue: ({ data }) => data?.team },
  { label: 'Protocol', edgeValue: ({ data }) => data?.protocol }
]

export function ExploreServices() {
  const [note, setNote] = useState('')

  const menu = (target: GraphMenuTarget<Service, Call>) => {
    if (target.type !== 'node') return []
    const { label, data } = target.node
    return [
      {
        label: 'Copy name',
        onSelect: () => {
          void navigator.clipboard?.writeText(label!)
          setNote(`Copied ${label}`)
        }
      },
      'separator' as const,
      {
        label: data?.onCall ? `Call ${data.onCall}` : 'Nobody on call',
        disabled: !data?.onCall,
        onSelect: () => setNote(`Calling ${data!.onCall} about ${label}`)
      }
    ]
  }

  return (
    <>
      <Graph
        graph={graph}
        ariaLabel="Services of a shop"
        style={{ width: '100%', height: 640 }}
      >
        <GraphSearch />
        <GraphFilter facets={facets} />
        <GraphDetails />
        <GraphContextMenu items={menu} />
        <GraphControls />
      </Graph>
      <output>{note}</output>
    </>
  )
}
