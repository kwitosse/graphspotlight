import { createCircularLayout, createGridLayout } from '@graphspotlight/layouts'

export const layouts = {
  circle: { factory: 'createCircularLayout', options: { radius: 120 } },
  grid: {
    factory: 'createGridLayout',
    options: { cellWidth: 70, cellHeight: 62 }
  }
} as const

const palettes = {
  blue: { node: '#3455ef', edge: '#536586', label: '#152440' },
  teal: { node: '#0f766e', edge: '#526b64', label: '#133d37' },
  plum: { node: '#7e22ce', edge: '#756187', label: '#452459' }
} as const

export const defaultPresentation = {
  version: 1,
  layout: 'circle',
  theme: 'blue',
  nodeRadius: 18,
  showLabels: true
} as const

export interface Presentation {
  version: 1
  layout: keyof typeof layouts
  theme: keyof typeof palettes
  nodeRadius: 12 | 18 | 24
  showLabels: boolean
}

export const fit = { padding: 56 }

export function validatePresentation(value: unknown): Presentation {
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1
  ) {
    throw new Error('Choose a version 1 presentation configuration.')
  }
  const { layout, theme, nodeRadius, showLabels } =
    value as Partial<Presentation>
  if (
    (layout !== 'circle' && layout !== 'grid') ||
    (theme !== 'blue' && theme !== 'teal' && theme !== 'plum') ||
    (nodeRadius !== 12 && nodeRadius !== 18 && nodeRadius !== 24) ||
    typeof showLabels !== 'boolean'
  ) {
    throw new Error(
      'Choose a supported layout, theme, node size and label setting.'
    )
  }
  return { version: 1, layout, theme, nodeRadius, showLabels }
}

export function createLayout(config: Presentation) {
  return config.layout === 'circle'
    ? createCircularLayout(layouts.circle.options)
    : createGridLayout(layouts.grid.options)
}

export function createTheme(config: Presentation) {
  const palette = palettes[config.theme]
  return {
    backgroundColor: '#f8fafc',
    node: { radius: config.nodeRadius, fill: palette.node },
    edge: { stroke: palette.edge, strokeWidth: 2 },
    label: {
      fontSize: 14,
      fontWeight: '600',
      fill: palette.label,
      visible: config.showLabels
    }
  }
}
