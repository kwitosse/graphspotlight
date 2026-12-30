import {
  createEmberTheme,
  createFjordTheme,
  createGraphiteTheme,
  createMeadowTheme,
  createOrchidTheme,
  type InteractionStyleInput,
  type RenderThemeInput,
  type VisualPalette
} from '@graphspotlight/renderer'

export type Mode = 'light' | 'dark'

/**
 * Follows the notebook, not the operating system: JupyterLab, VS Code, Colab
 * and marimo have their own switch for the dark mode.
 */
export function detectMode(host: HTMLElement): Mode {
  const { body, documentElement: root } = host.ownerDocument
  const jupyter = body.dataset.jpThemeLight
  if (jupyter) return jupyter === 'false' ? 'dark' : 'light'
  if (
    body.matches(
      '.vscode-dark, .vscode-high-contrast:not(.vscode-high-contrast-light)'
    )
  )
    return 'dark'
  if (body.matches('.vscode-light, .vscode-high-contrast-light')) return 'light'
  const named = root.getAttribute('theme') ?? root.dataset.theme
  if (named === 'dark' || named === 'light') return named
  for (const element of [body, root]) {
    if (element.matches('.dark, .dark-theme')) return 'dark'
    if (element.matches('.light, .light-theme')) return 'light'
  }
  for (
    let element: Element | null = host;
    element;
    element =
      element.parentElement ??
      (element.getRootNode() as Partial<ShadowRoot>).host ??
      null
  ) {
    const { backgroundColor } = getComputedStyle(element)
    const channels = backgroundColor.match(/[\d.]+/g)?.map(Number)
    if (!channels || channels.length < 3 || channels[3] === 0) continue
    const [red, green, blue] = channels as [number, number, number]
    // rgb() counts to 255, color(srgb …) to 1.
    const middle = backgroundColor.startsWith('rgb') ? 128 : 0.5
    return red * 0.299 + green * 0.587 + blue * 0.114 < middle
      ? 'dark'
      : 'light'
  }
  return getComputedStyle(root).colorScheme.includes('dark') &&
    matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export function watchMode(host: HTMLElement, changed: () => void): () => void {
  const { body, documentElement } = host.ownerDocument
  const observer = new MutationObserver(changed)
  for (const element of [body, documentElement])
    observer.observe(element, {
      attributes: true,
      attributeFilter: ['class', 'theme', 'data-theme', 'data-jp-theme-light']
    })
  const system = matchMedia('(prefers-color-scheme: dark)')
  system.addEventListener('change', changed)
  return () => {
    observer.disconnect()
    system.removeEventListener('change', changed)
  }
}

// The colors of the GraphSpotlight playground: two sets with the same order of
// hues, each checked for color blindness against its background.
const PALETTE: Record<Mode, readonly string[]> = {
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
const OTHER: Record<Mode, string> = {
  light: '#8a94a8',
  dark: '#77839a'
}
/** Low to high. High values stand out from the background in both modes. */
const RANGE: Record<Mode, readonly [string, string]> = {
  light: ['#93bdf0', '#123f82'],
  dark: ['#2f5590', '#a9d1ff']
}

const SURFACE: Record<Mode, string> = {
  light: '#ffffff',
  dark: '#111723'
}

const THEMES = {
  ember: createEmberTheme,
  fjord: createFjordTheme,
  graphite: createGraphiteTheme,
  meadow: createMeadowTheme,
  orchid: createOrchidTheme
}
export type PaletteName = 'default' | keyof typeof THEMES

/** Every color of the view, for one palette in one mode. */
export interface Colors {
  readonly mode: Mode
  readonly groups: readonly string[]
  /** Items without a color of their own. */
  readonly other: string
  readonly range: readonly [string, string]
  readonly surface: string
  readonly edge: string
  readonly text: string
  readonly quiet: string
  /** The outline of an active item, and a softer one for its neighbors. */
  readonly accent: string
  readonly near: string
  /** For the ready-made looks. */
  readonly visuals: VisualPalette
}

export function getColors(
  palette: PaletteName = 'default',
  mode: Mode
): Colors {
  const dark = mode === 'dark'
  if (palette === 'default') {
    const text = dark ? '#e8edf7' : '#1b2540'
    const mutedText = dark ? '#a3aec3' : '#5a6680'
    return {
      mode,
      groups: PALETTE[mode],
      other: OTHER[mode],
      range: RANGE[mode],
      surface: SURFACE[mode],
      edge: dark ? '#64738f' : '#a3aec3',
      text,
      quiet: dark ? '#77839a' : '#8a94a8',
      accent: dark ? '#ffffff' : '#101932',
      near: dark ? '#b6c1d2' : '#52607a',
      visuals: {
        colors: PALETTE[mode],
        surface: {
          fill: dark ? '#1b2436' : '#ffffff',
          border: dark ? '#3d4a63' : '#cfd7e4',
          text,
          mutedText
        }
      }
    }
  }
  const { colors, surface, status, theme } = THEMES[palette](mode)
  return {
    mode,
    groups: colors,
    other: OTHER[mode],
    range: [
      mix(colors[0]!, theme.backgroundColor!, 0.4),
      mix(colors[0]!, surface.text, 0.65)
    ],
    surface: theme.backgroundColor!,
    edge: mix(theme.edge.stroke, theme.backgroundColor!, 0.75),
    text: surface.text,
    quiet: surface.mutedText,
    accent: surface.text,
    near: surface.mutedText,
    visuals: { colors, surface, status }
  }
}

/** A share of the first color on the second one. Both are `#rrggbb`. */
export function mix(color: string, back: string, share: number): string {
  const read = (hex: string) =>
    [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
  const under = read(back)
  return `#${read(color)
    .map((value, index) =>
      Math.round(value * share + under[index]! * (1 - share))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

export function renderTheme(colors: Colors, large: boolean): RenderThemeInput {
  return {
    backgroundColor: colors.surface,
    node: {
      fill: colors.groups[0]!,
      stroke: colors.surface,
      strokeWidth: large ? 0.5 : 2,
      // Larger dots would cover the edges, and all nodes would look the same.
      ...(large && { minSize: 2 })
    },
    edge: {
      stroke: colors.edge,
      strokeWidth: large ? 0.75 : 1.5,
      opacity: large ? 0.5 : 1,
      // Hundreds of arrowheads would hide the nodes.
      arrow: { end: !large, size: 7 }
    },
    label: {
      fill: colors.text,
      fontSize: 12,
      fontWeight: '500',
      maxWidth: 130,
      maxLines: 2
    }
  }
}

export function interactionStyles({
  accent,
  near,
  quiet,
  surface
}: Colors): InteractionStyleInput {
  return {
    dimmed: {
      node: { opacity: 0.2 },
      edge: { opacity: 0.15 },
      label: { fill: quiet }
    },
    highlight: {
      node: { stroke: surface, strokeWidth: 2 },
      edge: { stroke: near, strokeWidth: 2 }
    },
    hover: {
      node: { stroke: accent, strokeWidth: 2.5 },
      edge: { stroke: accent, strokeWidth: 2.5 }
    },
    focus: {
      node: { stroke: accent, strokeWidth: 3 },
      edge: { stroke: accent, strokeWidth: 3 }
    },
    selection: {
      node: { stroke: accent, strokeWidth: 3.5 },
      edge: { stroke: accent, strokeWidth: 3 }
    }
  }
}

/** The bars and tables around the picture follow a palette of its own ground. */
export function paintFrame(
  { style }: HTMLElement,
  palette: PaletteName | undefined,
  { surface, text }: Colors
) {
  for (const [name, value] of Object.entries({ surface, ink: text }))
    if (palette && palette !== 'default')
      style.setProperty(`--gs-${name}`, value)
    else style.removeProperty(`--gs-${name}`)
}
