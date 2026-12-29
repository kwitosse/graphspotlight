import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  DEFAULT_RENDER_THEME,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  renderColorScheme,
  resolveEdgeStyle,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme,
  type RenderColorScheme,
  type RenderSnapshot,
  type ResolvedTheme
} from '@graphspotlight/renderer'
import { HALO_OPACITY } from '@graphspotlight/renderer/internal'
import {
  buildWebGLScene,
  NODE_INSTANCE_FLOATS
} from '../packages/renderer-webgl/src/scene.js'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const value = parseInt(color.slice(index, index + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

const themes: readonly [RenderColorScheme, ResolvedTheme][] = [
  ['light', GRAPHORA_LIGHT_THEME],
  ['dark', GRAPHORA_DARK_THEME]
]

describe('contrast of the built-in look', () => {
  it.each(themes)('keeps every %s color readable', (scheme, theme) => {
    const { backgroundColor } = theme
    expect(contrast(theme.node.fill, backgroundColor)).toBeGreaterThan(3)
    expect(contrast(theme.edge.stroke, backgroundColor)).toBeGreaterThan(3)
    expect(contrast(theme.label.fill, backgroundColor)).toBeGreaterThan(4.5)
    expect(contrast(theme.edgeLabel!.fill, backgroundColor)).toBeGreaterThan(
      4.5
    )
    const styles = resolveInteractionStyles({}, 'merge', scheme)
    for (const state of ['highlight', 'hover', 'focus', 'selection'] as const) {
      expect(
        contrast(styles[state].node!.stroke!, backgroundColor)
      ).toBeGreaterThan(4.5)
      expect(
        contrast(styles[state].edge!.stroke!, backgroundColor)
      ).toBeGreaterThan(4.5)
    }
    for (const state of ['dimmed', 'highlight'] as const)
      expect(
        contrast(styles[state].label!.fill!, backgroundColor)
      ).toBeGreaterThan(4.5)
  })
})

describe('color scheme of a theme', () => {
  it('follows the background, or the label color on a see-through one', () => {
    const scheme = (backgroundColor: string, fill?: string) =>
      renderColorScheme(
        resolveRenderTheme({ backgroundColor, label: fill ? { fill } : {} })
      )
    expect(scheme('#ffffff')).toBe('light')
    expect(scheme('#111')).toBe('dark')
    expect(scheme('transparent')).toBe('light')
    expect(scheme('transparent', '#f8fafc')).toBe('dark')
  })

  it('switches the built-in interaction colors with the theme and keeps overrides', () => {
    const engine = createGraphEngine({
      interactionStyles: { hover: { node: { strokeWidth: 9 } } }
    })
    const light = engine.getInteractionStyles()
    engine.setTheme(GRAPHORA_DARK_THEME)
    const dark = engine.getInteractionStyles()
    expect(dark.selection.node?.stroke).not.toBe(light.selection.node?.stroke)
    expect(dark.hover.node?.strokeWidth).toBe(9)
    engine.setInteractionStyles({ hover: { node: { strokeWidth: 7 } } })
    engine.setTheme(GRAPHORA_LIGHT_THEME)
    expect(engine.getInteractionStyles().hover.node?.strokeWidth).toBe(7)
    expect(engine.getInteractionStyles().selection).toEqual(light.selection)
    engine.setTheme(GRAPHORA_DARK_THEME)
    engine.resetInteractionStyles()
    expect(engine.getInteractionStyles()).toBe(dark)
    engine.destroy()
  })
})

describe('node outline', () => {
  const stroke = (fill: string, theme = DEFAULT_RENDER_THEME) =>
    resolveNodeStyle({
      id: 'a',
      theme,
      attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill } }
    }).stroke

  it('has the background color and separates overlapping nodes', () => {
    expect(resolveNodeStyle({ id: 'a' }).stroke).toBe('#ffffff')
    expect(resolveRenderTheme({ backgroundColor: '#fef3c7' }).node.stroke).toBe(
      '#fef3c7'
    )
    expect(stroke('#f59e0b')).toBe('#ffffff')
  })

  it('keeps nodes visible whose fill is close to the background', () => {
    const outline = DEFAULT_RENDER_THEME.edge.stroke
    expect(stroke('#ffffff')).toBe(outline)
    expect(stroke('#dbeafe')).toBe(outline)
    expect(stroke('transparent')).toBe(outline)
    expect(stroke('#ffffff', GRAPHORA_DARK_THEME)).toBe('#0f172a')
    const theme = resolveRenderTheme({ node: { fill: '#f8fafc' } })
    expect(resolveNodeStyle({ id: 'a', theme }).stroke).toBe(outline)
  })

  it('leaves an authored outline alone', () => {
    expect(
      resolveNodeStyle({
        id: 'a',
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#ffffff', stroke: '#ffffff' }
        }
      }).stroke
    ).toBe('#ffffff')
    const theme = resolveRenderTheme({ node: { stroke: '#123456' } })
    expect(stroke('#ffffff', theme)).toBe('#123456')
  })
})

