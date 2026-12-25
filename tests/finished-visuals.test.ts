import { describe, expect, it } from 'vitest'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  GRAPHORA_DARK_THEME,
  SlimCanvasGraphRenderer,
  createActivityRingsVisual,
  createAvatarVisual,
  createBarsVisual,
  createCanvasImageCache,
  createCardVisual,
  createChevronEdgeVisual,
  createCometEdgeVisual,
  createDoubleEdgeVisual,
  createFieldCardVisual,
  createFillLevelVisual,
  createFlowEdgeVisual,
  createGaugeVisual,
  createGradientEdgeVisual,
  createHeatTilesVisual,
  createMetricCardVisual,
  createNeonEdgeVisual,
  createPieVisual,
  createProgressCardVisual,
  createProgressEdgeVisual,
  createProgressRingVisual,
  createPulseVisual,
  createRadarVisual,
  createRailEdgeVisual,
  createRoadEdgeVisual,
  createSparklineVisual,
  createTaperedEdgeVisual,
  createViewport,
  createWaveEdgeVisual,
  withCanvasNodeBadge,
  type ActivityRingsVisualOptions,
  type AvatarVisualOptions,
  type BarsVisualOptions,
  type CanvasEdgeVisual,
  type CanvasNodeBodyPaint,
  type CanvasNodeVisual,
  type CanvasVisualFrame,
  type CardVisualOptions,
  type CometEdgeVisualOptions,
  type DoubleEdgeVisualOptions,
  type EdgeVisualOptions,
  type FieldCardVisualOptions,
  type FillLevelVisualOptions,
  type GaugeVisualOptions,
  type GradientEdgeVisualOptions,
  type GraphSvgPrimitive,
  type HeatTilesVisualOptions,
  type MetricCardVisualOptions,
  type MovingEdgeVisualOptions,
  type NodeVisualOptions,
  type PieVisualOptions,
  type ProgressCardVisualOptions,
  type ProgressEdgeVisualOptions,
  type ProgressRingVisualOptions,
  type PulseVisualOptions,
  type RadarVisualOptions,
  type RenderSnapshot,
  type RoadEdgeVisualOptions,
  type SparklineVisualOptions,
  type VisualPalette,
  type VisualStatus,
  type WaveEdgeVisualOptions
} from '@graphspotlight/renderer'

type Data = { value: number }
const status: VisualStatus = 'warning'
const options = {
  card: { subtitle: () => 'Team', status: () => status } as CardVisualOptions,
  metric: {
    value: () => 1200,
    change: () => -0.1,
    history: () => [1, 3, 2]
  } as MetricCardVisualOptions,
  progressCard: { value: () => 0.4 } as ProgressCardVisualOptions,
  fields: {
    fields: () => [{ name: 'id', value: 'uuid' }, { name: 'note' }]
  } as FieldCardVisualOptions,
  avatar: { status: () => 'good' } as AvatarVisualOptions,
  ring: { value: () => 0.7 } as ProgressRingVisualOptions,
  rings: { values: () => [0.2, 1, null] } as ActivityRingsVisualOptions,
  pie: { values: () => [3, 2, 1] } as PieVisualOptions,
  gauge: { value: () => 40, max: 100 } as GaugeVisualOptions,
  fill: { value: () => 0.5, animated: true } as FillLevelVisualOptions,
  bars: { values: () => [1, -2, 3] } as BarsVisualOptions,
  line: { values: () => [1, null, 3, 4] } as SparklineVisualOptions,
  radar: { values: () => [1, 0.5, 0.2] } as RadarVisualOptions,
  heat: { values: () => [0, 0.5, null, 1] } as HeatTilesVisualOptions,
  pulse: { durationMs: 1000 } as PulseVisualOptions
}
const nodeVisuals: Record<string, CanvasNodeVisual> = {
  card: createCardVisual(options.card),
  metric: createMetricCardVisual(options.metric),
  progressCard: createProgressCardVisual(options.progressCard),
  fields: createFieldCardVisual(options.fields),
  avatar: createAvatarVisual(options.avatar),
  ring: createProgressRingVisual(options.ring),
  rings: createActivityRingsVisual(options.rings),
  pie: createPieVisual(options.pie),
  gauge: createGaugeVisual(options.gauge),
  fill: createFillLevelVisual(options.fill),
  bars: createBarsVisual(options.bars),
  line: createSparklineVisual(options.line),
  radar: createRadarVisual(options.radar),
  heat: createHeatTilesVisual(options.heat),
  pulse: createPulseVisual(options.pulse)
}
const plain: EdgeVisualOptions = { width: 2 }
const moving: MovingEdgeVisualOptions = { speed: 50 }
const edgeVisuals: Record<string, CanvasEdgeVisual> = {
  gradient: createGradientEdgeVisual({
    from: '#ff0000',
    to: '#0000ff'
  } as GradientEdgeVisualOptions),
  flow: createFlowEdgeVisual(moving),
  comet: createCometEdgeVisual({ spacing: 80 } as CometEdgeVisualOptions),
  chevron: createChevronEdgeVisual(moving),
  tapered: createTaperedEdgeVisual(plain),
  double: createDoubleEdgeVisual({ gap: 4 } as DoubleEdgeVisualOptions),
  road: createRoadEdgeVisual({ centerLine: '#fff' } as RoadEdgeVisualOptions),
  rail: createRailEdgeVisual(plain),
  wave: createWaveEdgeVisual({ shape: 'zigzag' } as WaveEdgeVisualOptions),
  progress: createProgressEdgeVisual({
    value: () => 0.5
  } as ProgressEdgeVisualOptions),
  neon: createNeonEdgeVisual(plain)
}

