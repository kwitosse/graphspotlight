import { type RawGraph } from '@graphspotlight/core'
import { kinds, type Service } from './recipes.js'

export const scenes = {
  small: { count: 8, columns: 4, spacing: 140 },
  medium: { count: 32, columns: 8, spacing: 115 },
  dense: { count: 180, columns: 18, spacing: 53 },
  long: { count: 8, columns: 4, spacing: 156 }
}

export type Scene = keyof typeof scenes

const longLabels = [
  'Europe retail storefront',
  'Identity token exchange',
  'Order fulfillment and reconciliation',
  'Customer notification delivery',
  'Persistent ledger primary replica',
  'Regional audit event processing',
  'Outbound warehouse routing',
  'Payments settlement exporter'
]

export function visualFixture(scene: Scene): RawGraph<Service> {
  const { count, columns, spacing } = scenes[scene]
  const rows = Math.ceil(count / columns)
  // Give the labeled rows space for screen-sized text between node bands.
  const labelLane = (row: number) =>
    scene === 'dense' ? Math.ceil(row / 3) * 62 : 0
  const nodes = Array.from({ length: count }, (_, index) => {
    const rank = index % columns
    const row = Math.floor(index / columns)
    const id = `service-${index + 1}`
    return {
      id,
      label: scene === 'long' ? longLabels[index]! : `Service ${index + 1}`,
      data: {
        kind:
          index === 3
            ? 'External'
            : index === 6
              ? undefined
              : kinds[(index + row) % kinds.length],
        requests: index === 3 ? undefined : (index * 13 + 12) % 121,
        overviewLabel: scene !== 'dense' || (row % 3 === 0 && rank % 5 === 0)
      },
      position: {
        x: (rank - (columns - 1) / 2) * spacing,
        y:
          (row - (rows - 1) / 2) * spacing * (scene === 'long' ? 1.2 : 0.86) +
          labelLane(row) -
          labelLane(rows - 1) / 2
      }
    }
  })
  const edges = nodes.flatMap(({ id }, index) => {
    const targets = []
    if (index % columns < columns - 1) targets.push(index + 1)
    if (index + columns < count && index % 3 !== 0)
      targets.push(index + columns)
    return targets.map((target) => ({
      id: `${id}-${nodes[target]!.id}`,
      source: id,
      target: nodes[target]!.id,
      directed: true
    }))
  })
  return { nodes, edges }
}
