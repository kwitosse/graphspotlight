import type {
  InteractionStyleInput,
  RenderThemeInput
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
export const PALETTE: Record<Mode, readonly string[]> = {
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
export const OTHER: Record<Mode, string> = {
  light: '#8a94a8',
  dark: '#77839a'
}
/** Low to high. High values stand out from the background in both modes. */
export const RANGE: Record<Mode, readonly [string, string]> = {
  light: ['#93bdf0', '#123f82'],
  dark: ['#2f5590', '#a9d1ff']
}

export const SURFACE: Record<Mode, string> = {
  light: '#ffffff',
  dark: '#111723'
}

export function renderTheme(mode: Mode, large: boolean): RenderThemeInput {
  const dark = mode === 'dark'
  return {
    backgroundColor: SURFACE[mode],
    node: {
      fill: PALETTE[mode][0]!,
      stroke: SURFACE[mode],
      strokeWidth: large ? 0.5 : 2,
      // Larger dots would cover the edges, and all nodes would look the same.
      ...(large && { minSize: 2 })
    },
    edge: {
      stroke: dark ? '#64738f' : '#a3aec3',
      strokeWidth: large ? 0.75 : 1.5,
      opacity: large ? 0.5 : 1,
      // Hundreds of arrowheads would hide the nodes.
      arrow: { end: !large, size: 7 }
    },
    label: {
      fill: dark ? '#e8edf7' : '#1b2540',
      fontSize: 12,
      fontWeight: '500',
      maxWidth: 130,
      maxLines: 2
    }
  }
}

export function interactionStyles(mode: Mode): InteractionStyleInput {
  const dark = mode === 'dark'
  const accent = dark ? '#ffffff' : '#101932'
  const edge = dark ? '#b6c1d2' : '#52607a'
  return {
    dimmed: {
      node: { opacity: 0.2 },
      edge: { opacity: 0.15 },
      label: { fill: dark ? '#77839a' : '#8a94a8' }
    },
    highlight: {
      node: { stroke: SURFACE[mode], strokeWidth: 2 },
      edge: { stroke: edge, strokeWidth: 2 }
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