describe('width of an active item', () => {
  const width = (
    own: number,
    interaction: Parameters<typeof mergeInteractionRenderState>[0],
    styles: Parameters<typeof resolveInteractionStyles>[0] = {}
  ) =>
    resolveEdgeStyle({
      id: 'ab',
      style: { strokeWidth: own },
      interaction: mergeInteractionRenderState(interaction),
      interactionStyles: resolveInteractionStyles(styles)
    }).strokeWidth

  it('grows a thin line and keeps a line that is wide because of its data', () => {
    for (const state of [
      { hoveredEdgeId: 'ab' },
      { highlightedEdgeIds: ['ab'] },
      { selectedEdgeIds: ['ab'] },
      { selectedEdgeIds: ['ab'], focusedEdgeId: 'ab' }
    ]) {
      expect(width(1, state)).toBeGreaterThan(1)
      expect(width(12, state)).toBe(12)
    }
    expect(
      resolveNodeStyle({
        id: 'a',
        style: { strokeWidth: 8 },
        interaction: mergeInteractionRenderState({ selectedNodeIds: ['a'] })
      }).strokeWidth
    ).toBe(8)
  })

  it('uses a width from the application as it is', () => {
    const selected = { selectedEdgeIds: ['ab'] }
    expect(
      width(12, selected, { selection: { edge: { strokeWidth: 4 } } })
    ).toBe(4)
    expect(
      width(12, selected, { selection: { edge: { stroke: '#be185d' } } })
    ).toBe(12)
  })
})

describe('edge labels', () => {
  const style = (theme: ResolvedTheme) =>
    resolveLabelStyle({ ownerType: 'edge', ownerId: 'ab', theme })

  it('are quieter than node labels and follow label overrides', () => {
    expect(style(DEFAULT_RENDER_THEME)).toMatchObject({
      fontSize: 11,
      fill: '#526077'
    })
    expect(
      style(resolveRenderTheme({ label: { fontSize: 15, fill: '#111111' } }))
    ).toMatchObject({ fontSize: 15, fill: '#111111' })
    expect(
      style(
        resolveRenderTheme({
          label: { fontSize: 15 },
          edgeLabel: { fontSize: 9 }
        })
      ).fontSize
    ).toBe(9)
  })

  it('fall back to the label style of a snapshot without edgeLabel', () => {
    const { edgeLabel, ...legacy } = DEFAULT_RENDER_THEME
    expect(edgeLabel).toBeDefined()
    expect(style(legacy)).toEqual(legacy.label)
  })
})

function snapshotOf(
  edge: Record<string, unknown> = {},
  interaction = {}
): RenderSnapshot {
  let latest: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -60, y: 0 } },
        { id: 'b', position: { x: 60, y: 0 } }
      ],
      edges: [
        {
          id: 'ab',
          source: 'a',
          target: 'b',
          directed: true,
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: edge as never }
        }
      ]
    },
    viewport: createViewport({ width: 300, height: 200 }),
    interaction: mergeInteractionRenderState(interaction),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        latest = snapshot
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return latest!
}

