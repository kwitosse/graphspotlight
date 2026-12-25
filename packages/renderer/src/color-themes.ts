import type { ResolvedTheme } from './contract.js'
import {
  resolveRenderTheme,
  type InteractionStyleInput,
  type RenderColorScheme
} from './styles.js'

/** A ready-made set of colors. Every color is a `#rrggbb` string. */
export interface GraphColorTheme {
  readonly mode: RenderColorScheme
  /** Pass as `theme`. Sizes, shapes and fonts are the built-in ones. */
  readonly theme: ResolvedTheme
  /** Pass as `interactionStyles`. Only colors, so widths and glow stay. */
  readonly interactionStyles: InteractionStyleInput
  /**
   * Six fills for groups or categories, in a fixed order. They stay apart with
   * a color vision deficiency. The first one is the color of a plain node.
   */
  readonly colors: readonly string[]
  /** Always add a symbol or a word, so that the color is not the only sign. */
  readonly status: {
    readonly good: string
    readonly warning: string
    readonly critical: string
  }
  /** For cards, tooltips and panels next to the graph. */
  readonly surface: {
    readonly fill: string
    /** A soft line. Do not use it for anything that has to be seen. */
    readonly border: string
    readonly text: string
    readonly mutedText: string
  }
}

interface Tokens extends Pick<GraphColorTheme, 'colors' | 'surface'> {
  readonly background: string
  readonly edge: string
  readonly highlight: string
  readonly focus: string
  readonly selection: string
}

const STATUS = {
  light: { good: '#0b7f63', warning: '#9a6400', critical: '#a01818' },
  dark: { good: '#58dc8a', warning: '#f5a524', critical: '#f76d5e' }
}

const created = new WeakMap<Tokens, GraphColorTheme>()

/** One object for each theme and mode, so that a call during render is stable. */
function colorTheme(
  tokens: Readonly<Record<RenderColorScheme, Tokens>>,
  mode: RenderColorScheme
): GraphColorTheme {
  if (mode !== 'light' && mode !== 'dark')
    throw new TypeError('Color theme mode must be light or dark.')
  const colors = tokens[mode]
  let result = created.get(colors)
  if (result === undefined) {
    result = createColorTheme(colors, mode)
    created.set(colors, result)
  }
  return result
}

function createColorTheme(
  tokens: Tokens,
  mode: RenderColorScheme
): GraphColorTheme {
  const { colors, surface, highlight } = tokens
  const line = (stroke: string) =>
    Object.freeze({
      node: Object.freeze({ stroke }),
      edge: Object.freeze({ stroke })
    })
  const label = (fill: string) =>
    Object.freeze({ label: Object.freeze({ fill }) })
  return Object.freeze({
    mode,
    theme: resolveRenderTheme({
      backgroundColor: tokens.background,
      node: { fill: colors[0] },
      edge: { stroke: tokens.edge },
      label: { fill: surface.text },
      edgeLabel: { fill: surface.mutedText }
    }),
    interactionStyles: Object.freeze({
      dimmed: label(surface.mutedText),
      highlight: Object.freeze({ ...line(highlight), ...label(surface.text) }),
      hover: line(highlight),
      focus: line(tokens.focus),
      selection: line(tokens.selection),
      drag: Object.freeze({ node: Object.freeze({ stroke: highlight }) })
    }),
    colors: Object.freeze([...colors]),
    status: Object.freeze({ ...STATUS[mode] }),
    surface: Object.freeze({ ...surface })
  })
}

const FJORD = {
  light: {
    background: '#f6fafb',
    edge: '#6f8a94',
    colors: ['#0081a1', '#8484e3', '#197122', '#b98300', '#c4586b', '#823d7b'],
    highlight: '#00366b',
    focus: '#810000',
    selection: '#571b9d',
    surface: {
      fill: '#ffffff',
      border: '#c3d3d9',
      text: '#12303b',
      mutedText: '#4b6671'
    }
  },
  dark: {
    background: '#0c1a21',
    edge: '#63818d',
    colors: ['#00a3b7', '#7877d5', '#51d7ba', '#d59826', '#cd5f6b', '#d194ee'],
    highlight: '#affbff',
    focus: '#ffbf74',
    selection: '#d5caff',
    surface: {
      fill: '#142730',
      border: '#2f4853',
      text: '#e3f1f5',
      mutedText: '#9db7c1'
    }
  }
}

