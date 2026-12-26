import { useMemo, useState } from 'react'
import { createSpiralLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

// Summer Games that took place, in order.
const games =
  '1896 Athens, 1900 Paris, 1904 St. Louis, 1908 London, 1912 Stockholm, 1920 Antwerp, 1924 Paris, 1928 Amsterdam, 1932 Los Angeles, 1936 Berlin, 1948 London, 1952 Helsinki, 1956 Melbourne, 1960 Rome, 1964 Tokyo, 1968 Mexico City, 1972 Munich, 1976 Montreal, 1980 Moscow, 1984 Los Angeles, 1988 Seoul, 1992 Barcelona, 1996 Atlanta, 2000 Sydney, 2004 Athens, 2008 Beijing, 2012 London, 2016 Rio de Janeiro, 2021 Tokyo, 2024 Paris'
    .split(', ')
    .map((entry) => ({ year: Number(entry.slice(0, 4)), city: entry.slice(5) }))
const narrow = window.innerWidth < 700
type Games = (typeof games)[number]
const graph = {
  nodes: games.map((data) => ({
    id: data.year,
    label: narrow ? String(data.year) : data.city + ' ' + data.year,
    data
  })),
  // Each Games is linked with the next one in the same city.
  edges: games.flatMap(({ year, city }) => {
    const again = games.find((next) => next.city === city && next.year > year)
    return again ? [{ id: year, source: year, target: again.year }] : []
  })
}
const again = new Set(
  graph.edges.flatMap(({ source, target }) => [source, target])
)
const layout = createSpiralLayout<Games>({
  order: 'year',
  nodeGap: narrow ? 50 : 80
})
const rendererFactory = () =>
  new CanvasGraphRenderer<Games>({ labels: { minZoom: 0 } })

export function OlympicSpiral() {
  const look = useLook()
  const [city, setCity] = useState('Paris')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'city',
          appearance: (node: { id: string | number; data?: Games }) => ({
            node: {
              ...look.tones[
                node.data!.city === city
                  ? 'amber'
                  : again.has(Number(node.id))
                    ? 'blue'
                    : 'gray'
              ],
              radius: again.has(Number(node.id)) ? 15 : 10
            },
            // A phone has room for the year only.
            label: { fontSize: 12, maxWidth: 76, maxLines: 2 }
          })
        }
      ],
      edges: [
        {
          id: 'city',
          appearance: ({ source }: { source: string | number }) => {
            const active = games.some(
              (item) => item.year === source && item.city === city
            )
            return {
              edge: {
                shape: 'curve' as const,
                stroke: look.tones[active ? 'amber' : 'blue'].stroke,
                strokeWidth: active ? 3 : 1.5,
                opacity: active ? 1 : 0.4
              }
            }
          }
        }
      ]
    }),
    [look, city]
  )
  const years = games.filter((item) => item.city === city)
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Summer Olympic Games from 1896 to 2024"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false, selection: false }}
        fitToViewOnLayout={{ padding: 20, extent: 'rendered' }}
        onNodeClick={({ nodeId }) =>
          setCity(games.find(({ year }) => year === nodeId)!.city)
        }
      />
      <p className="status" role="status">
        <strong>{city}</strong> held the Games{' '}
        {years.length === 1 ? 'once' : years.length + ' times'}:{' '}
        {years.map(({ year }) => year).join(', ')}.
      </p>
    </>
  )
}
