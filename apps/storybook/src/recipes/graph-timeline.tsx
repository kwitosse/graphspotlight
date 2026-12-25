import { Graph, GraphTimeline, type GraphTimeSpan } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

// The year in which each country became a member.
const joined: Record<number, string> = {
  1958: 'Belgium, France, Germany, Italy, Luxembourg, Netherlands',
  1973: 'Denmark, Ireland, United Kingdom',
  1981: 'Greece',
  1986: 'Portugal, Spain',
  1995: 'Austria, Finland, Sweden',
  2004: 'Cyprus, Czechia, Estonia, Hungary, Latvia, Lithuania, Malta, Poland, Slovakia, Slovenia',
  2007: 'Bulgaria, Romania',
  2013: 'Croatia'
}
const left: Record<string, number> = { 'United Kingdom': 2020 }

// Land borders in Europe, each listed once.
const borders = {
  Austria: 'Czechia, Germany, Hungary, Italy, Slovakia, Slovenia',
  Belgium: 'France, Germany, Luxembourg, Netherlands',
  Bulgaria: 'Greece, Romania',
  Croatia: 'Hungary, Slovenia',
  Czechia: 'Germany, Poland, Slovakia',
  France: 'Germany, Italy, Luxembourg, Spain',
  Germany: 'Denmark, Luxembourg, Netherlands, Poland',
  Hungary: 'Romania, Slovakia, Slovenia',
  Ireland: 'United Kingdom',
  Italy: 'Slovenia',
  Latvia: 'Estonia, Lithuania',
  Poland: 'Lithuania, Slovakia',
  Spain: 'Portugal',
  Sweden: 'Finland'
}

const graph = {
  nodes: Object.entries(joined).flatMap(([year, countries]) =>
    countries.split(', ').map((id) => ({
      id,
      label: id,
      data: { from: Number(year), to: left[id] }
    }))
  ),
  edges: Object.entries(borders).flatMap(([source, neighbors]) =>
    neighbors.split(', ').map((target) => ({
      id: `${source}-${target}`,
      source,
      target,
      directed: false
    }))
  )
}

// Keeps the names when the whole graph is far away.
const createRenderer = () => new CanvasGraphRenderer({ labels: { minZoom: 0 } })

export function EuropeanUnion() {
  return (
    <Graph
      graph={graph}
      rendererFactory={createRenderer}
      tooltip
      ariaLabel="Members of the European Union"
      style={{ width: '100%', height: 640 }}
    >
      <GraphTimeline<GraphTimeSpan> nodeTime={(country) => country.data} />
    </Graph>
  )
}
