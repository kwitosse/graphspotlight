import { describe, expect, it } from 'vitest'

import {
  DEFAULT_INTERACTION_RENDER_STATE,
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  resolveEdgeStyle,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme,
  type DenseEdgeStyle,
  type InteractionRenderState,
  type RenderThemeInput,
  type ResolvedTheme
} from '@graphspotlight/renderer'

describe('renderer style resolution', () => {
  it('creates immutable theme tokens from defaults and partial overrides', () => {
    const theme = resolveRenderTheme({
      backgroundColor: '#f8fafc',
      node: { fill: '#111827', radius: 24 },
      edge: { arrow: { size: 12 } },
      label: { visible: false, fontWeight: '400' }
    })

    expect(theme).toMatchObject({
      backgroundColor: '#f8fafc',
      node: {
        fill: '#111827',
        stroke: '#f8fafc',
        radius: 24
      },
      edge: {
        stroke: '#7b879a',
        arrow: { end: true, size: 12 }
      },
      label: { visible: false, fontSize: 12, fontWeight: '400' }
    })
    expect(Object.isFrozen(theme)).toBe(true)
    expect(Object.isFrozen(theme.node)).toBe(true)
    expect(Object.isFrozen(theme.edge.arrow)).toBe(true)
  })

  it('takes arrowheads at both ends from a theme, and one end back', () => {
    const theme = resolveRenderTheme({ edge: { arrow: { both: true } } })
    expect(theme.edge.arrow.both).toBe(true)
    expect(theme.edge.arrow.end).toBe(true)
    const { arrow } = resolveEdgeStyle({
      id: 'e',
      theme,
      style: { arrow: { both: false } }
    })
    expect(arrow.both).toBe(false)
  })

  it('uses explicit graphora style attributes for node and label overrides', () => {
    const theme = resolveRenderTheme({
      node: { fill: '#94a3b8', radius: 18 },
      label: { visible: false }
    })
    const nodeStyle = resolveNodeStyle({
      id: 'a',
      theme,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: '#16a34a',
          radius: 28,
          label: {
            visible: true,
            fontSize: 16
          }
        }
      }
    })
    const labelStyle = resolveLabelStyle({
      ownerType: 'node',
      ownerId: 'a',
      theme,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          label: {
            visible: true,
            fontSize: 16
          }
        }
      }
    })

    expect(nodeStyle).toMatchObject({
      fill: '#16a34a',
      radius: 28,
      stroke: '#ffffff'
    })
    expect(labelStyle).toMatchObject({
      visible: true,
      fontSize: 16
    })
  })

  it('resolves edge style attributes without replacing nested arrow defaults', () => {
    const style = resolveEdgeStyle({
      id: 'ab',
      theme: resolveRenderTheme({
        edge: { stroke: '#475569', arrow: { size: 14 } }
      }),
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          strokeWidth: 4,
          curved: true,
          arrow: { end: false }
        }
      }
    })

    expect(style).toEqual({
      shape: 'curve',
      stroke: '#475569',
      strokeWidth: 4,
      opacity: 1,
      visible: true,
      curved: true,
      cornerRadius: 8,
      arrow: {
        end: false,
        size: 14
      }
    })
  })

  it('makes default arrows larger on wide lines, up to a limit', () => {
    const theme = resolveRenderTheme({})
    const size = (strokeWidth: number) =>
      resolveEdgeStyle({ id: 'ab', theme, style: { strokeWidth } }).arrow.size

    expect([0, 1, 2, 4, 7, 40].map(size)).toEqual([8, 8, 8, 12, 21, 24])
  })

  it('keeps an arrow size that a theme, an attribute or a rule sets', () => {
    const wide = { strokeWidth: 6 }
    const theme = resolveRenderTheme({})
    const ownSize = { ...wide, arrow: { size: 8 } }

    expect(
      resolveEdgeStyle({ id: 'ab', theme, style: ownSize }).arrow.size
    ).toBe(8)
    expect(
      resolveEdgeStyle({ id: 'ab', theme, baseStyle: ownSize }).arrow.size
    ).toBe(8)
    expect(
      resolveEdgeStyle({
        id: 'ab',
        theme,
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: ownSize }
      }).arrow.size
    ).toBe(8)
    expect(
      resolveEdgeStyle({
        id: 'ab',
        theme: resolveRenderTheme({ edge: { arrow: { size: 5 } } }),
        style: wide
      }).arrow.size
    ).toBe(5)
  })

  it('applies hover, selection, focus, and drag overlays in priority order', () => {
    const interaction = mergeInteractionRenderState({
      hoveredNodeId: 'a',
      focusedNodeId: 'a',
      selectedNodeIds: ['a']
    })
    const interactionStyles = resolveInteractionStyles({
      hover: { node: { fill: '#38bdf8', stroke: '#0ea5e9' } },
      focus: { node: { stroke: '#f59e0b' } },
      selection: { node: { stroke: '#7c3aed' } },
      drag: { node: { opacity: 0.5 } }
    })

    const style = resolveNodeStyle({
      id: 'a',
      interaction,
      interactionStyles
    })

    expect(style).toMatchObject({
      fill: '#38bdf8',
      stroke: '#f59e0b',
      strokeWidth: 6,
      opacity: 1
    })

    expect(
      resolveNodeStyle({
        id: 'a',
        interaction: mergeInteractionRenderState({
          hoveredNodeId: 'a',
          focusedNodeId: 'a',
          selectedNodeIds: ['a'],
          draggingNodeId: 'a'
        }),
        interactionStyles
      })
    ).toMatchObject({
      fill: '#38bdf8',
      stroke: '#1d3fc4',
      opacity: 0.5
    })
  })

  it('canonicalizes empty interaction overlays after resolving style tokens', () => {
    const empty = {
      selection: { node: {}, edge: { arrow: {} }, label: {} },
      drag: { edge: {} }
    }

    for (const mode of ['merge', 'replace'] as const) {
      expect(resolveInteractionStyles(empty, mode)).toEqual(
        resolveInteractionStyles({}, mode)
      )
      expect(
        resolveInteractionStyles(
          { selection: { label: { backgroundInsets: {} } } },
          mode
        )
      ).toEqual(resolveInteractionStyles({}, mode))
    }
    expect(
      resolveInteractionStyles(
        {
          selection: {
            node: { visible: false, strokeWidth: 0 },
            edge: { arrow: { end: false }, strokeDash: [], endMarker: {} },
            label: {
              fontWeight: '700',
              backgroundInsets: { left: 0, right: 9 }
            }
          }
        },
        'replace'
      ).selection
    ).toEqual({
      node: { visible: false, strokeWidth: 0 },
      edge: {
        arrow: { end: false },
        strokeDash: [],
        endMarker: { shape: 'triangle', size: 8 }
      },
      label: { fontWeight: '700', backgroundInsets: { left: 0, right: 9 } }
    })
  })

  it('applies edge selection and label overlays from the same interaction state', () => {
    const interaction = mergeInteractionRenderState({
      hoveredEdgeId: 'ab',
      selectedEdgeIds: ['ab']
    })
    const interactionStyles = resolveInteractionStyles({
      hover: {
        edge: { stroke: '#22c55e' },
        label: { fill: '#166534' }
      },
      selection: {
        edge: { stroke: '#7c3aed', strokeWidth: 4 },
        label: { fontWeight: '700' }
      }
    })

    expect(
      resolveEdgeStyle({ id: 'ab', interaction, interactionStyles })
    ).toMatchObject({
      stroke: '#7c3aed',
      strokeWidth: 4
    })
    expect(
      resolveLabelStyle({
        ownerType: 'edge',
        ownerId: 'ab',
        interaction,
        interactionStyles
      })
    ).toMatchObject({
      fill: '#166534',
      fontWeight: '700'
    })
  })

  it('reuses SDK theme labels and reads current mutable label attributes', () => {
    const theme = resolveRenderTheme({ label: { fontSize: 19 } })
    const first = resolveLabelStyle({ ownerType: 'node', ownerId: 'a', theme })
    expect(resolveLabelStyle({ ownerType: 'node', ownerId: 'b', theme })).toBe(
      first
    )

    const label = { fontSize: 14, fill: '#123456' }
    const attributes = { [GRAPHORA_STYLE_ATTRIBUTE]: { label } }
    const input = {
      ownerType: 'node' as const,
      ownerId: 'a',
      theme,
      attributes
    }
    expect(resolveLabelStyle(input)).toMatchObject({
      fontSize: 14,
      fill: '#123456'
    })
    label.fontSize = 22
    label.fill = '#654321'
    expect(resolveLabelStyle(input)).toMatchObject({
      fontSize: 22,
      fill: '#654321'
    })
    expect(first.fontSize).toBe(19)
  })

  it('resolves asymmetric insets without caching host-owned nested inputs', () => {
    const theme = resolveRenderTheme({
      label: { backgroundInsets: { top: 6 } }
    })
    const sides = { left: 4 }
    const input = {
      ownerType: 'node' as const,
      ownerId: 'a',
      theme,
      style: Object.freeze({ backgroundInsets: sides })
    }

    const before = resolveLabelStyle(input)
    sides.left = 9
    expect(before.backgroundInsets).toEqual({ top: 6, left: 4 })
    expect(resolveLabelStyle(input).backgroundInsets).toEqual({
      top: 6,
      left: 9
    })

    let left = 5
    const observed = {
      ...input,
      style: Object.freeze({
        backgroundInsets: Object.freeze({
          get left() {
            return left
          }
        })
      })
    }
    expect(resolveLabelStyle(observed).backgroundInsets).toEqual({
      top: 6,
      left: 5
    })
    left = 11
    expect(resolveLabelStyle(observed).backgroundInsets).toEqual({
      top: 6,
      left: 11
    })
  })

  it('reads inherited label getters from a frozen class on every resolution', () => {
    let size = 13
    class DynamicLabelStyle {
      get fontSize() {
        return size
      }
    }
    const style = Object.freeze(new DynamicLabelStyle())
    const input = { ownerType: 'node' as const, ownerId: 'a', style }
    expect(resolveLabelStyle(input).fontSize).toBe(13)
    size = 27
    expect(resolveLabelStyle(input).fontSize).toBe(27)
  })

  it.each(['style', 'baseStyle', 'attributes', 'interactionStyles'] as const)(
    'reads dynamic optional label sizes through a frozen proxy supplied as %s',
    (source) => {
      let size = 13
      const proxy = new Proxy(Object.freeze({ fill: '#123456' }), {
        get(target, key, receiver) {
          return key === 'fontSize' ? size : Reflect.get(target, key, receiver)
        }
      })
      const input = { ownerType: 'node' as const, ownerId: 'a' }
      const resolve = () => {
        if (source === 'style' || source === 'baseStyle')
          return resolveLabelStyle({ ...input, [source]: proxy })
        if (source === 'attributes')
          return resolveLabelStyle({
            ...input,
            attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { label: proxy } }
          })
        const palette = resolveInteractionStyles()
        return resolveLabelStyle({
          ...input,
          interaction: mergeInteractionRenderState({ selectedNodeIds: ['a'] }),
          interactionStyles: { ...palette, selection: { label: proxy } }
        })
      }

      expect(resolve()).toMatchObject({ fill: '#123456', fontSize: 13 })
      size = 27
      expect(resolve()).toMatchObject({ fill: '#123456', fontSize: 27 })
    }
  )

  it('reads an own frozen getter in normal merge order', () => {
    let size = 13
    const style = Object.freeze({
      get fontSize() {
        return size
      }
    })
    const input = { ownerType: 'node' as const, ownerId: 'a', style }
    expect(resolveLabelStyle(input).fontSize).toBe(13)
    size = 27
    expect(resolveLabelStyle(input).fontSize).toBe(27)
  })

  it('ignores extra frozen label metadata without reading into it', () => {
    const metadata: { parent?: object } = {}
    const style = Object.freeze({ fontSize: 21, metadata })
    metadata.parent = style
    Object.freeze(metadata)
    const input = { ownerType: 'node' as const, ownerId: 'a', style }
    const resolved = resolveLabelStyle(input)
    expect(resolved.fontSize).toBe(21)
    expect(resolved).not.toHaveProperty('metadata')
    expect(resolveLabelStyle(input)).not.toBe(resolved)
  })

  it('evaluates supplied frozen overrides with a resolved interaction palette', () => {
    const baseStyle = Object.freeze({ fontSize: 21, direction: 'rtl' as const })
    const label = Object.freeze({ maxLines: 2 })
    const attributes = { [GRAPHORA_STYLE_ATTRIBUTE]: { label } }
    const style = Object.freeze({ backgroundStrokeWidth: 0, visible: true })
    const interaction = mergeInteractionRenderState({
      selectedNodeIds: ['a', 'b']
    })
    const interactionStyles = resolveInteractionStyles({
      selection: { label: { fill: '#c43320' } }
    })
    const input = {
      ownerType: 'node' as const,
      ownerId: 'a',
      baseStyle,
      attributes,
      style,
      interaction,
      interactionStyles
    }
    const resolved = resolveLabelStyle(input)
    expect(resolveLabelStyle({ ...input, ownerId: 'b' })).toEqual(resolved)
    expect(resolved).toMatchObject({
      fontSize: 21,
      direction: 'rtl',
      maxLines: 2,
      backgroundStrokeWidth: 0,
      visible: true,
      fill: '#c43320'
    })
  })

  it('reuses resolved SDK style merges and treats proxies over the same tokens as external', () => {
    const theme = resolveRenderTheme({ label: { fontSize: 19 } })
    const interaction = mergeInteractionRenderState({
      selectedNodeIds: ['a', 'b']
    })
    const palette = resolveInteractionStyles({
      selection: { label: { fill: '#123456' } }
    })
    const input = {
      ownerType: 'node' as const,
      ownerId: 'a',
      theme,
      interaction
    }
    const first = resolveLabelStyle({ ...input, interactionStyles: palette })
    expect(first).toMatchObject({ fill: '#123456', fontSize: 19 })
    expect(
      resolveLabelStyle({ ...input, ownerId: 'b', interactionStyles: palette })
    ).toBe(first)

    let size = 13
    const label = new Proxy(palette.selection.label!, {
      get(target, key, receiver) {
        return key === 'fontSize' ? size : Reflect.get(target, key, receiver)
      }
    })
    const interactionStyles = { ...palette, selection: { label } }
    expect(resolveLabelStyle({ ...input, interactionStyles }).fontSize).toBe(13)
    size = 27
    expect(resolveLabelStyle({ ...input, interactionStyles }).fontSize).toBe(27)
  })

  it('dims context while preserving highlighted and selected emphasis', () => {
    const interaction = mergeInteractionRenderState({
      highlightedNodeIds: ['path'],
      highlightedEdgeIds: ['path-edge'],
      selectedNodeIds: ['selected']
    })

    expect(resolveNodeStyle({ id: 'context', interaction }).opacity).toBe(0.3)
    expect(resolveEdgeStyle({ id: 'context-edge', interaction }).opacity).toBe(
      0.26
    )
    expect(resolveNodeStyle({ id: 'path', interaction })).toMatchObject({
      opacity: 1,
      stroke: '#1d3fc4',
      strokeWidth: 2
    })
    expect(resolveNodeStyle({ id: 'selected', interaction })).toMatchObject({
      opacity: 1,
      stroke: '#6d28d9'
    })
    expect(
      resolveLabelStyle({
        ownerType: 'node',
        ownerId: 'path',
        interaction,
        style: { visible: false }
      }).visible
    ).toBe(false)
  })

  it('isolates immutable membership when interaction state is replaced', () => {
    const first = mergeInteractionRenderState({
      highlightedNodeIds: ['first'],
      highlightedEdgeIds: ['first-edge']
    })
    const second = mergeInteractionRenderState({
      highlightedNodeIds: ['second'],
      highlightedEdgeIds: ['second-edge']
    })

    expect(resolveNodeStyle({ id: 'first', interaction: first }).opacity).toBe(
      1
    )
    expect(
      resolveEdgeStyle({ id: 'first-edge', interaction: first }).opacity
    ).toBe(1)
    expect(resolveNodeStyle({ id: 'first', interaction: second }).opacity).toBe(
      0.3
    )
    expect(
      resolveNodeStyle({ id: 'second', interaction: second })
    ).toMatchObject({
      opacity: 1,
      stroke: '#1d3fc4'
    })
  })

  it('keeps mutable standalone interaction arrays live between resolutions', () => {
    const highlightedNodeIds: (string | number)[] = ['first']
    const interaction: InteractionRenderState = {
      ...DEFAULT_INTERACTION_RENDER_STATE,
      highlightedNodeIds
    }

    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(1)
    highlightedNodeIds.splice(0, 1, 'second')
    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(0.3)
    expect(resolveNodeStyle({ id: 'second', interaction }).opacity).toBe(1)
  })

  it('does not cache accessor-backed frozen interaction arrays', () => {
    let highlightedNodeIds: readonly (string | number)[] = Object.freeze([
      'first'
    ])
    const interaction = Object.freeze({
      ...DEFAULT_INTERACTION_RENDER_STATE,
      get highlightedNodeIds() {
        return highlightedNodeIds
      }
    })

    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(1)
    highlightedNodeIds = Object.freeze(['second'])
    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(0.3)
    expect(resolveNodeStyle({ id: 'second', interaction }).opacity).toBe(1)
  })

  it('does not cache frozen ID arrays with accessor-backed items', () => {
    let highlightedNodeId = 'first'
    const highlightedNodeIds: string[] = []
    Object.defineProperty(highlightedNodeIds, 0, {
      configurable: false,
      enumerable: true,
      get: () => highlightedNodeId
    })
    Object.freeze(highlightedNodeIds)
    const interaction = Object.freeze({
      ...DEFAULT_INTERACTION_RENDER_STATE,
      highlightedNodeIds
    })

    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(1)
    highlightedNodeId = 'second'
    expect(resolveNodeStyle({ id: 'first', interaction }).opacity).toBe(0.3)
    expect(resolveNodeStyle({ id: 'second', interaction }).opacity).toBe(1)
  })

  it('preserves number and string Graph ID equality in cached membership', () => {
    const interaction = mergeInteractionRenderState({
      highlightedNodeIds: [1]
    })

    expect(resolveNodeStyle({ id: 1, interaction }).opacity).toBe(1)
    expect(resolveNodeStyle({ id: '1', interaction }).opacity).toBe(0.3)
  })

  it('fades edges by the number of edges when it is given', () => {
    const denseEdge: DenseEdgeStyle = { opacity: 0.3, arrowSize: 5 }
    const input: RenderThemeInput = { denseEdge }
    const theme: ResolvedTheme = resolveRenderTheme(input)
    expect(theme.denseEdge).toEqual(denseEdge)
    const style = (edgeCount?: number) =>
      resolveEdgeStyle({ id: 'ab', theme, edgeCount })
    expect(style().opacity).toBe(1)
    expect(style(100)).toEqual(style())
    expect(style(5000).opacity).toBeCloseTo(denseEdge.opacity)
    expect(style(5000).arrow.size).toBeCloseTo(denseEdge.arrowSize)
  })
})
