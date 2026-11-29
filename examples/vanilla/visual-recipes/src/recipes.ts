import type { GraphStyleRules } from '@graphspotlight/engine'
import {
  createCategoricalStyleScale,
  createRadiusStyleScale,
  type EdgeStyleInput,
  type NodeStyleInput,
  type LabelStyleInput
} from '@graphspotlight/renderer'

export const kinds = ['Client', 'Service', 'Storage', 'Messaging'] as const
export type ServiceKind = (typeof kinds)[number]
export interface Service {
  readonly kind?: string
  readonly requests?: number
  readonly overviewLabel: boolean
}

export const profiles = {
  network: {
    name: 'Compact network',
    description:
      'Fill encodes service kind. Area encodes requests per second. Thin lines show connections without direction.',
    radius: [7, 23] as const,
    node: { shape: 'circle', strokeWidth: 1.5 },
    edge: { strokeWidth: 1, arrow: { end: false } },
    label: { maxWidth: 98, maxLines: 1 }
  },
  dependencies: {
    name: 'Directed dependencies',
    description:
      'Fill encodes service kind. Arrowheads point to dependencies. Equal-size marks keep attention on direction.',
    node: { shape: 'circle', radius: 15, strokeWidth: 1.8 },
    edge: { strokeWidth: 1.5, arrow: { end: true, size: 8 } },
    label: { maxWidth: 118, maxLines: 2 }
  },
  cards: {
    name: 'Detail cards',
    description:
      'Fill encodes service kind. Equal-size rounded bodies and wrapped labels give individual services more space.',
    node: { shape: 'rounded-rect', radius: 27, strokeWidth: 1.8 },
    edge: { strokeWidth: 1.3, arrow: { end: true, size: 7 } },
    label: { maxWidth: 134, maxLines: 3, fontWeight: '600' }
  }
} satisfies Record<
  string,
  {
    name: string
    description: string
    radius?: readonly [number, number]
    node: NodeStyleInput
    edge: EdgeStyleInput
    label: LabelStyleInput
  }
>

export type Profile = keyof typeof profiles
export interface RecipeOverrides {
  readonly node?: NodeStyleInput
  readonly edge?: EdgeStyleInput
  readonly label?: LabelStyleInput
}

export function createVisualRecipe(
  profile: Profile,
  overrides: RecipeOverrides = {},
  dark = false
) {
  const appearance = profiles[profile]
  const category = createCategoricalStyleScale({
    categories: kinds,
    colors: dark
      ? ['#a4a7b5', '#a8a0ff', '#79c8a6', '#e1af73']
      : ['#353640', '#4942a6', '#227451', '#9a5417'],
    missing: dark ? '#b9bbb5' : '#72746e'
  })
  const size =
    'radius' in appearance
      ? createRadiusStyleScale({
          domain: [0, 120],
          range: appearance.radius,
          encoding: 'area',
          missing: 10
        })
      : null
  const rules: GraphStyleRules<Service> = {
    nodes: [
      {
        id: 'recipe-node',
        appearance: (node) => ({
          node: {
            ...appearance.node,
            fill: category.map(node.data?.kind),
            stroke: dark ? '#e6e6dd' : '#25251f',
            ...(size ? { radius: size.map(node.data?.requests) } : {}),
            ...overrides.node
          },
          label: {
            fontSize: 13,
            fill: dark ? '#f4f4f1' : '#24241e',
            backgroundFill: dark ? '#11110f' : '#f4f4f1',
            ...appearance.label,
            ...overrides.label,
            // Scene-level omission applies only to overview marks. Item-level
            // explicit hidden/visible attributes retain public precedence.
            ...(node.data?.overviewLabel === false ? { visible: false } : {})
          }
        })
      }
    ],
    edges: [
      {
        id: 'recipe-edge',
        appearance: {
          edge: {
            stroke: dark ? '#a7a89f' : '#66685f',
            ...appearance.edge,
            ...overrides.edge
          }
        }
      }
    ]
  }
  return { rules, category, size }
}
