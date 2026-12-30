import { parseRawGraphJson, type RawGraph } from '@graphspotlight/core'
import { parseCsvGraph, parseCsvTable } from '@graphspotlight/adapter-csv'

export interface ServiceData {
  service?: string
  location?: { longitude?: number; latitude?: number }
}
export const catalog: RawGraph<ServiceData> = {
  nodes: [
    {
      id: 0,
      label: 'Berlin gateway',
      position: { x: 0, y: 0 },
      data: {
        service: 'Public API entry',
        location: { longitude: 13.405, latitude: 52.52 }
      }
    },
    {
      id: '',
      label: 'Paris API',
      position: { x: -180, y: 110 },
      data: {
        service: 'Catalog requests',
        location: { longitude: 2.3522, latitude: 48.8566 }
      }
    },
    {
      id: 'ams',
      label: 'Amsterdam cache',
      position: { x: 0, y: 150 },
      data: {
        service: 'Response cache',
        location: { longitude: 4.9041, latitude: 52.3676 }
      }
    },
    {
      id: 'lon',
      label: 'London worker',
      position: { x: 180, y: 110 },
      data: {
        service: 'Background jobs',
        location: { longitude: -0.1276, latitude: 51.5072 }
      }
    },
    {
      id: 'missing',
      label: 'Unlocated queue',
      position: { x: -180, y: -130 },
      data: { service: 'Location not supplied' }
    },
    {
      id: 'invalid',
      label: 'Invalid registry',
      position: { x: 0, y: -150 },
      data: { location: { longitude: 12, latitude: 91 } }
    },
    {
      id: 'polar',
      label: 'Polar archive',
      position: { x: 180, y: -130 },
      data: { location: { longitude: 0, latitude: 90 } }
    }
  ],
  edges: [
    {
      id: 'berlin-paris',
      source: 0,
      target: '',
      label: 'Forwards catalog requests',
      directed: true
    },
    {
      id: 'berlin-cache',
      source: 0,
      target: 'ams',
      label: 'Reads cached responses',
      directed: true
    },
    {
      id: 'berlin-worker',
      source: 0,
      target: 'lon',
      label: 'Dispatches background jobs',
      directed: true
    },
    {
      id: 'berlin-queue',
      source: 0,
      target: 'missing',
      label: 'Publishes queued work',
      directed: true
    }
  ]
}
/** Offices of a fictional company for the Storybook frame: a head office, five regional offices and their branches. */
const offices: [string, [number, number], string?][] = [
  ['Frankfurt', [8.68, 50.11]],
  ['Amsterdam', [4.9, 52.37], 'Frankfurt'],
  ['Cologne', [6.96, 50.94], 'Frankfurt'],
  ['Paris', [2.35, 48.86], 'Frankfurt'],
  ['Munich', [11.58, 48.14], 'Frankfurt'],
  ['Berlin', [13.4, 52.52], 'Frankfurt'],
  ['Rotterdam', [4.48, 51.92], 'Amsterdam'],
  ['Utrecht', [5.12, 52.09], 'Amsterdam'],
  ['Düsseldorf', [6.78, 51.23], 'Cologne'],
  ['Bonn', [7.1, 50.73], 'Cologne'],
  ['London', [-0.13, 51.51], 'Paris'],
  ['Lyon', [4.84, 45.76], 'Paris'],
  ['Zurich', [8.54, 47.38], 'Munich'],
  ['Milan', [9.19, 45.46], 'Munich'],
  ['Hamburg', [9.99, 53.55], 'Berlin'],
  ['Prague', [14.42, 50.09], 'Berlin']
]
export const officeNetwork: RawGraph<ServiceData> = {
  // Without the map the offices form a tree: head office, regions, branches.
  nodes: offices.map(([label, [longitude, latitude], parent], index) => ({
    id: label,
    label,
    position: !parent
      ? { x: 0, y: -150 }
      : parent === 'Frankfurt'
        ? { x: (index - 3) * 130, y: -20 }
        : { x: (index - 10.5) * 65, y: index % 2 ? 160 : 110 },
    data: { service: 'Office', location: { longitude, latitude } }
  })),
  edges: offices.flatMap(([label, , parent]) =>
    parent ? [{ id: `${parent}-${label}`, source: parent, target: label }] : []
  )
}
export function nestedLocation(node: { data?: ServiceData }) {
  return node.data?.location
}
export function admitJson(text: string): RawGraph<ServiceData> {
  if (text.length > 100_000)
    throw Error('JSON exceeds the example 100,000 character budget.')
  const graph = parseRawGraphJson<ServiceData>(text)
  if (graph.nodes.length > 200 || (graph.edges?.length ?? 0) > 500)
    throw Error('Example budget: 200 nodes and 500 relationships.')
  return graph
}
export const csvNodes =
  'id,title,longitude,latitude\n001,Own Berlin,13.405,52.52\n002,Own Paris,2.3522,48.8566\n003,Own unlocated,,\n004,Own polar,0,90\n005,Own invalid,12,91'
export const csvEdges =
  'id,from,to,title\nown-link,001,002,Own dependency\nmissing-link,001,003,Own queue'
/** Fixed explicit mapping: never infer axes or convert unrelated CSV strings. */
export function admitCsv(nodes: string, edges: string): RawGraph<ServiceData> {
  const budget = {
    maxCharacters: 100_000,
    maxRows: 200,
    maxColumns: 32,
    maxIssues: 8
  }
  const parsed = parseCsvGraph(
    {
      nodes: { text: nodes, columns: { id: 'id', label: 'title' } },
      edges: {
        text: edges,
        columns: { id: 'id', source: 'from', target: 'to', label: 'title' }
      }
    },
    budget
  )
  if (!parsed.ok)
    throw Error(
      parsed.issues
        .map(
          (issue) =>
            `${issue.table ?? 'graph'} line ${issue.line ?? '?'}: ${issue.message}`
        )
        .join('\n')
    )
  const table = parseCsvTable(nodes, budget)
  if (!table.ok) throw Error('Node table unavailable.')
  for (const field of ['longitude', 'latitude'])
    if (!table.table.columns.includes(field))
      throw Error(`Missing mapped coordinate column: ${field}.`)
  const converted: RawGraph<ServiceData> = {
    ...parsed.graph,
    nodes: parsed.graph.nodes.map((node, index) => {
      const location: NonNullable<ServiceData['location']> = {}
      for (const field of ['longitude', 'latitude'] as const) {
        const cell = node.data?.[field]?.trim() ?? ''
        if (!cell) continue
        // Decimal degrees only: Number(''), hexadecimal and Infinity are not coordinates.
        if (
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell) ||
          !Number.isFinite(Number(cell))
        )
          throw Error(
            `nodes line ${table.table.rows[index].line}, ${field}: expected finite decimal degrees.`
          )
        location[field] = Number(cell)
      }
      return {
        ...node,
        data: { ...node.data, service: node.label?.toString(), location }
      }
    })
  }
  return admitJson(JSON.stringify(converted))
}
export const ownJson = JSON.stringify(
  {
    nodes: [
      {
        id: 0,
        label: 'Own Berlin',
        data: { location: { longitude: 13.405, latitude: 52.52 } },
        position: { x: -90, y: 0 }
      },
      {
        id: '',
        label: 'Own Paris',
        data: { location: { longitude: 2.3522, latitude: 48.8566 } },
        position: { x: 90, y: 0 }
      },
      { id: 'unlocated', label: 'Own unlocated' }
    ],
    edges: [{ id: 'own-link', source: 0, target: '', label: 'Own dependency' }]
  },
  null,
  2
)
