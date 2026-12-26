import { useMemo, useState } from 'react'
import { serializeCsvGraph } from '@graphspotlight/adapter-csv'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

type Region = 'Asia' | 'Europe' | 'America'
// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches
const company = (id: string, region: Region, x: number, y: number) => ({
  id,
  label: id,
  data: { region },
  position: tall ? { x: y, y: x } : { x, y }
})
const suppliers = {
  nodes: [
    company('Osaka Chips', 'Asia', -320, -130),
    company('Seoul Screens', 'Asia', -340, 10),
    company('Hanoi Cables', 'Asia', -300, 150),
    company('Taipei Boards', 'Asia', -130, -60),
    company('Turin Motors', 'Europe', -60, 120),
    company('Prague Assembly', 'Europe', 60, 0),
    company('Hamburg Depot', 'Europe', 210, -110),
    company('Lyon Shop', 'Europe', 200, 130),
    company('Boston Depot', 'America', 370, -40),
    company('Austin Shop', 'America', 370, 110)
  ],
  edges: [
    ['Osaka Chips', 'Taipei Boards'],
    ['Seoul Screens', 'Taipei Boards'],
    ['Hanoi Cables', 'Turin Motors'],
    ['Taipei Boards', 'Prague Assembly'],
    ['Turin Motors', 'Prague Assembly'],
    ['Prague Assembly', 'Hamburg Depot'],
    ['Prague Assembly', 'Lyon Shop'],
    ['Hamburg Depot', 'Boston Depot'],
    ['Boston Depot', 'Austin Shop']
  ].map(([source, target]) => ({ id: source + target, source, target }))
}
const tones = { Asia: 'teal', Europe: 'blue', America: 'amber' } as const
const regions = [
  { value: 'World', label: 'Everything' },
  { value: 'Asia', label: 'Asia' },
  { value: 'Europe', label: 'Europe' }
]

export function DownloadCsv() {
  const look = useLook()
  const [region, setRegion] = useState('World')
  const graph = useMemo(() => {
    const nodes = suppliers.nodes.filter(
      ({ data }) => region === 'World' || data.region === region
    )
    const ids = new Set(nodes.map(({ id }) => id))
    const edges = suppliers.edges.filter(
      ({ source, target }) => ids.has(source) && ids.has(target)
    )
    return { nodes, edges }
  }, [region])
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(tones).map(([name, tone]) => ({
        id: name,
        when: ({ data }: { data?: { region: Region } }) =>
          data?.region === name,
        appearance: { node: look.tones[tone] }
      }))
    }),
    [look]
  )

  // Two tables: one row per company and one row per delivery.
  const csv = serializeCsvGraph(graph, {
    spreadsheetSafe: true,
    nodeFields: ['region']
  })
  const download = (text: string) =>
    'data:text/csv;charset=utf-8,' + encodeURIComponent(text)

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Show"
          options={regions}
          value={region}
          onChange={setRegion}
        />
      </div>
      <div className="split">
        <Graph
          className="surface"
          ariaLabel="Suppliers and deliveries"
          graph={graph}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          styleRules={styleRules}
          fitToViewOnLayout={{ padding: 24, extent: 'rendered', maxZoom: 1.6 }}
        />
        <aside>
          {csv.ok && (
            <p style={{ marginTop: 0 }}>
              <a href={download(csv.edges.text)} download="deliveries.csv">
                deliveries.csv
              </a>
              {' and '}
              <a href={download(csv.nodes.text)} download="companies.csv">
                companies.csv
              </a>
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {graph.edges.map(({ id, source, target }) => (
                <tr key={id}>
                  <td>{source}</td>
                  <td>{target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      </div>
    </>
  )
}
