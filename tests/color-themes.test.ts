import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createEmberTheme,
  createFjordTheme,
  createGraphiteTheme,
  createMeadowTheme,
  createOrchidTheme,
  createViewport,
  DEFAULT_RENDER_THEME,
  renderColorScheme,
  resolveInteractionStyles,
  type GraphColorTheme,
  type InteractionStyleInput,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const themes = {
  fjord: createFjordTheme,
  meadow: createMeadowTheme,
  ember: createEmberTheme,
  orchid: createOrchidTheme,
  graphite: createGraphiteTheme
}
const cases = Object.entries(themes).flatMap(([name, create]) =>
  (['light', 'dark'] as const).map((mode) => ({ name, mode, create }))
)

type Triple = readonly [number, number, number]

const linear = (hex: string) =>
  [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  }) as unknown as Triple

function contrast(a: string, b: string) {
  const [x, y] = [a, b].map((hex) => {
    const [red, green, blue] = linear(hex)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  })
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// Machado, Oliveira and Fernandes (2009), full severity, on linear RGB.
const vision: Record<string, readonly Triple[]> = {
  full: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998]
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881]
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039]
  ]
}

/** OKLab, where equal distances look about equally different. */
function seen(hex: string, matrix: readonly Triple[]) {
  const source = linear(hex)
  const [r, g, b] = matrix.map((row) =>
    Math.min(
      1,
      Math.max(
        0,
        row.reduce((sum, weight, index) => sum + weight * source[index], 0)
      )
    )
  )
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}

/** The two most similar colors, on a scale where 100 is black to white. */
function closest(colors: readonly string[], kind: string) {
  const points = colors.map((color) => seen(color, vision[kind]))
  let best = { distance: Infinity, pair: '' }
  points.forEach((a, i) =>
    points.slice(0, i).forEach((b, j) => {
      const distance =
        100 * Math.hypot(...a.map((value, axis) => value - b[axis]))
      if (distance < best.distance)
        best = { distance, pair: colors[j] + ' ' + colors[i] }
    })
  )
  return best
}

const strokes = ({ interactionStyles }: GraphColorTheme) =>
  (['highlight', 'focus', 'selection'] as const).map(
    (state) => interactionStyles[state]!.node!.stroke!
  )

it.each(cases)(
  'keeps $name $mode text readable and marks visible',
  ({ mode, create }) => {
    const colorTheme = create(mode)
    const { theme, colors, status, surface } = colorTheme
    const background = theme.backgroundColor
    expect(colorTheme.mode).toBe(mode)
    expect(renderColorScheme(theme)).toBe(mode)
    expect(contrast(theme.label.fill, background)).toBeGreaterThanOrEqual(7)
    expect(contrast(theme.edge.stroke, background)).toBeGreaterThanOrEqual(3)
    expect(surface.border).toMatch(/^#[0-9a-f]{6}$/)
    const texts = [
      surface.text,
      surface.mutedText,
      status.good,
      status.warning,
      status.critical
    ]
    for (const paper of [background, surface.fill]) {
      for (const text of texts)
        expect(contrast(text, paper), text).toBeGreaterThanOrEqual(4.5)
      for (const color of colors)
        expect(contrast(color, paper), color).toBeGreaterThanOrEqual(3)
    }
    for (const stroke of strokes(colorTheme))
      expect(contrast(stroke, background), stroke).toBeGreaterThanOrEqual(4.5)
  }
)

it.each(cases)(
  'keeps $name $mode colors apart with a color vision deficiency',
  ({ mode, create }) => {
    const colorTheme = create(mode)
    const { colors, status } = colorTheme
    const rings = strokes(colorTheme)
    expect(colors).toHaveLength(6)
    for (const kind of Object.keys(vision)) {
      const groups = closest(colors, kind)
      expect(groups.distance, kind + groups.pair).toBeGreaterThanOrEqual(
        kind === 'full' ? 15 : 8
      )
      for (const set of [Object.values(status), rings]) {
        const { distance, pair } = closest(set, kind)
        expect(distance, kind + pair).toBeGreaterThanOrEqual(8)
      }
      for (const ring of rings) {
        const { distance, pair } = closest([colors[0], ring], kind)
        expect(distance, kind + pair).toBeGreaterThanOrEqual(12)
      }
    }
  }
)

it.each(cases)('changes only colors in $name $mode', ({ mode, create }) => {
  const colorTheme = create(mode)
  for (const part of ['node', 'edge', 'label', 'edgeLabel'] as const)
    for (const [key, value] of Object.entries(DEFAULT_RENDER_THEME[part]!))
      if (key !== 'fill' && key !== 'stroke')
        expect(colorTheme.theme[part], key).toHaveProperty(key, value)
  const resolve = (styles: InteractionStyleInput) =>
    resolveInteractionStyles(styles, 'merge', mode).selection.node
  expect(resolve(colorTheme.interactionStyles)).toEqual({
    ...resolve({}),
    stroke: strokes(colorTheme)[2]
  })
})

it.each(cases)(
  'returns the same frozen $name $mode object again',
  ({ mode, create }) => {
    const colorTheme = create(mode)
    expect(create(mode)).toBe(colorTheme)
    for (const part of Object.values(colorTheme))
      expect(Object.isFrozen(part)).toBe(true)
  }
)

it('has one paint for each theme', () => {
  const fills = cases.map(({ create, mode }) => create(mode).theme.node.fill)
  expect(new Set(fills).size).toBe(cases.length)
  expect(() => createFjordTheme('other' as 'dark')).toThrow(TypeError)
})

it('switches a mounted graph without moving anything', () => {
  const render = vi.fn<(snapshot: RenderSnapshot) => void>()
  const light = createFjordTheme('light')
  const engine = createGraphEngine({
    theme: light.theme,
    interactionStyles: light.interactionStyles,
    graph: {
      nodes: [
        { id: 'a', position: { x: -40, y: 0 } },
        { id: 'b', position: { x: 40, y: 0 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render,
      pick: () => null
    },
    viewport: createViewport({ width: 200, height: 100 }),
    // The host is not a real element.
    resizeObserverFactory: null
  })
  engine.mount({ clientWidth: 200, clientHeight: 100 } as HTMLElement)
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: ['a']
  })
  engine.render()
  const before = render.mock.calls.at(-1)![0]
  const dark = createEmberTheme('dark')
  engine.setTheme(dark.theme)
  engine.setInteractionStyles(dark.interactionStyles)
  engine.render()
  const after = render.mock.calls.at(-1)![0]
  engine.destroy()

  expect(before.nodes[0].style.stroke).toBe(strokes(light)[2])
  expect(after.nodes[0].style.stroke).toBe(strokes(dark)[2])
  expect(after.nodes[1].style.fill).toBe(dark.colors[0])
  expect(after.viewport).toEqual(before.viewport)
  expect(after.nodes.map(({ position, radius }) => [position, radius])).toEqual(
    before.nodes.map(({ position, radius }) => [position, radius])
  )
})
