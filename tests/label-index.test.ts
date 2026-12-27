import { beforeAll, describe, expect, it } from 'vitest'
import {
  DEFAULT_RENDER_THEME,
  freezeRenderSnapshot,
  resolveRenderLabelLayouts,
  type InteractionRenderState,
  type RenderLabel,
  type RenderLabelLayoutOptions,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

const TEXTS = [
  'node',
  'a',
  'A label with many words',
  'two\nlines',
  '标签',
  '﷽'
]
const NO_INTERACTION: InteractionRenderState = {
  hoveredNodeId: null,
  hoveredEdgeId: null,
  focusedNodeId: null,
  focusedEdgeId: null,
  draggingNodeId: null,
  selectedNodeIds: [],
  selectedEdgeIds: [],
  highlightedNodeIds: [],
  highlightedEdgeIds: []
}

function generator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function graph(count: number, random: () => number, mixed = true) {
  const side = Math.sqrt(count) * 25
  const nodes = Array.from({ length: count }, (_, i): RenderNode => {
    const radius = mixed && i % 40 === 0 ? 60 : 5
    return {
      id: i,
      key: `n${i}`,
      position: { x: random() * side, y: random() * side },
      radius,
      size: { width: radius * 2, height: radius * 2 },
      attributes: {},
      needsLayout: false,
      style: {
        ...DEFAULT_RENDER_THEME.node,
        visible: !mixed || random() > 0.03,
        strokeWidth: i % 3
      }
    }
  })
  const labels = nodes.map((node, i): RenderLabel => ({
    id: `l${i}`,
    ownerType: 'node',
    ownerId: node.id,
    ownerKey: node.key,
    text: mixed ? TEXTS[Math.floor(random() * TEXTS.length)] : `node-${i}`,
    position: node.position,
    ...(mixed && i % 25 === 3 ? { screenOffset: { x: 12, y: -8 } } : {}),
    ...(mixed && i % 25 === 7
      ? { layoutCenter: { x: random() * side, y: random() * side } }
      : {}),
    style: {
      ...DEFAULT_RENDER_THEME.label,
      visible: true,
      fontSize: mixed && i % 10 === 0 ? 30 : 12,
      ...(mixed && i % 6 === 0 ? { maxWidth: 50, backgroundPadding: 6 } : {}),
      ...(mixed && i % 7 === 0
        ? { backgroundStroke: '#000', backgroundStrokeWidth: 5 }
        : {})
    }
  }))
  return { nodes, labels, side }
}

function measurement() {
  const texts: string[] = []
  const measure = (text: string, label: RenderLabel) => {
    texts.push(text)
    const size = label.style.fontSize
    const width = size * (text === '﷽' ? 11 : text.length * 0.6)
    return {
      width,
      fontBoundingBoxAscent: size * 0.95,
      fontBoundingBoxDescent: size * 0.25
    }
  }
  return { texts, measure }
}

function snapshotOf(
  { nodes, labels }: ReturnType<typeof graph>,
  zoom = 1,
  center = { x: 0, y: 0 }
): RenderSnapshot {
  return freezeRenderSnapshot({
    nodes,
    edges: [],
    labels,
    theme: DEFAULT_RENDER_THEME,
    interaction: NO_INTERACTION,
    viewport: {
      center,
      zoom,
      width: 640,
      height: 480,
      minZoom: 0.01,
      maxZoom: 20
    }
  })
}

const POLICIES: readonly RenderLabelLayoutOptions[] = [
  {},
  { mode: 'automatic', minZoom: 0.2, collisionPadding: 8 },
  { mode: 'all' },
  { avoidNodeOverlap: true },
  { sizeToNode: { basis: 'screen', min: 0.5, max: 3 } },
  { worldSize: { minPixels: 8, maxPixels: 28 }, nodeGap: 3 }
]

describe('labels of large graphs', () => {
  beforeAll(loadLargeGraphTools)

  it.each(POLICIES)(
    'draws what measuring every label would draw, with %j',
    (options) => {
      const random = generator(11)
      const source = graph(700, random)
      const base = snapshotOf(source)
      const layouts = new WeakMap()
      let drawn = 0
      for (let camera = 0; camera < 60; camera++) {
        const id = () => Math.floor(random() * source.nodes.length)
        const snapshot = freezeRenderSnapshot({
          ...base,
          viewport: {
            ...base.viewport,
            zoom: [0.1, 0.35, 0.5, 1, 2, 6][camera % 6] * (1 + random() / 5),
            center: { x: random() * source.side, y: random() * source.side }
          },
          interaction:
            camera % 3
              ? NO_INTERACTION
              : {
                  ...NO_INTERACTION,
                  hoveredNodeId: id(),
                  selectedNodeIds: [id(), id()],
                  highlightedNodeIds: [id(), id(), id()]
                }
        })
        // Only the built-in renderers pass a layout cache and skip labels.
        const all = resolveRenderLabelLayouts(
          snapshot,
          measurement().measure,
          options
        )
        const fast = resolveRenderLabelLayouts(
          snapshot,
          Object.assign(measurement().measure, { layouts }),
          options
        )
        expect(fast).toEqual(all)
        drawn += all.labels.length
      }
      expect(drawn).toBeGreaterThan(100)
    }
  )

  it('leaves out off-screen labels of the all mode only for renderers', () => {
    const source = graph(500, generator(5))
    const snapshot = snapshotOf(source, 1, {
      x: source.side / 2,
      y: source.side / 2
    })
    const { measure } = measurement()
    const all = resolveRenderLabelLayouts(snapshot, measure, { mode: 'all' })
    const visible = all.labels.filter((label) => {
      const { width, height } = label.screenExtent ?? label.textLayout
      const { x, y } = label.screenPoint
      return (
        x + width / 2 >= 0 &&
        x - width / 2 <= 640 &&
        y + height / 2 >= 0 &&
        y - height / 2 <= 480
      )
    })
    expect(visible.length).toBeLessThan(all.labels.length)
    // The second pass over the same labels uses the index.
    const layouts = new WeakMap()
    for (let pass = 0; pass < 2; pass++)
      expect(
        resolveRenderLabelLayouts(
          snapshot,
          Object.assign(measurement().measure, { layouts, visibleOnly: true }),
          { mode: 'all' }
        ).labels
      ).toEqual(visible)
  })

  it('measures only labels that may be drawn, and each of them once', () => {
    const source = graph(20000, generator(3), false)
    const center = { x: source.side / 2, y: source.side / 2 }
    const layouts = new WeakMap()
    const { texts, measure } = measurement()
    const pass = (zoom: number) =>
      resolveRenderLabelLayouts(
        snapshot(zoom),
        Object.assign(measure, { layouts })
      ).labels.length
    const base = snapshotOf(source)
    const snapshot = (zoom: number) =>
      freezeRenderSnapshot({
        ...base,
        viewport: { ...base.viewport, center, zoom }
      })
    expect(
      resolveRenderLabelLayouts(snapshot(0.2), measure, { minZoom: 0.4 }).labels
    ).toHaveLength(0)
    expect(texts).toHaveLength(0)
    // Without a limit, a few names show, and no other text is measured.
    expect(pass(0.2)).toBeGreaterThan(0)
    expect(texts.length).toBeLessThan(20)
    texts.length = 0
    expect(pass(1)).toBeGreaterThan(50)
    const measured = texts.length
    expect(measured).toBeLessThan(1500)
    pass(1)
    pass(1)
    expect(texts).toHaveLength(measured)
  })
})
