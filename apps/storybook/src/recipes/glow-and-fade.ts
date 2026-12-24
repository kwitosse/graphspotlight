import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  type InteractionStyleInput,
  type RenderThemeInput
} from '@graphspotlight/renderer'

/** `haloWidth` is the glow around an item, in graph units. */
const glow = (width: number): InteractionStyleInput => ({
  selection: { node: { haloWidth: width }, edge: { haloWidth: width / 2 } },
  hover: { node: { haloWidth: width }, edge: { haloWidth: width / 2 } }
})

/** The preset, with bolder text on the edges only. */
const withEdgeLabel = (theme: typeof GRAPHORA_LIGHT_THEME) =>
  ({
    ...theme,
    edgeLabel: { ...theme.edgeLabel, fontWeight: '600' }
  }) satisfies RenderThemeInput

const themes = {
  light: withEdgeLabel(GRAPHORA_LIGHT_THEME),
  dark: withEdgeLabel(GRAPHORA_DARK_THEME)
}

export function mountGlowAndFade(surface: HTMLElement, fadeMs: number) {
  const renderer = new CanvasGraphRenderer({ interactionFadeMs: fadeMs })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'shop', label: 'Shop', position: { x: -130, y: 0 } },
        { id: 'orders', label: 'Orders', position: { x: 0, y: -60 } },
        { id: 'stock', label: 'Stock', position: { x: 130, y: 0 } },
        { id: 'payments', label: 'Payments', position: { x: 0, y: 70 } }
      ],
      edges: [
        { id: 'buy', source: 'shop', target: 'orders', label: 'buys' },
        { id: 'reserve', source: 'orders', target: 'stock', label: 'reserves' },
        { id: 'pay', source: 'shop', target: 'payments', label: 'pays' }
      ].map((edge) => ({ ...edge, directed: true }))
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: themes.light,
    interactionStyles: glow(6)
  })
  engine.mount(surface)
  engine.render()

  return {
    setGlow: (width: number) => engine.setInteractionStyles(glow(width)),
    setTheme: (theme: keyof typeof themes) => engine.setTheme(themes[theme]),
    select: (id: string) =>
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [id]
      }),
    destroy: () => engine.destroy()
  }
}
