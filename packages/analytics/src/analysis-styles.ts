import type { GraphId } from '@graphspotlight/core'

export interface AnalysisGroup {
  readonly nodeIds: readonly GraphId[]
}

export interface AnalysisStyleOptions {
  /**
   * Gives every group a color, for example `communities` or the components of a
   * graph. The largest groups get the colors. Groups of one node, groups beyond
   * the last color and nodes without a group share `otherColor`.
   */
  readonly groups?: readonly AnalysisGroup[]
  /**
   * A value for each node, for example a PageRank score. The area of a node
   * grows with its value.
   */
  readonly sizes?: Iterable<readonly [GraphId, number]>
  /** Smallest and largest node radius. Defaults to 8 and 28. */
  readonly radius?: readonly [minimum: number, maximum: number]
  /** Picks built-in colors for a light or dark background. Defaults to `light`. */
  readonly colorScheme?: 'light' | 'dark'
  /** Your own colors for the groups. */
  readonly colors?: readonly string[]
  readonly otherColor?: string
}

export interface AnalysisLegendEntry {
  readonly color: string
  /** The nodes with this color. */
  readonly nodeIds: readonly GraphId[]
}

export interface AnalysisStyles {
  /** Fits the `styleRules` of every binding and `engine.setStyleRules`. */
  readonly styleRules: {
    readonly nodes: readonly {
      readonly id: string
      readonly appearance: (node: { readonly id: GraphId }) => {
        readonly node: {
          readonly fill?: string
          readonly stroke?: string
          readonly radius?: number
        }
      }
    }[]
    readonly edges: readonly {
      readonly id: string
      readonly appearance: (edge: {
        readonly source: GraphId
        readonly target: GraphId
      }) => {
        readonly edge: { readonly stroke?: string; readonly opacity?: number }
      } | null
    }[]
  }
  /** One entry for each colored group, largest first. */
  readonly legend: readonly AnalysisLegendEntry[]
}

// The same order of hues for both backgrounds. Neighbors in the list stay
// apart for people with a color vision deficiency.
const COLORS = {
  light: [
    '#257de0',
    '#f47230',
    '#00b894',
    '#f2a600',
    '#ee7fac',
    '#008a17',
    '#6a4ce2',
    '#ec4647'
  ],
  dark: [
    '#338ced',
    '#e76624',
    '#00a888',
    '#d28e05',
    '#e24d8b',
    '#0aac23',
    '#9887ef',
    '#eb6263'
  ]
}
const OTHER = { light: '#8a94a8', dark: '#77839a' }

/**
 * Turns the result of an analysis into style rules and a legend. Groups become
 * colors and values become sizes. Edges inside a group take its color, and
 * edges between groups step back.
 *
 * Call it again after a new analysis. Keep the result stable between renders.
 */
export function createAnalysisStyles(
  options: AnalysisStyleOptions
): AnalysisStyles {
  const { groups, sizes, colorScheme = 'light' } = options
  const [minimum, maximum] = options.radius ?? [8, 28]
  if (!(minimum >= 0 && maximum >= minimum && maximum < Infinity))
    throw new RangeError('Analysis radius must be an ascending pair.')
  const colors = options.colors ?? COLORS[colorScheme]
  const otherColor = options.otherColor ?? OTHER[colorScheme]

  const legend = [...(groups ?? [])]
    .filter(({ nodeIds }) => nodeIds.length > 1)
    .sort((a, b) => b.nodeIds.length - a.nodeIds.length)
    .slice(0, colors.length)
    .map(({ nodeIds }, index) => ({ color: colors[index], nodeIds }))
  const groupOf = new Map<string, number>()
  legend.forEach(({ nodeIds }, index) => {
    for (const id of nodeIds) groupOf.set(String(id), index)
  })

  const values = new Map<string, number>()
  let largest = 0
  for (const [id, value] of sizes ?? []) {
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError('Analysis sizes must be finite and nonnegative.')
    values.set(String(id), value)
    largest = Math.max(largest, value)
  }
  const radiusOf = (id: GraphId) => {
    const share = largest > 0 ? (values.get(String(id)) ?? 0) / largest : 0
    return Math.sqrt(minimum ** 2 + (maximum ** 2 - minimum ** 2) * share)
  }

  return {
    styleRules: {
      nodes: [
        {
          id: 'analysis',
          appearance: ({ id }) => {
            const group = groupOf.get(String(id))
            const color = group === undefined ? otherColor : legend[group].color
            return {
              node: {
                ...(groups && { fill: color, stroke: color }),
                ...(sizes && { radius: radiusOf(id) })
              }
            }
          }
        }
      ],
      edges: groups
        ? [
            {
              id: 'analysis',
              appearance: ({ source, target }) => {
                const group = groupOf.get(String(source))
                if (group !== groupOf.get(String(target)))
                  return { edge: { opacity: 0.35 } }
                return group === undefined
                  ? null
                  : { edge: { stroke: legend[group].color } }
              }
            }
          ]
        : []
    },
    legend
  }
}
