import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  type GraphSnapshot,
  type Point
} from '@graphspotlight/core'
import {
  createRadialLayout,
  type RadialLayoutOptions
} from '@graphspotlight/layouts'

const pipeline = [
  ['Shop', 'Orders'],
  ['Shop', 'Customers'],
  ['Payments', 'Charges'],
  ['Payments', 'Refunds'],
  ['Ads', 'Campaigns'],
  ['Support', 'Tickets'],
  ['Orders', 'Revenue'],
  ['Charges', 'Revenue'],
  ['Refunds', 'Revenue'],
  ['Orders', 'Retention'],
  ['Customers', 'Retention'],
  ['Orders', 'Ad return'],
  ['Campaigns', 'Ad return'],
  ['Orders', 'Churn'],
  ['Tickets', 'Churn'],
  ['Revenue', 'Finance'],
  ['Revenue', 'Board'],
  ['Retention', 'Board'],
  ['Retention', 'Marketing'],
  ['Ad return', 'Marketing'],
  ['Churn', 'Care']
] as const
type Links = readonly (readonly [string, string])[]

function snapshotOf(
  links: Links,
  places: ReadonlyMap<string, Point> = new Map(),
  reversed = false
): GraphSnapshot {
  const nodes = [...new Set(links.flat())].map((id) => ({
    id,
    ...(places.has(id) && { position: places.get(id)! })
  }))
  const edges = links.map(([source, target]) => ({
    id: `${source}-${target}`,
    source,
    target
  }))
  return createGraphStore({
    nodes: reversed ? nodes.reverse() : nodes,
    edges: reversed ? edges.reverse() : edges
  }).snapshot()
}

function arrange(snapshot: GraphSnapshot, options?: RadialLayoutOptions) {
  const layout = createRadialLayout({ rootId: 'Orders', ...options })
  const { positions } = layout.run(snapshot, {
    geometry: {
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: snapshot.nodes.map(({ id, key }) => ({
        id,
        key,
        size: { width: 20, height: 20 },
        padding: { left: 0, right: 0, top: 0, bottom: 0 }
      })),
      labels: []
    }
  })
  return {
    places: new Map(positions.map(({ key, position }) => [key, position])),
    rings: layout.getDiagnostics()!.components[0]!.rings
  }
}

function countCrossings(links: Links, places: ReadonlyMap<string, Point>) {
  const side = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  let count = 0
  links.forEach((one, index) => {
    for (const other of links.slice(0, index)) {
      if (one.some((id) => other.includes(id))) continue
      const [a, b, c, d] = [...one, ...other].map((id) => places.get(id)!)
      if (
        side(a!, b!, c!) * side(a!, b!, d!) < 0 &&
        side(c!, d!, a!) * side(c!, d!, b!) < 0
      )
        count++
    }
  })
  return count
}

describe('rings with linked nodes close together', () => {
  it('avoids nearly all crossings, whichever node is in the middle', () => {
    const snapshot = snapshotOf(pipeline)
    let before = 0
    let after = 0
    for (const { key } of snapshot.nodes) {
      const { places } = arrange(snapshot, { rootId: key })
      const crossings = countCrossings(pipeline, places)
      expect(crossings).toBeLessThanOrEqual(3)
      after += crossings
      const even = arrange(snapshot, { rootId: key, placement: 'even' })
      before += countCrossings(pipeline, even.places)
    }
    expect(after).toBeLessThan(before / 10)
  })

  it('keeps every node on its ring with the asked gap', () => {
    const snapshot = snapshotOf(pipeline)
    const { places, rings } = arrange(snapshot, { nodeGap: 30 })
    const even = arrange(snapshot, { nodeGap: 30, placement: 'even' })
    expect(rings).toEqual(even.rings)
    for (const { nodeKeys, radius } of rings)
      for (const key of nodeKeys) {
        const place = places.get(key)!
        expect(Math.hypot(place.x, place.y)).toBeCloseTo(radius, 6)
        for (const other of nodeKeys)
          if (other !== key)
            expect(
              Math.hypot(
                place.x - places.get(other)!.x,
                place.y - places.get(other)!.y
              )
              // The body is a circle around the square of 20.
            ).toBeGreaterThan(Math.hypot(20, 20) + 30 - 1e-6)
      }
  })

  it('does not depend on the order of the data', () => {
    const { places } = arrange(snapshotOf(pipeline))
    const reversed = arrange(snapshotOf(pipeline, undefined, true)).places
    for (const [key, place] of places) {
      expect(reversed.get(key)!.x).toBeCloseTo(place.x, 6)
      expect(reversed.get(key)!.y).toBeCloseTo(place.y, 6)
    }
  })

  it('leaves the space below the root to its name, unless told where to start', () => {
    const { places } = arrange(snapshotOf(pipeline))
    for (const id of ['Shop', 'Revenue', 'Retention', 'Ad return', 'Churn']) {
      const { x, y } = places.get(id)!
      expect(Math.abs(Math.atan2(y, x) - Math.PI / 2)).toBeGreaterThan(0.35)
    }
    const fixed = arrange(snapshotOf(pipeline), { startAngle: 1 })
    const first = fixed.places.get(fixed.rings[1]!.nodeKeys[0]!)!
    expect(Math.atan2(first.y, first.x)).toBeCloseTo(1, 6)
  })

  it('mirrors the picture for the other direction', () => {
    const snapshot = snapshotOf(pipeline)
    const one = arrange(snapshot, { startAngle: 0 }).places
    const other = arrange(snapshot, {
      startAngle: 0,
      direction: 'clockwise'
    }).places
    for (const [key, { x, y }] of one) {
      expect(other.get(key)!.x).toBeCloseTo(x, 6)
      expect(other.get(key)!.y).toBeCloseTo(-y, 6)
    }
  })

  it('keeps the nodes in place when one is added', () => {
    for (const direction of ['clockwise', 'counterclockwise'] as const) {
      const before = arrange(snapshotOf(pipeline), { direction }).places
      const more: Links = [...pipeline, ['Tickets', 'Agents']]
      const after = arrange(snapshotOf(more, before), { direction }).places
      for (const [key, { x, y }] of before) {
        expect(after.get(key)!.x).toBeCloseTo(x, 3)
        expect(after.get(key)!.y).toBeCloseTo(y, 3)
      }
      const [tickets, agents] = [after.get('Tickets')!, after.get('Agents')!]
      const turn =
        Math.atan2(tickets.y, tickets.x) - Math.atan2(agents.y, agents.x)
      expect(Math.cos(turn)).toBeGreaterThan(0.7)
    }
  })

  it('starts over when the earlier picture was tangled or another layout', () => {
    const fresh = arrange(snapshotOf(pipeline)).places
    const tangled = arrange(snapshotOf(pipeline), { placement: 'even' }).places
    const line = new Map(
      [...fresh.keys()].map((key, index) => [key, { x: index * 40, y: 0 }])
    )
    for (const earlier of [tangled, line])
      expect(arrange(snapshotOf(pipeline, earlier)).places).toEqual(fresh)
  })

  it('places unreachable nodes, parallel edges, loops and single nodes', () => {
    const { places } = arrange(
      snapshotOf([...pipeline, ['Orders', 'Orders'], ['Board', 'Retention']]),
      { traversal: 'outgoing' }
    )
    expect(places.size).toBe(18)
    for (const { x, y } of places.values())
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
    const alone = arrange(snapshotOf([['Orders', 'Orders']]), {
      placement: 'links'
    })
    expect(alone.places.get('Orders')).toEqual({ x: 0, y: 0 })
  })
})
