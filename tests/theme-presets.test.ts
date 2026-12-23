import { describe, expect, it, vi } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
  DEFAULT_RENDER_THEME,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  resolveEdgeStyle,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme,
  type RenderSnapshot
} from '@graphspotlight/renderer'

describe('renderer theme presets', () => {
  it('keeps light identical to canonical defaults and dark complete', () => {
    expect(GRAPHORA_LIGHT_THEME).toBe(DEFAULT_RENDER_THEME)
    for (const preset of [GRAPHORA_LIGHT_THEME, GRAPHORA_DARK_THEME]) {
      expect(resolveRenderTheme(preset)).toEqual(preset)
      expect(Object.isFrozen(preset)).toBe(true)
      for (const tokens of [
        preset.node,
        preset.edge,
        preset.edge.arrow,
        preset.label
      ]) {
        expect(Object.isFrozen(tokens)).toBe(true)
      }
    }
    expect(GRAPHORA_DARK_THEME.backgroundColor).not.toBe(
      GRAPHORA_LIGHT_THEME.backgroundColor
    )
    expect(GRAPHORA_DARK_THEME.node.fill).not.toBe(
      GRAPHORA_LIGHT_THEME.node.fill
    )
    expect(GRAPHORA_DARK_THEME.edge.stroke).not.toBe(
      GRAPHORA_LIGHT_THEME.edge.stroke
    )
    expect(GRAPHORA_DARK_THEME.label.fill).not.toBe(
      GRAPHORA_LIGHT_THEME.label.fill
    )
  })

  it.each([GRAPHORA_LIGHT_THEME, GRAPHORA_DARK_THEME])(
    'applies item and interaction precedence over %s',
    (theme) => {
      const attributes = {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: '#abcdef',
          stroke: '#fedcba',
          label: { fill: '#123456' }
        }
      }
      expect(resolveNodeStyle({ id: 'a', theme }).fill).toBe(theme.node.fill)
      expect(resolveEdgeStyle({ id: 'ab', theme }).stroke).toBe(
        theme.edge.stroke
      )
      expect(
        resolveLabelStyle({ ownerType: 'node', ownerId: 'a', theme }).fill
      ).toBe(theme.label.fill)
      expect(resolveNodeStyle({ id: 'a', theme, attributes }).fill).toBe(
        '#abcdef'
      )
      expect(resolveEdgeStyle({ id: 'ab', theme, attributes }).stroke).toBe(
        '#fedcba'
      )
      expect(
        resolveLabelStyle({
          ownerType: 'node',
          ownerId: 'a',
          theme,
          attributes
        }).fill
      ).toBe('#123456')

      const highlight = {
        highlightedNodeIds: ['a'],
        highlightedEdgeIds: ['ab']
      }
      const cases = [
        [highlight, '#0f766e'],
        [{ ...highlight, hoveredNodeId: 'a', hoveredEdgeId: 'ab' }, '#0284c7'],
        [
          {
            ...highlight,
            hoveredNodeId: 'a',
            focusedNodeId: 'a',
            focusedEdgeId: 'ab'
          },
          '#ad680e'
        ],
        [
          {
            ...highlight,
            selectedNodeIds: ['a'],
            selectedEdgeIds: ['ab']
          },
          '#7c3aed'
        ],
        [
          {
            ...highlight,
            focusedNodeId: 'a',
            focusedEdgeId: 'ab',
            selectedNodeIds: ['a'],
            selectedEdgeIds: ['ab']
          },
          '#ad680e'
        ]
      ] as const
      for (const [state, stroke] of cases) {
        const interaction = mergeInteractionRenderState(state)
        expect(
          resolveNodeStyle({ id: 'a', theme, attributes, interaction })
        ).toMatchObject({ fill: '#abcdef', stroke })
        expect(
          resolveEdgeStyle({ id: 'ab', theme, attributes, interaction }).stroke
        ).toBe(stroke)
      }
      const interaction = mergeInteractionRenderState({
        ...highlight,
        selectedNodeIds: ['a'],
        draggingNodeId: 'a'
      })
      expect(
        resolveNodeStyle({ id: 'a', theme, attributes, interaction }).stroke
      ).toBe('#ea580c')
      expect(
        resolveLabelStyle({
          ownerType: 'node',
          ownerId: 'a',
          theme,
          attributes,
          interaction
        }).fill
      ).toBe('#134e4a')
      expect(
        resolveNodeStyle({ id: 'context', theme, interaction }).opacity
      ).toBe(0.2)
    }
  )

  it('copies caller overrides into engine snapshots without retaining mutable inputs', () => {
    const theme = {
      ...GRAPHORA_DARK_THEME,
      node: { ...GRAPHORA_DARK_THEME.node, radius: 24 },
      edge: { ...GRAPHORA_DARK_THEME.edge, arrow: { end: false, size: 13 } },
      label: { ...GRAPHORA_DARK_THEME.label, fontSize: 15 }
    }
    const render = vi.fn<(snapshot: RenderSnapshot) => void>()
    const engine = createGraphEngine({
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render,
        pick: () => null
      },
      graph: {
        nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      theme
    })
    theme.backgroundColor = '#ffffff'
    theme.node.radius = 99
    theme.edge.arrow.size = 99
    theme.label.fontSize = 99
    const size = { clientWidth: 640, clientHeight: 480 }
    const host =
      typeof document === 'undefined'
        ? (size as HTMLElement)
        : Object.defineProperties(document.createElement('div'), {
            clientWidth: { value: size.clientWidth },
            clientHeight: { value: size.clientHeight }
          })
    engine.mount(host)
    engine.render()
    const snapshot = render.mock.calls.at(-1)![0]
    expect(snapshot.theme.backgroundColor).toBe(
      GRAPHORA_DARK_THEME.backgroundColor
    )
    expect(snapshot.nodes[0]?.style.radius).toBe(24)
    expect(snapshot.edges[0]?.style.arrow).toEqual({ end: false, size: 13 })
    expect(snapshot.labels[0]?.style.fontSize).toBe(15)
    expect(Object.isFrozen(theme.edge.arrow)).toBe(false)
    expect(GRAPHORA_DARK_THEME.node.radius).toBe(
      DEFAULT_RENDER_THEME.node.radius
    )
    engine.destroy()
  })
})
