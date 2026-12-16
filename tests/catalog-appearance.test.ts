import { describe, expect, it } from 'vitest'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
import { parseColor } from '../examples/shared/demo-paint.js'
import {
  networkTheme,
  darkNetwork,
  networkStates,
  storageTeal
} from '../examples/shared/quick-start.js'
import {
  graphFromText,
  initialRecords,
  themeFor,
  themes
} from '../examples/shared/first-own-graph.js'

function luminance(hex: string) {
  const [r, g, b] = parseColor(hex)!
  const linear = (channel: number) => {
    const n = channel / 255
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('catalog service examples', () => {
  it.each([networkTheme, darkNetwork])(
    'keeps text, service marks, edges and interaction outlines legible on $backgroundColor',
    (theme) => {
      const surface = theme.backgroundColor
      expect(contrast(theme.label.fill, surface)).toBeGreaterThanOrEqual(4.5)
      for (const fill of [theme.node.fill, storageTeal]) {
        expect(contrast('#ffffff', fill)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(theme.node.stroke, fill)).toBeGreaterThanOrEqual(3)
      }
      expect(contrast(theme.edge.stroke, surface)).toBeGreaterThanOrEqual(3)
      for (const state of Object.values(networkStates)) {
        expect(contrast(state.node.stroke, surface)).toBeGreaterThanOrEqual(3)
        expect(state.node.strokeWidth).toBeGreaterThan(theme.node.strokeWidth)
      }
    }
  )

  it('keeps editable records, user colors and directed edges intact', () => {
    const graph = graphFromText(JSON.stringify(initialRecords))
    expect(graph.nodes[2]?.attributes?.[GRAPHORA_STYLE_ATTRIBUTE]).toEqual({
      fill: storageTeal
    })
    expect(graph.edges?.map((edge) => edge.directed)).toEqual([true, true])
    const renamed = graphFromText(
      JSON.stringify({
        services: [{ key: 'database', name: 'Invoices' }],
        dependencies: []
      })
    )
    expect(
      renamed.nodes[0]?.attributes?.[GRAPHORA_STYLE_ATTRIBUTE]
    ).toBeUndefined()
    expect(themeFor(themes.teal, true).node.fill).toBe(themes.teal.node.fill)
  })
})