const MEADOW = {
  light: {
    background: '#f8faf4',
    edge: '#78886f',
    colors: ['#00a267', '#006e87', '#a17f00', '#985150', '#6c72d6', '#ce6aab'],
    highlight: '#2f5900',
    focus: '#690117',
    selection: '#400b91',
    surface: {
      fill: '#ffffff',
      border: '#cbd5c3',
      text: '#1f2f1c',
      mutedText: '#566650'
    }
  },
  dark: {
    background: '#121a14',
    edge: '#6f836f',
    colors: ['#18b071', '#29bce2', '#d9ba30', '#e37b3c', '#687de0', '#bc63a1'],
    highlight: '#43fde1',
    focus: '#ffd7a9',
    selection: '#acd0ff',
    surface: {
      fill: '#1c281f',
      border: '#394a3c',
      text: '#e8f2e6',
      mutedText: '#a6b9a5'
    }
  }
}

const EMBER = {
  light: {
    background: '#fdf8f3',
    edge: '#97806f',
    colors: ['#be4805', '#a38d07', '#9b225f', '#008973', '#408fef', '#ca63b7'],
    highlight: '#6f0022',
    focus: '#433fbc',
    selection: '#6c0686',
    surface: {
      fill: '#ffffff',
      border: '#e0d0c3',
      text: '#3a2418',
      mutedText: '#71594a'
    }
  },
  dark: {
    background: '#1d1512',
    edge: '#8c7568',
    colors: ['#ea6e3f', '#cab118', '#fe8cbb', '#009f82', '#27aafe', '#b562c3'],
    highlight: '#ffc096',
    focus: '#aab8ff',
    selection: '#ffd6ff',
    surface: {
      fill: '#2b201b',
      border: '#4e3d34',
      text: '#f7ebe3',
      mutedText: '#c2aa9c'
    }
  }
}

const ORCHID = {
  light: {
    background: '#fcf8fc',
    edge: '#8c7b91',
    colors: ['#a654be', '#5142af', '#a41b54', '#4e8bf8', '#008b7b', '#c67e00'],
    highlight: '#5c0065',
    focus: '#782400',
    selection: '#1d1694',
    surface: {
      fill: '#ffffff',
      border: '#dacedd',
      text: '#321d38',
      mutedText: '#6a566f'
    }
  },
  dark: {
    background: '#1a1220',
    edge: '#84718c',
    colors: ['#d474d4', '#7b6ae2', '#dd515f', '#0aa5fe', '#00df9d', '#f78700'],
    highlight: '#ffd8ff',
    focus: '#fcc047',
    selection: '#bcc0ff',
    surface: {
      fill: '#281d30',
      border: '#493a53',
      text: '#f5eaf8',
      mutedText: '#bba8c3'
    }
  }
}

const GRAPHITE = {
  light: {
    background: '#fafafa',
    edge: '#83868d',
    colors: ['#6c7480', '#0055a0', '#a34500', '#31a16f', '#b78621', '#7e386e'],
    highlight: '#04259b',
    focus: '#830000',
    selection: '#55006a',
    surface: {
      fill: '#ffffff',
      border: '#d3d5d9',
      text: '#25272b',
      mutedText: '#5d6067'
    }
  },
  dark: {
    background: '#161718',
    edge: '#777b82',
    colors: ['#959aa1', '#4d79c3', '#cf7330', '#3fd1bd', '#bfb24a', '#a85b92'],
    highlight: '#a9c4ff',
    focus: '#ffc786',
    selection: '#ffd6ff',
    surface: {
      fill: '#222426',
      border: '#404347',
      text: '#eeeff1',
      mutedText: '#aeb2b8'
    }
  }
}

/** Cool teal on a pale blue or deep sea background. */
export function createFjordTheme(mode: RenderColorScheme): GraphColorTheme {
  return colorTheme(FJORD, mode)
}

/** Fresh green on a leafy white or forest background. */
export function createMeadowTheme(mode: RenderColorScheme): GraphColorTheme {
  return colorTheme(MEADOW, mode)
}

/** Warm orange on cream or dark brown. */
export function createEmberTheme(mode: RenderColorScheme): GraphColorTheme {
  return colorTheme(EMBER, mode)
}

/** Bright violet on a soft white or night purple background. */
export function createOrchidTheme(mode: RenderColorScheme): GraphColorTheme {
  return colorTheme(ORCHID, mode)
}

/** Quiet gray nodes, so that only the groups and active items have a color. */
export function createGraphiteTheme(mode: RenderColorScheme): GraphColorTheme {
  return colorTheme(GRAPHITE, mode)
}