function snapshot(change: Partial<RenderSnapshot> = {}): RenderSnapshot {
  const node = (id: string, x: number) => ({
    id,
    key: id,
    label: 'Ada Lovelace',
    position: { x, y: 0 },
    radius: 40,
    size: { width: 80, height: 80 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, radius: 40 }
  })
  return {
    viewport: createViewport({ width: 600, height: 300 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [node('a', -150), node('b', 150)],
    edges: [
      {
        id: 'ab',
        key: 'ab',
        sourceId: 'a',
        targetId: 'b',
        sourceKey: 'a',
        targetKey: 'b',
        sourcePoint: { x: -150, y: 0 },
        targetPoint: { x: 150, y: 0 },
        attributes: {},
        directed: true,
        style: DEFAULT_RENDER_THEME.edge
      }
    ],
    labels: [],
    ...change
  }
}

/** A renderer on a stand-in Canvas that remembers what was painted. */
function mount(
  renderer: CanvasGraphRenderer | SlimCanvasGraphRenderer,
  reducedMotion = false
) {
  const calls: { name: string; args: unknown[]; dash: number }[] = []
  const state: Record<string, unknown> = {
    lineDashOffset: 0,
    globalAlpha: 1,
    measureText: (text: string) => ({ width: text.length * 6 }),
    createLinearGradient: () => ({
      addColorStop: (_: number, color: string) => {
        if (color === 'not a color') throw new SyntaxError('color')
      }
    })
  }
  const context = new Proxy(state, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : (...args: unknown[]) =>
            void calls.push({ name, args, dash: Number(target.lineDashOffset) })
  })
  const document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    defaultView: {
      matchMedia: () => ({
        matches: reducedMotion,
        addEventListener() {},
        removeEventListener() {}
      })
    },
    createElement: () => ({
      style: {},
      setAttribute() {},
      getContext: () => context
    })
  }
  renderer.mount({
    ownerDocument: document,
    appendChild() {},
    removeChild() {}
  } as unknown as HTMLElement)
  renderer.resize({ width: 600, height: 300 })
  return calls
}

const show = (
  visual: { node?: CanvasNodeVisual; edge?: CanvasEdgeVisual },
  reducedMotion?: boolean
) => {
  const renderer = new CanvasGraphRenderer({
    visuals: {
      ...(visual.node && { node: () => visual.node! }),
      ...(visual.edge && { edge: () => visual.edge! })
    }
  })
  return { renderer, calls: mount(renderer, reducedMotion) }
}

function primitives(
  visual: CanvasNodeVisual,
  view = snapshot()
): readonly GraphSvgPrimitive[] {
  const node = view.nodes[0]
  return visual.svg!({
    node,
    snapshot: view,
    bounds: visual.bounds(node),
    invalidate() {}
  })
}
const texts = (items: readonly GraphSvgPrimitive[]) =>
  items.flatMap((item) => (item.type === 'text' ? [item.text] : []))

