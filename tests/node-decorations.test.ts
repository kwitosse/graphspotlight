import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  createCanvasImageCache,
  createViewport,
  estimateLabelTextMetrics,
  freezeRenderSnapshot,
  resolveNodeStyle,
  resolveRenderLabelLayouts,
  type LoadedCanvasImage,
  type NodeBadge,
  type NodeStyleInput,
  type RenderLabel,
  type RenderNode,
  type RenderSnapshot,
  type ResolvedLabelStyle
} from '@graphspotlight/renderer'
import { NodeDecorations } from '@graphspotlight/renderer/internal'
import {
  WebGLGraphRenderer,
  createGraphRenderer
} from '@graphspotlight/renderer-webgl'
import { createGraphEngine } from '@graphspotlight/engine'

function drawing() {
  const texts: string[] = []
  const alphas: number[] = []
  const context = {
    globalAlpha: 1,
    ...Object.fromEntries(
      [
        'save',
        'restore',
        'transform',
        'translate',
        'scale',
        'setTransform',
        'beginPath',
        'rect',
        'clip',
        'clearRect',
        'fillRect',
        'moveTo',
        'lineTo',
        'closePath',
        'arc',
        'fill',
        'stroke',
        'quadraticCurveTo',
        'strokeText',
        'drawImage'
      ].map((name) => [name, vi.fn()])
    ),
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText(text: string) {
      texts.push(text)
      alphas.push(context.globalAlpha)
    }
  } as unknown as Record<string, ReturnType<typeof vi.fn>> & {
    globalAlpha: number
  }
  return { context, texts, alphas }
}

// One transparent pixel.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

function mount<N, E>(renderer: CanvasGraphRenderer<N, E>) {
  const surface = drawing()
  const createElement = () => ({
    style: {},
    width: 0,
    height: 0,
    parentNode: null,
    setAttribute() {},
    getContext: () => surface.context,
    toDataURL: () => PNG
  })
  renderer.mount({
    ownerDocument: { createElement },
    appendChild() {},
    removeChild() {}
  } as unknown as HTMLElement)
  renderer.resize({ width: 300, height: 200 })
  return surface
}

function nodeWith(style: NodeStyleInput, x = 0, id = `n${x}`): RenderNode {
  const attributes = {
    [GRAPHORA_STYLE_ATTRIBUTE]: style as Record<string, string>
  }
  const resolved = resolveNodeStyle({ id, attributes })
  return {
    id,
    key: id,
    position: { x, y: 0 },
    radius: 20,
    size: { width: 40, height: 40 },
    attributes,
    needsLayout: false,
    style: { ...resolved, radius: 20 }
  }
}

