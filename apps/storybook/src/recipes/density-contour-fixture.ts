import type { RawGraph } from '@graphspotlight/core'

const west = [
  [0, 2, 3, 2, 0],
  [2, 6, 9, 7, 2],
  [4, 9, 18, 10, 4],
  [2, 6, 11, 7, 2],
  [0, 2, 4, 2, 0]
]
const east = [
  [0, 1, 2, 1, 0],
  [1, 5, 7, 4, 1],
  [3, 7, 11, 8, 3],
  [1, 4, 8, 5, 1],
  [0, 1, 2, 1, 0]
]

/** Fixed source positions and counts per 32-unit cell at overview zoom. */
export function densityContourGraph(): RawGraph {
  const nodes: RawGraph['nodes'][number][] = []
  const edges: NonNullable<RawGraph['edges']>[number][] = []
  for (const [district, centerColumn, counts] of [
    ['West', -5, west],
    ['East', 4, east]
  ] as const) {
    const anchor = district + ' hub'
    counts.forEach((row, y) =>
      row.forEach((count, x) => {
        const cellId = `${district}-${x}-${y}`
        for (let i = 0; i < count; i++) {
          const isHub = x === 2 && y === 2 && i === 0
          const id = isHub ? anchor : `${cellId}-${i}`
          const angle = i * Math.PI * (3 - Math.sqrt(5))
          const radius = isHub ? 0 : 4 + 2.3 * Math.sqrt(i + 1)
          nodes.push({
            id,
            position: {
              x: (centerColumn + x - 1.5) * 32 + Math.cos(angle) * radius,
              y: (y - 1.5) * 32 + Math.sin(angle) * radius
            },
            ...(isHub && { label: anchor })
          })
          if (!isHub && i === 0) {
            edges.push({ id: cellId, source: anchor, target: id })
          }
        }
      })
    )
  }
  edges.push({
    id: 'Cross-district link',
    source: 'West hub',
    target: 'East hub'
  })
  return { nodes, edges }
}