describe('every ready-made visual', () => {
  it.each(Object.entries(nodeVisuals))(
    'paints, exports and picks a %s node',
    (_, node) => {
      const { renderer, calls } = show({ node })
      renderer.render(snapshot())
      const custom = calls.length
      expect(renderer.pick({ x: 150, y: 150 })).toMatchObject({
        type: 'node',
        nodeId: 'a'
      })
      const { svg } = renderer.exportSvg({ unsupportedVisuals: 'error' })
      expect(svg).not.toMatch(/NaN|undefined|Infinity/)
      renderer.setVisuals({})
      calls.length = 0
      renderer.render(snapshot())
      expect(custom).toBeGreaterThan(calls.length)
    }
  )

  it.each(Object.entries(edgeVisuals))(
    'paints, exports and picks a %s edge',
    (_, edge) => {
      const { renderer, calls } = show({ edge })
      renderer.render(snapshot())
      expect(calls.length).toBeGreaterThan(0)
      expect(renderer.pick({ x: 300, y: 152 })).toMatchObject({
        type: 'edge',
        edgeId: 'ab'
      })
      expect(renderer.pick({ x: 300, y: 190 }).type).not.toBe('edge')
      const { svg } = renderer.exportSvg({ unsupportedVisuals: 'error' })
      expect(svg).not.toMatch(/NaN|undefined|Infinity/)
    }
  )

  it.each(Object.entries(edgeVisuals))(
    'draws a %s loop and nodes in one place',
    (_, edge) => {
      const { renderer } = show({ edge })
      const view = snapshot()
      const [base] = view.edges
      const loop = {
        ...base,
        targetId: 'a',
        targetKey: 'a',
        targetPoint: base.sourcePoint
      }
      const flat = { ...base, targetPoint: base.sourcePoint }
      const nodes = view.nodes.map((node) => ({
        ...node,
        position: { x: -150, y: 0 }
      }))
      for (const next of [
        { ...view, edges: [loop] },
        { ...view, nodes, edges: [flat] }
      ]) {
        renderer.render(next)
        expect(renderer.exportSvg().svg).not.toMatch(/NaN|Infinity/)
      }
    }
  )
})