describe('glow of active items', () => {
  it('adds one translucent instance below the node in WebGL', () => {
    const colors = createColorResolver()
    const plain = buildWebGLScene(snapshotOf(), colors)
    const scene = buildWebGLScene(
      snapshotOf({}, { selectedNodeIds: ['a'] }),
      colors
    )
    expect(plain.nodeCount).toBe(2)
    expect(scene.nodeCount).toBe(3)
    const [halo, body] = [0, 1].map((index) =>
      scene.nodes.slice(
        index * NODE_INSTANCE_FLOATS,
        (index + 1) * NODE_INSTANCE_FLOATS
      )
    )
    expect(halo[5]).toBe(body[5] + 8)
    expect(halo[9]).toBe(0)
    expect(halo[13]).toBeCloseTo(HALO_OPACITY)
  })
})

describe('interaction fade', () => {
  let frames: ((time: number) => void)[]
  let reduced: boolean
  let draws: number

  beforeEach(() => {
    frames = []
    reduced = false
    draws = 0
  })
  afterEach(() => vi.restoreAllMocks())

  /** Enough of a page to mount the renderer and step its animation frames. */
  function page() {
    const view = {
      devicePixelRatio: 1,
      requestAnimationFrame: (callback: (time: number) => void) =>
        frames.push(callback),
      cancelAnimationFrame: () => {
        frames = []
      },
      matchMedia: () => ({
        matches: reduced,
        addEventListener() {},
        removeEventListener() {}
      })
    }
    const document = {
      defaultView: view,
      createElement: () => canvas()
    }
    function canvas() {
      const context = new Proxy(
        {},
        {
          get: (target: Record<string, unknown>, key: string) =>
            key in target
              ? target[key]
              : key === 'measureText'
                ? () => ({ width: 10 })
                : key === 'drawImage'
                  ? () => draws++
                  : () => undefined
        }
      )
      return {
        ownerDocument: document,
        width: 0,
        height: 0,
        style: {},
        parentNode: null,
        setAttribute() {},
        getContext: () => context
      }
    }
    return {
      ownerDocument: document,
      appendChild() {},
      removeChild() {}
    } as unknown as HTMLElement
  }

  function mounted(options = {}) {
    const renderer = new CanvasGraphRenderer(options)
    renderer.mount(page())
    renderer.resize({ width: 300, height: 200 })
    renderer.render(snapshotOf())
    draws = 0
    return renderer
  }
  const hovered = () => snapshotOf({}, { hoveredNodeId: 'a' })

  it('blends into a new interaction state and ends', () => {
    const renderer = mounted()
    renderer.resize({ width: 300, height: 200 })
    renderer.render(hovered())
    expect(frames).toHaveLength(1)
    for (const time of [0, 70, 140]) frames.pop()!(time)
    expect(frames).toHaveLength(0)
    expect(draws).toBeGreaterThan(4)
    renderer.render(hovered())
    expect(frames).toHaveLength(0)
    renderer.destroy()
  })

  it('stops when the camera moves', () => {
    const renderer = mounted()
    renderer.render(hovered())
    const snapshot = hovered()
    renderer.render({
      ...snapshot,
      viewport: { ...snapshot.viewport, zoom: 2 }
    })
    expect(frames).toHaveLength(0)
    renderer.destroy()
  })

  it('changes at once for reduced motion or a duration of zero', () => {
    reduced = true
    const renderer = mounted()
    renderer.render(hovered())
    expect(draws).toBe(0)
    renderer.destroy()
    reduced = false
    const immediate = mounted({ interactionFadeMs: 0 })
    immediate.render(hovered())
    expect(draws).toBe(0)
    immediate.destroy()
    expect(() => new CanvasGraphRenderer({ interactionFadeMs: -1 })).toThrow(
      RangeError
    )
  })
})

