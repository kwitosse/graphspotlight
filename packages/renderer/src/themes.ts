import { DEFAULT_RENDER_THEME, type ResolvedTheme } from './contract.js'
import { resolveRenderTheme } from './styles.js'

/** Canonical light renderer defaults. All nested tokens are immutable. */
export const GRAPHORA_LIGHT_THEME: ResolvedTheme = DEFAULT_RENDER_THEME

/** Dark renderer defaults. Configure interaction overlays separately when needed. */
export const GRAPHORA_DARK_THEME: ResolvedTheme = resolveRenderTheme({
  backgroundColor: '#0f172a',
  node: { fill: '#60a5fa', stroke: '#bfdbfe' },
  edge: { stroke: '#94a3b8' },
  label: { fill: '#f1f5f9' }
})