describe('ready-made visuals', () => {
  it('shows missing values as missing', () => {
    expect(
      texts(primitives(createProgressRingVisual({ value: () => null })))
    ).toEqual(['–'])
    expect(
      texts(primitives(createProgressRingVisual({ value: () => 0 })))
    ).toEqual(['0%'])
    expect(
      texts(primitives(createGaugeVisual({ value: () => Number.NaN })))
    ).toEqual(['–'])
    for (const visual of [
      createPieVisual({ values: () => [] }),
      createBarsVisual({ values: () => [null] }),
      createSparklineVisual({ values: () => [undefined] }),
      createRadarVisual({ values: () => [1] }),
      createHeatTilesVisual({ values: () => [] })
    ])
      expect(() => primitives(visual)).not.toThrow()
  })

  it('folds slices without a color of their own into one', () => {
    const palette: VisualPalette = { colors: ['#111111', '#222222'] }
    const slices = primitives(
      createPieVisual({ values: () => [1, 1, 1, 1], palette })
    )
    expect(slices.map(({ fill }) => fill)).toEqual([
      '#111111',
      '#222222',
      '#5b687d'
    ])
  })

  it('takes colors from the palette, else from the background', () => {
    const body = (visual: CanvasNodeVisual, theme = DEFAULT_RENDER_THEME) => {
      const view = snapshot({ theme })
      const node = { ...view.nodes[0], style: theme.node }
      return visual.body!({ node, snapshot: view }) as CanvasNodeBodyPaint
    }
    const light = body(createCardVisual())
    expect(light.fill).toBe('#ffffff')
    expect(body(createCardVisual(), GRAPHORA_DARK_THEME).fill).not.toBe(
      light.fill
    )
    const own: NodeVisualOptions = {
      palette: {
        surface: {
          fill: '#fdf6e3',
          border: '#ccbb99',
          text: '#222222',
          mutedText: '#555555'
        }
      }
    }
    expect(body(createCardVisual(own))).toEqual({
      fill: '#fdf6e3',
      stroke: '#ccbb99'
    })
  })

  it('keeps the outline of a selected node', () => {
    const view = snapshot()
    const node = {
      ...view.nodes[0],
      style: { ...view.nodes[0].style, stroke: '#6d28d9' }
    }
    expect(createCardVisual().body!({ node, snapshot: view })).toEqual({
      fill: '#ffffff'
    })
  })

  it('shortens long texts', () => {
    const [, title] = texts(
      primitives(createCardVisual({ title: () => 'Averylongname'.repeat(9) }))
    )
    expect(title).toMatch(/…$/)
    expect(title.length).toBeLessThan(12)
  })

  it('reads the data of each node', () => {
    const view = snapshot()
    const visual = createProgressRingVisual<Data>({
      value: ({ data }) => data?.value
    })
    const node = { ...view.nodes[0], data: { value: 0.25 } }
    const items = visual.svg!({
      node,
      snapshot: view as RenderSnapshot<Data>,
      bounds: visual.bounds(node),
      invalidate() {}
    })
    expect(texts(items)).toEqual(['25%'])
  })

  it('shows initials until the picture is there', () => {
    const cache = createCanvasImageCache({
      load: () => new Promise(() => {})
    } as never)
    const picture = cache.acquire('https://example.com/ada.png')
    expect(
      texts(primitives(createAvatarVisual({ image: () => picture })))
    ).toEqual(['AL'])
    const ready = {
      getState: () => ({
        status: 'ready',
        exportReady: true,
        source: {},
        width: 60,
        height: 40,
        url: 'ada.png'
      })
    }
    const { renderer, calls } = show({
      node: createAvatarVisual({ image: () => ready as never })
    })
    renderer.render(snapshot())
    const drawn = calls.filter(({ name }) => name === 'drawImage')
    // The middle square of the picture, without distortion.
    expect(drawn[0].args.slice(1, 5)).toEqual([10, 0, 40, 40])
  })

  it('draws the rest when one gradient color is broken', () => {
    const { renderer } = show({
      edge: createGradientEdgeVisual({ from: 'not a color', to: '#fff' })
    })
    expect(() => renderer.render(snapshot())).not.toThrow()
  })

  it('stays movable and glowing below a badge', () => {
    const visual = withCanvasNodeBadge(nodeVisuals.fill, {
      x: 0,
      y: 0,
      radius: 5
    })
    expect(visual.animated).toBe(true)
    expect(visual.body).toBeTypeOf('function')
  })

  it('uses the settings for color, range and text', () => {
    const color = '#123456'
    const painted: Record<string, CanvasNodeVisual> = {
      card: createCardVisual({ color, symbol: () => 'Q' }),
      metric: createMetricCardVisual({
        value: () => 1,
        history: () => [1, 2],
        color
      }),
      progressCard: createProgressCardVisual({
        value: () => 15,
        min: 10,
        max: 20,
        color
      }),
      avatar: createAvatarVisual({ color }),
      ring: createProgressRingVisual({
        value: () => 15,
        min: 10,
        max: 20,
        color,
        text: () => 'half'
      }),
      gauge: createGaugeVisual({
        value: () => 15,
        min: 10,
        max: 20,
        color,
        text: () => '15 V'
      }),
      fill: createFillLevelVisual({
        value: () => 15,
        min: 10,
        max: 20,
        color,
        text: () => 'half'
      }),
      bars: createBarsVisual({ values: () => [1, 2], max: 4, color }),
      line: createSparklineVisual({ values: () => [1, 2], color }),
      radar: createRadarVisual({ values: () => [1, 2, 3], max: 4, color }),
      heat: createHeatTilesVisual({
        values: () => [1, 2, 3, 4],
        columns: 4,
        max: 4,
        color
      }),
      pulse: createPulseVisual({ color })
    }
    for (const [name, visual] of Object.entries(painted)) {
      const body = visual.body?.({
        node: snapshot().nodes[0],
        snapshot: snapshot()
      })
      expect(JSON.stringify([primitives(visual), body]), name).toContain(color)
    }
    expect(texts(primitives(painted.card))).toContain('Q')
    expect(texts(primitives(painted.progressCard))).toContain('50%')
    expect(texts(primitives(painted.ring))).toEqual(['half'])
    expect(texts(primitives(painted.gauge))).toEqual(['15 V'])
    expect(texts(primitives(painted.fill))).toEqual(['half'])
  })

  it('shows a status in the color of the palette and with bold text', () => {
    const palette: VisualPalette = {
      status: { good: '#0a0b0c', warning: '#1a1b1c', critical: '#2a2b2c' }
    }
    for (const state of ['good', 'warning', 'critical'] as const) {
      const drawn = primitives(
        createCardVisual({ status: () => state, palette })
      )
      expect(JSON.stringify(drawn)).toContain(palette.status![state])
      const title = drawn.find((item) => item.type === 'text')
      expect(title?.fontWeight).toBeGreaterThan(400)
    }
  })

  it('makes room for a high wave', () => {
    const pick = (amplitude: number) => {
      const { renderer } = show({ edge: createWaveEdgeVisual({ amplitude }) })
      renderer.render(snapshot())
      return renderer.pick({ x: 300, y: 165 }).type
    }
    expect([pick(3), pick(18)]).toEqual(['canvas', 'edge'])
  })

  it('stands still in the slim renderer', () => {
    const slim = new SlimCanvasGraphRenderer()
    slim.setVisuals({ edge: () => edgeVisuals.flow })
    const calls = mount(slim)
    slim.render(snapshot(), { timeMs: 0 })
    slim.render(snapshot(), { timeMs: 50 })
    expect(edgeVisuals.flow.animated).toBe(true)
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(({ dash }) => dash === 0)).toBe(true)
  })

  it('rejects settings that cannot work', () => {
    expect(() => createPieVisual({ values: () => [], hole: 1 })).toThrow()
    expect(() => createPulseVisual({ durationMs: -1 })).toThrow()
    expect(() => createFlowEdgeVisual({ speed: Infinity })).toThrow()
    expect(() => createCometEdgeVisual({ spacing: 1 })).toThrow()
    expect(() => createWaveEdgeVisual({ wavelength: 0 })).toThrow()
    expect(() => createDoubleEdgeVisual({ gap: -1 })).toThrow()
  })
})

