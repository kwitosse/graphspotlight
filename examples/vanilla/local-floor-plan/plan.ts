import type { Point, RawGraph } from '@graphspotlight/core'

export const floorNames = { ground: 'Ground floor', upper: 'Upper floor' }
export type Floor = keyof typeof floorNames
export type View = Floor | 'topology'

interface Location {
  floor: string
  east: number
  north: number
}

export function locate(
  location?: Location
): { floor: Floor; position: Point } | { reason: string } {
  if (!location) return { reason: 'Location missing' }
  const { floor, east, north } = location
  if (floor !== 'ground' && floor !== 'upper')
    return { reason: 'Unknown floor' }
  if (!Number.isFinite(east) || !Number.isFinite(north))
    return { reason: 'Coordinates must be finite' }
  if (east < 0 || east > 20 || north < 0 || north > 10)
    return { reason: 'Outside the 20 × 10 m plan' }
  return { floor, position: { x: -100 + 10 * east, y: 50 - 10 * north } }
}

export const devices = [
  {
    id: 'inlet',
    label: 'Inlet sensor',
    position: { x: -78, y: -35 },
    location: { floor: 'ground', east: 4, north: 7 }
  },
  {
    id: 'relay',
    label: 'Relay',
    position: { x: 0, y: -35 },
    location: { floor: 'ground', east: 16, north: 4 }
  },
  {
    id: 'monitor',
    label: 'Lab monitor',
    position: { x: 75, y: -35 },
    location: { floor: 'upper', east: 16, north: 4 }
  },
  {
    id: 'fan',
    label: 'Studio fan',
    position: { x: 78, y: 36 },
    location: { floor: 'upper', east: 4, north: 7 }
  },
  { id: 'spare', label: 'Spare sensor', position: { x: 0, y: 36 } },
  {
    id: 'meter',
    label: 'Return meter',
    position: { x: -78, y: 36 },
    location: { floor: 'ground', east: 26, north: 3 }
  }
]

const links = [
  { id: 'inlet-relay', source: 'inlet', target: 'relay' },
  { id: 'relay-monitor', source: 'relay', target: 'monitor' },
  { id: 'monitor-fan', source: 'monitor', target: 'fan' },
  { id: 'relay-spare', source: 'relay', target: 'spare' },
  { id: 'inlet-meter', source: 'inlet', target: 'meter' }
]

export function sceneFor(view: View): RawGraph {
  const nodes = devices.flatMap(({ id, label, position, location }) => {
    if (view === 'topology') return [{ id, label, position }]
    const placement = locate(location)
    return 'floor' in placement && placement.floor === view
      ? [{ id, label, position: placement.position }]
      : []
  })
  const visible = new Set(nodes.map((node) => node.id))
  return {
    nodes,
    edges: links.filter(
      (edge) => visible.has(edge.source) && visible.has(edge.target)
    )
  }
}
