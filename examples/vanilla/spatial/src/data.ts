import type { GraphId, RawGraph, RawNode } from '@graphspotlight/core'

// Fictional data-centre network. x/y/z_m are surveyed device positions in
// metres (z = height above the ground floor). `position` is the ordinary 2D
// diagram position used by the 2D renderer and by the layer placement.
export const tiers = [
  { id: 'edge', label: 'Edge & security' },
  { id: 'fabric', label: 'Switching fabric' },
  { id: 'compute', label: 'Compute' },
  { id: 'storage', label: 'Storage' }
] as const

export type Tier = (typeof tiers)[number]['id']

function device(
  id: string,
  label: string,
  tier: Tier,
  metres: [number, number, number] | null | 'invalid',
  diagram: [number, number]
): RawNode {
  const attributes: Record<string, string | number> = { tier }
  if (metres === 'invalid') attributes.x_m = 'unknown'
  else if (metres) {
    attributes.x_m = metres[0]
    attributes.y_m = metres[1]
    attributes.z_m = metres[2]
  }
  return { id, label, attributes, position: { x: diagram[0], y: diagram[1] } }
}

const nodes: RawNode[] = [
  device('wan-1', 'WAN router 1', 'edge', [2, 2, 0.5], [0, 0]),
  device('wan-2', 'WAN router 2', 'edge', [2, 18, 0.5], [200, 0]),
  device('fw', 'Firewall', 'edge', [6, 10, 1], [100, 60]),
  device('spine-1', 'Spine 1', 'fabric', [14, 6, 4.5], [40, 140]),
  device('spine-2', 'Spine 2', 'fabric', [14, 14, 4.5], [160, 140]),
  device('leaf-a', 'Leaf A', 'fabric', [24, 3, 4.2], [-20, 220]),
  device('leaf-b', 'Leaf B', 'fabric', [24, 8, 4.2], [60, 220]),
  device('leaf-c', 'Leaf C', 'fabric', [24, 13, 4.2], [140, 220]),
  device('leaf-d', 'Leaf D', 'fabric', [24, 18, 4.2], [220, 220]),
  device('web-1', 'Web 1', 'compute', [30, 2, 8.5], [-60, 320]),
  device('web-2', 'Web 2', 'compute', [30, 5, 9.5], [0, 320]),
  device('app-1', 'App 1', 'compute', [32, 8, 8.5], [60, 320]),
  device('app-2', 'App 2', 'compute', [32, 11, 9.5], [120, 320]),
  device('batch', 'Batch', 'compute', [30, 15, 8.5], [180, 320]),
  device('ml', 'ML node', 'compute', [32, 19, 9.5], [240, 320]),
  device('db-1', 'Database primary', 'storage', [38, 6, 8.5], [40, 420]),
  device('db-2', 'Database replica', 'storage', [38, 14, 8.5], [160, 420]),
  device('nas', 'File storage', 'storage', [38, 10, 0.8], [100, 480]),
  // Deliberately unplaceable records, shown in "Not placed":
  device('mon', 'Monitoring probe', 'edge', null, [260, 60]),
  device('sensor', 'Temperature sensor', 'storage', 'invalid', [260, 480])
]

const link = (source: string, target: string) => ({
  id: `${source}->${target}`,
  source,
  target,
  directed: true
})

export const sampleGraph: RawGraph = {
  nodes,
  edges: [
    link('wan-1', 'fw'),
    link('wan-2', 'fw'),
    link('fw', 'spine-1'),
    link('fw', 'spine-2'),
    ...['leaf-a', 'leaf-b', 'leaf-c', 'leaf-d'].flatMap((leaf) => [
      link('spine-1', leaf),
      link('spine-2', leaf)
    ]),
    link('leaf-a', 'web-1'),
    link('leaf-a', 'web-2'),
    link('leaf-b', 'app-1'),
    link('leaf-c', 'app-2'),
    link('leaf-c', 'batch'),
    link('leaf-d', 'ml'),
    link('app-1', 'db-1'),
    link('app-2', 'db-1'),
    link('db-1', 'db-2'),
    link('batch', 'nas'),
    link('ml', 'nas'),
    link('fw', 'mon'),
    link('db-2', 'sensor')
  ]
}

// Measured heights share one floor datum. Beacon's XY is known, its Z is absent.
export const heightComparison: RawGraph = {
  nodes: [
    device('SYS-417', 'Aster', 'fabric', [12, 8, 18], [0, 0]),
    device('SYS-209', 'Cedar', 'fabric', [12, 8, 24], [0, 80]),
    {
      id: 'SYS-583',
      label: 'Beacon',
      attributes: { tier: 'fabric', x_m: 12, y_m: 8 }
    }
  ],
  edges: [link('SYS-417', 'SYS-209'), link('SYS-209', 'SYS-583')]
}

// Same survey, floor datum and topology; distinct identities and list order.
export const alternateHeightComparison: RawGraph = {
  nodes: [
    device('SYS-732', 'Flint', 'fabric', [12, 8, 24], [0, 80]),
    device('SYS-356', 'Dune', 'fabric', [12, 8, 18], [0, 0]),
    {
      id: 'SYS-891',
      label: 'Elm',
      attributes: { tier: 'fabric', x_m: 12, y_m: 8 }
    }
  ],
  edges: [link('SYS-356', 'SYS-732'), link('SYS-732', 'SYS-891')]
}

/**
 * Larger deterministic network for measurements (`?nodes=N`): rows of racks
 * on several floors, each rack switch linked to a row switch and a spine.
 */
export function syntheticGraph(count: number): RawGraph {
  const total = Math.max(10, Math.min(20000, Math.floor(count)))
  const nodes: RawNode[] = []
  const edges: RawGraph['edges'] = []
  const spines = 4
  for (let i = 0; i < spines; i += 1)
    nodes.push(
      device(
        `spine-${i}`,
        `Spine ${i + 1}`,
        'fabric',
        [0, i * 10, 4],
        [i * 120, 0]
      )
    )
  const perRow = 24
  for (let i = 0; i < total - spines; i += 1) {
    const row = Math.floor(i / perRow)
    const slot = i % perRow
    const floor = row % 3
    const id: GraphId = `n-${i}`
    const tier: Tier =
      slot === 0 ? 'fabric' : slot % 7 === 0 ? 'storage' : 'compute'
    nodes.push(
      device(
        String(id),
        `Rack ${row + 1}.${slot + 1}`,
        tier,
        [
          5 + slot * 1.2,
          2 + Math.floor(row / 3) * 3,
          floor * 4 + (slot % 3) * 0.6
        ],
        [slot * 40, 100 + row * 60]
      )
    )
    if (slot === 0)
      edges.push({
        id: `e-${i}`,
        source: `spine-${row % spines}`,
        target: id,
        directed: true
      })
    else
      edges.push({
        id: `e-${i}`,
        source: `n-${i - slot}`,
        target: id,
        directed: true
      })
  }
  return { nodes, edges }
}