function snapshotOf(
  nodes: RenderNode[],
  labels: RenderLabel[] = []
): RenderSnapshot {
  return freezeRenderSnapshot({
    viewport: createViewport({ width: 300, height: 200 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes,
    edges: [],
    labels
  })
}

afterEach(() => vi.restoreAllMocks())

describe('icons and badges as node style', () => {
  it('draws badges with the opacity of the node and picks the node on them', () => {
    const renderer = new CanvasGraphRenderer({ interactionFadeMs: 0 })
    const { texts, alphas } = mount(renderer)
    const badges: readonly NodeBadge[] = [
      { text: 7, size: 16 },
      { position: 'bottom-left', color: '#16a34a' }
    ]
    renderer.render(snapshotOf([nodeWith({ badges, opacity: 0.3 })]))
    expect(texts).toEqual(['7'])
    expect(alphas).toEqual([0.3])
    // The node is centered at (150, 100) with radius 20, so 14.1 to the corner.
    expect(renderer.pick({ x: 169, y: 81 })).toMatchObject({ nodeId: 'n0' })
    expect(renderer.pick({ x: 173, y: 86 })?.type).toBe('canvas')
    expect(renderer.pick({ x: 169, y: 119 })?.type).toBe('canvas')
    renderer.destroy()
  })

  it('paints a node while only its badge is in the viewport', () => {
    const renderer = new CanvasGraphRenderer()
    const { texts } = mount(renderer)
    const node = nodeWith({ badges: [{ position: 'top-left', text: '9' }] })
    const base = snapshotOf([node])
    const at = (x: number) =>
      freezeRenderSnapshot({
        ...base,
        viewport: createViewport({
          width: 300,
          height: 200,
          center: { x, y: 0 }
        })
      })
    renderer.render(at(-171))
    expect(texts).toEqual(['9'])
    renderer.render(at(-200))
    expect(texts).toEqual(['9'])
    renderer.destroy()
  })

  it('writes icons and badges to SVG as vectors', () => {
    const renderer = new CanvasGraphRenderer()
    mount(renderer)
    renderer.render(
      snapshotOf([
        nodeWith({
          icon: 'm2 2h20v20H2z M4 4a1 1 0 012 0',
          iconColor: '#123456',
          badges: [
            { text: 'A&B', color: '#facc15' },
            { position: 'top-left', icon: 'server' }
          ]
        })
      ])
    )
    const { svg, omittedVisuals, containsRasterImages } = renderer.exportSvg({
      scope: 'graph'
    })
    expect(svg).toContain(
      'd="M2 2 L22 2 L22 22 L2 22 Z M4 4 A1 1 0 0 1 6 4" fill="#123456"'
    )
    expect(svg).toContain('>A&amp;B</text>')
    // Dark text on the yellow badge, light lines on the red one.
    expect(svg).toMatch(/fill="#0f172a">A&amp;B/)
    expect(svg).toContain('<polyline')
    expect(omittedVisuals).toEqual([])
    expect(containsRasterImages).toBe(false)
    renderer.destroy()
  })

  it('includes badges in the bounds of an export', () => {
    const renderer = new CanvasGraphRenderer()
    mount(renderer)
    const width = (style: NodeStyleInput) => {
      renderer.render(snapshotOf([nodeWith(style)]))
      return renderer.exportSvg({ scope: 'graph', padding: 0 }).width
    }
    expect(width({ badges: [{ text: '12345' }] })).toBeGreaterThan(
      width({}) + 20
    )
    renderer.destroy()
  })

  it('leaves out one bad badge or icon and says so once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const renderer = new CanvasGraphRenderer()
    const { texts } = mount(renderer)
    const style = {
      icon: 'M broken',
      badges: [{ position: 'middle', text: 'x' }, { text: 'ok' }]
    } as unknown as NodeStyleInput
    renderer.render(snapshotOf([nodeWith(style), nodeWith(style, 60)]))
    renderer.render(snapshotOf([nodeWith(style)]))
    expect(texts).toEqual(['ok', 'ok', 'ok'])
    await vi.dynamicImportSettled()
    expect(warn.mock.calls.map(([text]) => text)).toEqual([
      expect.stringContaining('position must be one of'),
      expect.stringContaining('does not know the icon "M broken"')
    ])
    renderer.destroy()
  })

  it('takes them from style rules and lets a node remove them', () => {
    const renderer = new CanvasGraphRenderer<{ risk: number }>()
    const render = vi.spyOn(renderer, 'render')
    const engine = createGraphEngine<{ risk: number }>({
      renderer,
      graph: {
        nodes: [
          { id: 'a', data: { risk: 3 } },
          {
            id: 'b',
            data: { risk: 0 },
            attributes: {
              [GRAPHORA_STYLE_ATTRIBUTE]: { icon: 'none', badges: [] }
            }
          }
        ]
      },
      styleRules: {
        nodes: [
          {
            id: 'risk',
            appearance: ({ data }) => ({
              node: { icon: 'server', badges: [{ text: data!.risk }] }
            })
          }
        ]
      }
    })
    mount(renderer)
    engine.render()
    const [a, b] = render.mock.lastCall![0].nodes
    expect(a.style).toMatchObject({ icon: 'server', badges: [{ text: 3 }] })
    expect(b.style).toMatchObject({ icon: 'none', badges: [] })
    expect(() =>
      createGraphEngine({
        renderer: new CanvasGraphRenderer(),
        graph: { nodes: [] },
        styleRules: {
          nodes: [
            {
              id: 'bad',
              appearance: {
                node: { badges: [{ size: -1 }] }
              }
            }
          ]
        }
      })
    ).toThrow('badge size')
    engine.destroy()
  })
})

describe('images as node style', () => {
  function images() {
    const pending = new Map<string, (image: LoadedCanvasImage) => void>()
    const cache = createCanvasImageCache({
      maxEntries: 2,
      load: (url) =>
        url === '/missing.png'
          ? Promise.reject(new Error('404'))
          : new Promise((resolve) => pending.set(url, resolve))
    })
    const load = async (url: string) => {
      await vi.waitFor(() => expect(pending.has(url)).toBe(true))
      pending.get(url)!({
        source: { url } as unknown as CanvasImageSource,
        width: 100,
        height: 50,
        exportReady: true
      })
    }
    return { cache, load }
  }

  it('shows an image once it has loaded and releases it on unmount', async () => {
    const { cache, load } = images()
    const renderer = new CanvasGraphRenderer({ images: cache })
    const { context } = mount(renderer)
    const invalidated = vi.fn()
    renderer.setInvalidationHandler(invalidated)
    const snapshot = snapshotOf([
      nodeWith({ image: '/a.png' }),
      nodeWith({ image: '/a.png', imageFit: 'contain' }, 60)
    ])
    renderer.render(snapshot)
    expect(cache.size).toBe(1)
    expect(context.drawImage).not.toHaveBeenCalled()
    expect(() => renderer.exportImage({ assets: 'error' })).toThrow('loading')

    await load('/a.png')
    await vi.waitFor(() => expect(invalidated).toHaveBeenCalled())
    renderer.render(snapshot)
    // 40 x 40 covered by a 2:1 image, then a 24 wide image inside the node.
    expect(context.drawImage.mock.calls.map((call) => call.slice(1))).toEqual([
      [110, 80, 80, 40],
      [198, 94, 24, 12]
    ])
    const svg = renderer.exportSvg({ scope: 'graph' })
    expect(svg.rasterVisualIds).toEqual([
      { ownerType: 'node', ownerId: 'n0' },
      { ownerType: 'node', ownerId: 'n60' }
    ])
    expect(renderer.exportImage().assetFallbacks).toBeUndefined()
    renderer.destroy()
    // The application still owns its cache.
    expect(() => cache.acquire('/a.png').dispose()).not.toThrow()
    cache.dispose()
  })

  it('shows the icon and reports the image when it cannot load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { cache } = images()
    const renderer = new CanvasGraphRenderer({ images: cache })
    const { context } = mount(renderer)
    const invalidated = vi.fn()
    renderer.setInvalidationHandler(invalidated)
    const snapshot = snapshotOf([
      nodeWith({ image: '/missing.png', icon: 'server' })
    ])
    renderer.render(snapshot)
    await vi.waitFor(() => expect(invalidated).toHaveBeenCalled())
    context.translate.mockClear()
    renderer.render(snapshot)
    expect(context.translate).toHaveBeenCalledWith(150, 100)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('/missing.png'))
    expect(renderer.exportImage().assetFallbacks).toEqual([
      {
        ownerType: 'node',
        ownerId: 'n0',
        reason: 'error',
        assetUrl: '/missing.png'
      }
    ])
    renderer.destroy()
  })

  it('makes room for the images in view when the cache is full', () => {
    const { cache } = images()
    const invalidate = vi.fn()
    const decorations = new NodeDecorations(invalidate, cache)
    const { context } = drawing()
    const nodes = ['/a', '/b', '/c'].map((image, index) =>
      nodeWith({ image }, index * 1000)
    )
    const paint = (x: number) =>
      decorations.paintAll(
        context as unknown as CanvasRenderingContext2D,
        {
          ...snapshotOf(nodes),
          viewport: createViewport({
            width: 300,
            height: 200,
            center: { x, y: 0 }
          })
        },
        nodes
      )
    paint(0)
    expect(decorations.images.peek('/a')).toBeDefined()
    expect(decorations.images.peek('/c')).toBeUndefined()
    paint(2000)
    expect(decorations.images.peek('/c')).toBeDefined()
    expect(decorations.images.peek('/b')).toBeDefined()
    decorations.images.destroy()
  })
})