describe('moving visuals', () => {
  const offset = (calls: ReturnType<typeof mount>) => {
    const { dash } = calls.filter(({ dash }) => dash !== 0).pop() ?? { dash: 0 }
    return dash
  }

  it('asks for frames and moves with the time', () => {
    const { renderer, calls } = show({ edge: edgeVisuals.flow })
    const view = snapshot()
    renderer.render(view, { timeMs: 1000 })
    expect(renderer.frame?.needsFrame()).toBe(true)
    expect(offset(calls)).toBe(0)
    renderer.render(view, { timeMs: 1020 })
    renderer.render(view, { timeMs: 1040 })
    expect(offset(calls)).toBeCloseTo(-1)
    // A long pause, for example a hidden tab, does not make it jump.
    renderer.render(view, { timeMs: 90_000 })
    expect(offset(calls)).toBeCloseTo(-6)
  })

  it('stands still for people who prefer reduced motion', () => {
    const { renderer, calls } = show({ edge: edgeVisuals.flow }, true)
    renderer.render(snapshot(), { timeMs: 0 })
    expect(renderer.frame?.needsFrame()).toBe(false)
    renderer.render(snapshot(), { timeMs: 50 })
    renderer.render(snapshot(), { timeMs: 90 })
    expect(offset(calls)).toBe(0)
  })

  it('needs no frames when still, out of view, replaced or failed', () => {
    const still = show({ edge: createFlowEdgeVisual({ speed: 0 }) }).renderer
    still.render(snapshot(), { timeMs: 0 })
    expect(still.frame?.needsFrame()).toBe(false)

    const { renderer } = show({ node: nodeVisuals.pulse })
    const away = createViewport({
      width: 600,
      height: 300,
      center: { x: 9000, y: 0 }
    })
    renderer.render(snapshot({ viewport: away }), { timeMs: 0 })
    expect(renderer.frame?.needsFrame()).toBe(false)
    renderer.render(snapshot(), { timeMs: 0 })
    expect(renderer.frame?.needsFrame()).toBe(true)
    const { frame } = renderer
    renderer.setVisuals({ node: () => nodeVisuals.ring })
    renderer.render(snapshot(), { timeMs: 0 })
    expect(frame?.needsFrame()).toBe(false)
    expect(renderer.frame?.needsFrame()).toBe(false)
    renderer.setVisuals({ node: () => nodeVisuals.pulse })
    renderer.render(snapshot(), { timeMs: 0 })
    renderer.frame?.onError(new Error('failed'))
    expect(renderer.frame?.needsFrame()).toBe(false)
  })

  it('gives the time to visuals of your own', () => {
    const seen: (CanvasVisualFrame | undefined)[] = []
    const own: CanvasNodeVisual = {
      animated: true,
      bounds: () => ({ minX: -40, minY: -40, maxX: 40, maxY: 40 }),
      draw: (_context, _visual, frame) => void seen.push(frame),
      hitTest: () => true
    }
    const { renderer } = show({ node: own })
    for (const timeMs of [0, 10, 30]) {
      renderer.render(snapshot(), { timeMs })
      renderer.frame?.needsFrame()
    }
    expect(seen.map((frame) => frame?.timeMs)).toEqual([0, 0, 0, 0, 20, 20])
  })
})
