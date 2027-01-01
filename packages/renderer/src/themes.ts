import { DEFAULT_RENDER_THEME, type ResolvedTheme } from './contract.js'
import {
  resolveRenderTheme,
  type RenderColorScheme,
  type RenderThemeInput
} from './styles.js'

/** Canonical light renderer defaults. All nested tokens are immutable. */
export const GRAPHORA_LIGHT_THEME: ResolvedTheme = DEFAULT_RENDER_THEME

const DARK = {
  backgroundColor: '#0f172a',
  node: { fill: '#7c96ff' },
  edge: { stroke: '#6b7a92' },
  label: { fill: '#e2e8f0' },
  edgeLabel: { fill: '#a3b1c6' },
  denseEdge: { opacity: 0.28 }
} satisfies RenderThemeInput

/** Dark renderer defaults. The engine picks matching interaction colors. */
export const GRAPHORA_DARK_THEME: ResolvedTheme = resolveRenderTheme(DARK)

/**
 * The theme on a page with this look. Any color in the theme was chosen for one
 * background, so such a theme looks the same everywhere.
 */
export function resolveThemeOnPage(
  theme: RenderThemeInput | undefined,
  scheme: RenderColorScheme
): ResolvedTheme {
  if (scheme === 'light' || namesColor(theme)) return resolveRenderTheme(theme)
  const { node, edge, label, edgeLabel, denseEdge } = theme ?? {}
  return resolveRenderTheme({
    ...theme,
    backgroundColor: DARK.backgroundColor,
    node: { ...node, ...DARK.node },
    edge: { ...edge, ...DARK.edge },
    label: { ...label, ...DARK.label },
    edgeLabel: { ...edgeLabel, ...DARK.edgeLabel },
    denseEdge: denseEdge ?? DARK.denseEdge
  })
}

/** Whether an app has chosen colors, so that the page does not choose them. */
export const namesColor = (theme: unknown): boolean =>
  typeof theme === 'object' && theme !== null
    ? Object.entries(theme).some(([key, value]) =>
        typeof value === 'string'
          ? /color|fill|stroke$/i.test(key)
          : namesColor(value)
      )
    : // A name of a theme is a mistake that has its own message.
      typeof theme === 'string'
