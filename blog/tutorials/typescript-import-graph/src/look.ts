import type { GraphStyleRules } from '@graphspotlight/react'
import { createAtlasTheme } from '@graphspotlight/renderer'
import { foldersOf, type EdgeData, type NodeData } from './graph'

const red = '#e5383b'
const gray = '#8592a6'
const palette = [
  '#257de0',
  '#f2a600',
  '#00a888',
  '#8b6cf0',
  '#ee7fac',
  '#f47230'
]

function createLook(mode: 'light' | 'dark') {
  const { theme, interactionStyles } = createAtlasTheme(mode)
  return {
    theme,
    interactionStyles: {
      ...interactionStyles,
      highlight: {
        node: { stroke: red, strokeWidth: 5 },
        edge: { stroke: red, strokeWidth: 4 },
        label: { fill: theme.label.fill }
      }
    }
  }
}
export const looks = { light: createLook('light'), dark: createLook('dark') }

/** Colors for the six largest areas, such as 'src/jsx/'. The rest is gray. */
export function createColors(files: string[]) {
  const areaOf = (path: string) => foldersOf(path).slice(0, 2).join(' ')
  const sizes = new Map<string, number>()
  for (const file of files)
    sizes.set(areaOf(file), (sizes.get(areaOf(file)) ?? 0) + 1)
  const areas = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)!)
  return (path: string) => palette[areas.indexOf(areaOf(path))] ?? gray
}

export const createStyleRules = (
  colorOf: (path: string) => string
): GraphStyleRules<NodeData, EdgeData> => ({
  nodes: [
    {
      id: 'folder-or-file',
      appearance: ({ id, data }) => ({
        node: {
          shape: String(id).endsWith('/') ? 'rounded-rect' : 'circle',
          radius: 8 + 2 * Math.sqrt(data?.files ?? 1),
          fill: colorOf(String(id)),
          stroke: data?.inCycle ? red : colorOf(String(id)),
          strokeWidth: 4
        }
      })
    }
  ],
  edges: [
    {
      id: 'import',
      appearance: ({ data }) => ({
        edge: {
          strokeDash: data?.typeOnly ? [3, 4] : [],
          ...(data?.inCycle ? { stroke: red, strokeWidth: 2.5 } : {})
        }
      })
    }
  ]
})
