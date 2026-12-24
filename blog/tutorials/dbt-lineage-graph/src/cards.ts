import {
  createAtlasTheme,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import type { Item } from './lineage'

const stateColors: Record<Item['state'], string> = {
  '': '#94a3b8',
  ok: '#16a34a',
  slow: '#9333ea',
  skipped: '#d97706',
  failed: '#dc2626'
}

export function createCards(dark: boolean) {
  const { theme, interactionStyles } = createAtlasTheme(dark ? 'dark' : 'light')
  const card: CanvasNodeVisual<Item> = {
    bounds: ({ size: { width, height } }) => ({
      minX: -width / 2,
      minY: -height / 2,
      maxX: width / 2,
      maxY: height / 2
    }),
    // The origin is the center of the card.
    draw(context, { node: { data, size } }) {
      if (!data) return
      const left = 12 - size.width / 2
      context.fillStyle = stateColors[data.state]
      context.fillRect(left, -15, 5, 30)
      context.fillStyle = theme.label.fill
      context.textBaseline = 'middle'
      context.font = '600 14px system-ui, sans-serif'
      context.fillText(data.title, left + 13, -8, size.width - 32)
      context.font = '12px system-ui, sans-serif'
      const line = data.state ? `${data.kind}, ${data.state}` : data.kind
      context.fillText(line, left + 13, 10)
    },
    hitTest: () => true
  }
  return {
    theme: {
      ...theme,
      node: { ...theme.node, shape: 'rounded-rect' as const },
      edge: { ...theme.edge, shape: 'curve-horizontal' as const }
    },
    interactionStyles,
    visuals: { node: () => card }
  }
}
