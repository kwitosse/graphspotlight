import type { RawGraph } from '@graphspotlight/core'

export interface City {
  country: string
}

const countries: Record<string, string> = {
  Germany: 'Berlin, Hamburg, Leipzig, Munich, Frankfurt',
  Austria: 'Vienna, Salzburg',
  Czechia: 'Prague, Brno',
  Switzerland: 'Zurich, Basel'
}
const lines = [
  ['Berlin', 'Hamburg'],
  ['Berlin', 'Leipzig'],
  ['Berlin', 'Prague'],
  ['Hamburg', 'Frankfurt'],
  ['Leipzig', 'Frankfurt'],
  ['Leipzig', 'Munich'],
  ['Prague', 'Brno'],
  ['Brno', 'Vienna'],
  ['Munich', 'Salzburg'],
  ['Munich', 'Zurich'],
  ['Salzburg', 'Vienna'],
  ['Frankfurt', 'Basel'],
  ['Basel', 'Zurich']
]

/** Stands in for your API: the lines of a city and the cities at their ends. */
export async function loadNeighbors(id: string): Promise<RawGraph<City>> {
  const found = lines.filter((line) => line.includes(id))
  return {
    nodes: [...new Set(found.flat())].map(city),
    edges: found.map(([source, target]) => ({
      id: `${source}-${target}`,
      source: source!,
      target: target!,
      directed: false
    }))
  }
}

const city = (name: string) => ({
  id: name,
  label: name,
  data: {
    country:
      Object.keys(countries).find((key) => countries[key]!.includes(name)) ?? ''
  }
})
export const start: RawGraph<City> = { nodes: [city('Berlin')], edges: [] }
