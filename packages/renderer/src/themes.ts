import { DEFAULT_RENDER_THEME, type ResolvedTheme } from './contract.js'
import { resolveRenderTheme } from './styles.js'

/** Canonical light renderer defaults. All nested tokens are immutable. */
export const GRAPHORA_LIGHT_THEME: ResolvedTheme = DEFAULT_RENDER_THEME

/** Dark renderer defaults. The engine picks matching interaction colors. */
export const GRAPHORA_DARK_THEME: ResolvedTheme = resolveRenderTheme({
  backgroundColor: '#0f172a',
  node: { fill: '#7c96ff' },
  edge: { stroke: '#6b7a92' },
  label: { fill: '#e2e8f0' },
  edgeLabel: { fill: '#a3b1c6' },
  denseEdge: { opacity: 0.28 }
})
