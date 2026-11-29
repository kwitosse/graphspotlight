import type { RawGraph } from '@graphspotlight/core'
import type { ForceAccessors } from '@graphspotlight/layouts'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

export interface ServiceForceNode {
  readonly community: string
  readonly radius: number
}
export interface ServiceForceEdge {
  readonly strength: number
}
const services = [
  ['Gateway', 'platform'],
  ['Auth', 'platform'],
  ['Billing', 'commerce'],
  ['Search', 'platform'],
  ['Orders', 'commerce'],
  ['Inventory', 'commerce'],
  ['Email', 'messaging']
] as const
const pairs = [
  ['gateway', 'auth'],
  ['gateway', 'orders'],
  ['gateway', 'search'],
  ['orders', 'billing'],
  ['orders', 'inventory'],
  ['billing', 'email'],
  ['inventory', 'email'],
  ['search', 'inventory']
] as const

/** Small public demo fixture, separate from SOTA24 performance fixtures. */
export function createServiceForceGraph(): RawGraph<
  ServiceForceNode,
  ServiceForceEdge
> {
  const communities = new Map(
    services.map(([label, community]) => [label.toLowerCase(), community])
  )
  return {
    nodes: services.map(([label, community], index) => ({
      id: label.toLowerCase(),
      label,
      data: { community, radius: index === 0 ? 26 : 18 },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: index === 0 ? '#0f766e' : '#2563eb',
          radius: index === 0 ? 26 : 18
        }
      }
    })),
    edges: pairs.map(([source, target], index) => ({
      id: `${source}-${target}`,
      source,
      target,
      data: {
        strength:
          communities.get(source) === communities.get(target) ? 0.85 : 0.12
      },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          stroke: index % 2 === 0 ? '#64748b' : '#94a3b8',
          strokeWidth: 1.8
        }
      }
    }))
  }
}
export function createServiceForceAccessors(): ForceAccessors<
  ServiceForceNode,
  ServiceForceEdge
> {
  return {
    nodeCharge: (_node, topology) => -80 * (1 + topology.degree),
    nodeCollisionRadius: (node) => (node.data?.radius ?? 16) + 6,
    linkDistance: (_edge, context) =>
      context.source.data?.community === context.target.data?.community
        ? 72
        : 180,
    linkStrength: (edge) => edge.data?.strength ?? 0.12
  }
}

/** Captured from the pre-accessor kernel, with all scalar defaults and seed1. */
export const SERVICE_FORCE_DEFAULT_GOLDEN = Object.freeze(
  [
    { id: 'gateway', x: -25.192714048799715, y: -2.197285624075255 },
    { id: 'auth', x: 12.432892891853319, y: -74.72316326101651 },
    { id: 'billing', x: 22.186714107570534, y: -21.84527230858504 },
    { id: 'search', x: 46.25470471373565, y: 24.63001476153675 },
    { id: 'orders', x: 33.68724687980497, y: 62.2271811047044 },
    { id: 'inventory', x: -39.3535352414177, y: 53.96306199181031 },
    { id: 'email', x: -64.88237594376338, y: -24.33094509485624 }
  ].map((value) => Object.freeze(value))
)
