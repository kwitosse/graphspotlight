import type { RawGraph } from '@graphspotlight/core'

export interface Office {
  longitude: number
  latitude: number
}
const office = (id: string, longitude: number, latitude: number) => ({
  id,
  label: id,
  data: { longitude, latitude }
})
const link = (source: string, target: string) => ({
  id: `${source} to ${target}`,
  source,
  target
})

/** Invented offices and the lines between them. */
export const network: RawGraph<Office> = {
  nodes: [
    office('Hamburg', 10, 53.55),
    office('Berlin', 13.4, 52.52),
    office('Paris', 2.35, 48.86),
    office('Lisbon', -9.14, 38.72),
    office('Nairobi', 36.82, -1.29),
    office('New York', -74, 40.71),
    office('San Francisco', -122.42, 37.77),
    office('Tokyo', 139.69, 35.69),
    office('Sydney', 151.21, -33.87)
  ],
  edges: [
    link('Hamburg', 'Berlin'),
    link('Hamburg', 'Paris'),
    link('Paris', 'Lisbon'),
    link('Paris', 'Nairobi'),
    link('Lisbon', 'New York'),
    link('New York', 'San Francisco'),
    link('San Francisco', 'Tokyo'),
    link('Tokyo', 'Sydney')
  ]
}

/** Tells the map adapter where each node is. */
export const locations = {
  id: 'offices',
  read: (node: { data?: Office }) => node.data
}
