import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createAtlasTheme,
  createViewport,
  DEFAULT_RENDER_THEME,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const measure = (text: string) => ({ width: text.length * 7 })

function snapshot() {
  const { theme, interactionStyles, styleRules } = createAtlasTheme('light')
  const render = vi.fn<(snapshot: RenderSnapshot) => void>()
  const engine = createGraphEngine({
    theme,
    interactionStyles,
    styleRules,
    graph: {
      nodes: [
        { id: 'a', label: 'Alpha', position: { x: -100, y: 0 } },
        { id: 'b', label: 'Beta', position: { x: 100, y: 0 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', label: 'charge' },
        { id: 'ba', source: 'b', target: 'a', label: 'receipt' }
      ]
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render,
      pick: () => null
    },
    viewport: createViewport({ width: 480, height: 300 })
  })
  engine.mount({ clientWidth: 480, clientHeight: 300 } as HTMLElement)
  engine.render()
  const frame = render.mock.calls.at(-1)![0]
  engine.destroy()
  return frame
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function ratio(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('Atlas opt-in appearance', () => {
  it.each(['light', 'dark'] as const)(
    'keeps %s captions, outlines and state cues legible',
    (mode) => {
      const { theme, interactionStyles, styleRules } = createAtlasTheme(mode)
      expect(
        ratio(theme.label.fill, theme.backgroundColor)
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        ratio(styleRules.edges[0].appearance.label.fill!, theme.backgroundColor)
      ).toBeGreaterThanOrEqual(4.5)
      expect(ratio(theme.node.stroke, theme.node.fill)).toBeGreaterThanOrEqual(
        3
      )
      expect(
        ratio(theme.edge.stroke, theme.backgroundColor)
      ).toBeGreaterThanOrEqual(3)
      for (const interaction of [
        { hoveredNodeId: 'a' },
        { focusedNodeId: 'a' },
        { selectedNodeIds: ['a'] },
        { highlightedNodeIds: ['a'] },
        { draggingNodeId: 'a' },
        { focusedNodeId: 'a', selectedNodeIds: ['a'] }
      ]) {
        const input = {
          theme,
          interactionStyles,
          interaction: mergeInteractionRenderState(interaction)
        }
        const label = resolveLabelStyle({
          ...input,
          ownerId: 'a',
          ownerType: 'node'
        })
        const node = resolveNodeStyle({ ...input, id: 'a' })
        expect(ratio(label.fill, label.backgroundFill!)).toBeGreaterThanOrEqual(
          4.5
        )
        expect(
          ratio(node.stroke, theme.backgroundColor)
        ).toBeGreaterThanOrEqual(3)
        expect(ratio(node.stroke, node.fill)).toBeGreaterThanOrEqual(3)
        if (interaction.focusedNodeId)
          expect(label.backgroundStrokeWidth).toBe(2)
      }
    }
  )
  it('keeps host tokens, explicit item overrides and the default contract', () => {
    const atlas = createAtlasTheme('dark')
    const theme = {
      ...atlas.theme,
      node: { ...atlas.theme.node, radius: 23, fill: '#37526a' }
    }
    expect(resolveNodeStyle({ theme, id: 'x' })).toMatchObject({
      fill: '#37526a',
      radius: 23
    })
    const attributes = {
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        label: { fill: '#853399' },
        shape: 'diamond'
      }
    }
    expect(
      resolveLabelStyle({
        theme,
        attributes,
        baseStyle: atlas.styleRules.edges[0].appearance.label,
        ownerType: 'edge',
        ownerId: 'x'
      }).fill
    ).toBe('#853399')
    expect(
      resolveNodeStyle({
        theme,
        id: 'x',
        attributes,
        style: { fill: '#abcdef' }
      })
    ).toMatchObject({ shape: 'diamond', fill: '#abcdef' })
    expect(GRAPHORA_LIGHT_THEME).toBe(DEFAULT_RENDER_THEME)
    expect(DEFAULT_RENDER_THEME.label.backgroundFill).toBeUndefined()
    expect(() => createAtlasTheme('other' as 'dark')).toThrow(TypeError)
  })
  it('keeps both directions readable and preserves explicit offsets', () => {
    const frame = snapshot()
    const { labels } = createAtlasTheme('light')
    const edges = resolveRenderLabelLayouts(
      frame,
      measure,
      labels
    ).labels.filter((l) => l.ownerType === 'edge')
    expect(edges).toHaveLength(2)
    expect(edges[0].screenPoint.y).toBeLessThan(130)
    expect(edges[1].screenPoint.y).toBeGreaterThan(170)
    expect(edges.map((e) => e.style.fontSize)).toEqual([12, 12])
    const fixed = {
      ...frame,
      labels: [{ ...frame.labels[2], screenOffset: { x: 3, y: 7 } }]
    }
    expect(
      resolveRenderLabelLayouts(fixed, measure, labels).labels[0].screenPoint
    ).toEqual(resolveRenderLabelLayouts(fixed, measure).labels[0].screenPoint)
    const straight = {
      ...frame,
      edges: frame.edges.slice(0, 1),
      labels: [frame.labels[2]]
    }
    expect(
      resolveRenderLabelLayouts(straight, measure).labels[0].screenPoint.y
    ).toBe(150)
    const shifted = resolveRenderLabelLayouts(straight, measure, labels)
      .labels[0]
    expect(shifted.screenPoint.y + shifted.textLayout.height / 2).toBeCloseTo(
      150 - labels.edgeLabelGap!
    )
    expect(
      () => new CanvasGraphRenderer({ labels: { edgeLabelGap: -1 } })
    ).toThrow(RangeError)
  })
  it('reserves visible nodes, preserves active labels and skips partial text only on opt-in', () => {
    const original = snapshot()
    const a = original.nodes[0],
      b = original.nodes[1]
    const frame = {
      ...original,
      edges: [],
      labels: [original.labels[0]],
      nodes: [a, { ...b, position: { x: -100, y: 38 } }]
    }
    const { labels } = createAtlasTheme('light')
    const count = (input: RenderSnapshot) =>
      resolveRenderLabelLayouts(input, measure, labels).labels.length
    expect(count(frame)).toBe(0)
    expect(
      count({
        ...frame,
        interaction: mergeInteractionRenderState({ focusedNodeId: 'a' })
      })
    ).toBe(1)
    expect(
      count({
        ...frame,
        nodes: [a, { ...b, style: { ...b.style, visible: false } }]
      })
    ).toBe(1)
    const partial = {
      ...frame,
      nodes: [a],
      viewport: { ...frame.viewport, width: 210 }
    }
    expect(count(partial)).toBe(0)
    for (const input of [partial, frame]) {
      expect(resolveRenderLabelLayouts(input, measure).labels).toHaveLength(1)
      expect(
        resolveRenderLabelLayouts(input, measure, { ...labels, mode: 'all' })
          .labels
      ).toHaveLength(1)
    }
  })
  it('uses the circular hit target and the same icon level of detail in exports', () => {
    const frame = snapshot()
    const { icons } = createAtlasTheme('light')
    const node = frame.nodes[0]
    for (const icon of Object.values(icons)) {
      const context = {
        node,
        snapshot: frame,
        bounds: icon.bounds(node),
        invalidate() {}
      }
      expect(icon.hitTest({ x: 0, y: 16 }, context)).toBe(true)
      expect(icon.hitTest({ x: 16, y: 16 }, context)).toBe(false)
      expect(icon.svg!(context).length).toBeGreaterThan(1)
      expect(
        icon.svg!({
          ...context,
          snapshot: { ...frame, viewport: { ...frame.viewport, zoom: 0.4 } }
        })
      ).toHaveLength(1)
    }
  })
})
