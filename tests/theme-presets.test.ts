import { describe, expect, it, vi } from 'vitest'

import { createGraphEngine } from '@graphspotlight/engine'
import {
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
        preset.label,
        preset.edgeLabel!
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

      const interactionStyles = resolveInteractionStyles(
        {},
        'merge',
        renderColorScheme(theme)
      )
      const colors =
        theme === GRAPHORA_LIGHT_THEME
          ? { active: '#1d3fc4', focus: '#9a3412', selection: '#6d28d9' }
          : { active: '#b9c7ff', focus: '#fbbf24', selection: '#d8b4fe' }
      const highlight = {
        highlightedNodeIds: ['a'],
        highlightedEdgeIds: ['ab']
      }
      const cases = [
        [highlight, colors.active],
        [
          { ...highlight, hoveredNodeId: 'a', hoveredEdgeId: 'ab' },
          colors.active
        ],
        [
          {
            ...highlight,
            hoveredNodeId: 'a',
            focusedNodeId: 'a',
            focusedEdgeId: 'ab'
          },
          colors.focus
        ],
        [
          {
            ...highlight,
            selectedNodeIds: ['a'],
            selectedEdgeIds: ['ab']
          },
          colors.selection
        ],
        [
          {
            ...highlight,
            focusedNodeId: 'a',
            focusedEdgeId: 'ab',
            selectedNodeIds: ['a'],
            selectedEdgeIds: ['ab']
          },
          colors.focus
        ]
      ] as const
      for (const [state, stroke] of cases) {
        const interaction = mergeInteractionRenderState(state)
        expect(
          resolveNodeStyle({
            id: 'a',
            theme,
            attributes,
            interaction,
            interactionStyles
          })
        ).toMatchObject({ fill: '#abcdef', stroke })
        expect(
          resolveEdgeStyle({
            id: 'ab',
            theme,
            attributes,
            interaction,
            interactionStyles
          }).stroke
        ).toBe(stroke)
      }
      const interaction = mergeInteractionRenderState({
        ...highlight,
        selectedNodeIds: ['a'],
        draggingNodeId: 'a'
      })
      expect(
        resolveNodeStyle({
          id: 'a',
          theme,
          attributes,
          interaction,
          interactionStyles
        }).stroke
      ).toBe(colors.active)
      expect(
        resolveLabelStyle({
          ownerType: 'node',
          ownerId: 'a',
          theme,
          attributes,
          interaction,
          interactionStyles
        }).fill
      ).toBe(theme === GRAPHORA_LIGHT_THEME ? '#0f172a' : '#ffffff')
      expect(
        resolveNodeStyle({
          id: 'context',
          theme,
          interaction,
          interactionStyles
        }).opacity
      ).toBe(0.3)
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