describe('labels inside nodes', () => {
  function layout(
    style: Partial<ResolvedLabelStyle>,
    { zoom = 1, text = 'Payment service', fill = '#3f63f2' } = {},
    options = {}
  ) {
    const node: RenderNode = {
      ...nodeWith({ fill, shape: 'rounded-rect' }),
      boundary: 'rectangle',
      size: { width: 80, height: 40 }
    }
    const label: RenderLabel = {
      id: 'l',
      ownerType: 'node',
      ownerId: node.id,
      ownerKey: node.key,
      text,
      position: node.position,
      style: {
        ...DEFAULT_RENDER_THEME.label,
        placement: 'inside',
        ...style
      }
    }
    const snapshot = {
      ...snapshotOf([node], [label]),
      viewport: createViewport({ width: 300, height: 200, zoom })
    }
    return resolveRenderLabelLayouts(
      snapshot,
      estimateLabelTextMetrics,
      options
    ).labels
  }

  it.each([undefined, 'all', 'automatic', 'placement'] as const)(
    'centers and shortens the text in mode %s',
    (mode) => {
      const [label] = layout({}, {}, { mode, avoidNodeOverlap: true })
      expect(label.screenPoint).toEqual({ x: 150, y: 100 })
      expect(label.textLayout.lines).toHaveLength(1)
      expect(label.textLayout.lines[0].text).toMatch(/^Pay.*…$/)
      expect(label.textLayout.lines[0].width).toBeLessThanOrEqual(72)
      // White without a halo, because dark text is hard to read on blue.
      expect(label.style.fill).toBe('#ffffff')
      expect(label.haloWidth).toBe(0)
    }
  )

  it('shows more text when zoomed in or with more lines, and none when tiny', () => {
    const text = (labels: ReturnType<typeof layout>) =>
      labels.map((label) => label.textLayout.lines.map((line) => line.text))
    expect(text(layout({}, { zoom: 2 }))).toEqual([['Payment service']])
    expect(text(layout({ maxLines: 2 }))).toEqual([['Payment', 'service']])
    expect(layout({}, { zoom: 0.36 })).toEqual([])
  })

  it('keeps a color that reads well on the node', () => {
    const [label] = layout({ fill: '#7f1d1d' }, { fill: '#fef3c7' })
    expect(label.style.fill).toBe('#7f1d1d')
  })
})

it('says once that WebGL does not draw custom visuals', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const visuals = { node: () => null }
  createGraphRenderer({ renderer: 'webgl', visuals }).destroy?.()
  new WebGLGraphRenderer({ visuals } as object).destroy()
  expect(warn).toHaveBeenCalledTimes(1)
  expect(warn.mock.lastCall![0]).toContain('visuals')
  expect(createGraphRenderer({ visuals })).toBeInstanceOf(CanvasGraphRenderer)
  expect(warn).toHaveBeenCalledTimes(1)
})