describe('edges of dense graphs', () => {
  const drawn = (
    edgeCount: number,
    {
      theme,
      first = {},
      interaction = {}
    }: {
      theme?: Parameters<typeof resolveRenderTheme>[0]
      first?: Record<string, unknown>
      interaction?: Parameters<typeof mergeInteractionRenderState>[0]
    } = {}
  ) => {
    let latest: RenderSnapshot | undefined
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', position: { x: 0, y: 0 } },
          { id: 'b', position: { x: 90, y: 0 } }
        ],
        edges: Array.from({ length: edgeCount }, (_, index) => ({
          id: `e${index}`,
          source: 'a',
          target: 'b',
          ...(index === 0 && {
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: first as never }
          })
        }))
      },
      theme,
      interaction: mergeInteractionRenderState(interaction),
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render: (snapshot) => {
          latest = snapshot
        },
        pick: () => null
      }
    })
    engine.render()
    const styles = () => latest!.edges.map(({ style }) => style)
    return { engine, styles }
  }

  it('fade and get smaller arrows only as their number rises', () => {
    const [small, medium, large] = [150, 600, 4000].map(
      (count) => drawn(count).styles()[1]
    )
    expect(small).toEqual(DEFAULT_RENDER_THEME.edge)
    const { opacity, arrowSize } = DEFAULT_RENDER_THEME.denseEdge!
    expect(large.opacity).toBeCloseTo(opacity)
    expect(large.arrow.size).toBeCloseTo(arrowSize)
    for (const read of [
      (style: typeof large) => style.opacity,
      (style: typeof large) => style.arrow.size
    ]) {
      expect(read(medium)).toBeLessThan(read(small))
      expect(read(medium)).toBeGreaterThan(read(large))
    }
    expect(large).toMatchObject({
      stroke: small.stroke,
      strokeWidth: small.strokeWidth
    })
  })

  it('leave edges with a look of their own and active edges alone', () => {
    const [own, other] = drawn(500, { first: { stroke: '#b91c1c' } }).styles()
    expect(own).toMatchObject({ opacity: 1, arrow: { size: 8 } })
    expect(other.opacity).toBeLessThan(1)
    // A shape says nothing about how strong an edge should look.
    expect(drawn(500, { first: { shape: 'curve' } }).styles()[0].opacity).toBe(
      other.opacity
    )
    const [hovered] = drawn(500, {
      interaction: { hoveredEdgeId: 'e0' }
    }).styles()
    expect(hovered).toMatchObject({ opacity: 1, arrow: { size: 8 } })
  })

  it('stay behind when another edge is highlighted', () => {
    const [active, dimmed] = drawn(4000, {
      interaction: { highlightedEdgeIds: ['e0'] }
    }).styles()
    expect(active.opacity).toBe(1)
    expect(dimmed.opacity).toBeLessThan(DEFAULT_RENDER_THEME.denseEdge!.opacity)
  })

  it('follow the theme', () => {
    const style = (theme: Parameters<typeof resolveRenderTheme>[0]) =>
      drawn(4000, { theme }).styles()[1]
    expect(style({ denseEdge: false }).opacity).toBe(1)
    expect(style({ denseEdge: { opacity: 0.6 } }).opacity).toBeCloseTo(0.6)
    expect(style({ edge: { opacity: 0.8 } })).toMatchObject({
      opacity: 0.8,
      arrow: { size: DEFAULT_RENDER_THEME.denseEdge!.arrowSize }
    })
    expect(style(GRAPHORA_DARK_THEME).opacity).toBeCloseTo(
      GRAPHORA_DARK_THEME.denseEdge!.opacity
    )
    expect(
      style({
        ...GRAPHORA_DARK_THEME,
        edge: { ...GRAPHORA_DARK_THEME.edge, opacity: 0.8 }
      }).opacity
    ).toBe(0.8)
  })

  it('change with a new theme and with new edges', () => {
    const { engine, styles } = drawn(150)
    engine.setTheme({ edge: { stroke: '#123456' }, node: { fill: '#654321' } })
    engine.render()
    expect(styles()[1]).toMatchObject({ stroke: '#123456', opacity: 1 })
    engine.store.applyBatch([
      { type: 'add-edge', edge: { id: 'new', source: 'b', target: 'a' } }
    ])
    engine.render()
    expect(styles()[1].opacity).toBeLessThan(1)
    engine.destroy()
  })
})
