// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createEmberTheme,
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME,
  type RenderThemeInput
} from '@graphspotlight/renderer'

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  document.body.replaceChildren()
  document.body.removeAttribute('style')
  document.documentElement.removeAttribute('class')
})

function mount(theme?: RenderThemeInput) {
  const surface = document.createElement('div')
  document.body.append(surface)
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }] },
    ...(theme && { theme })
  })
  engine.mount(surface)
  stops.push(() => engine.destroy())
  return engine
}
const paint = (color: string) => (document.body.style.backgroundColor = color)

describe('a graph without colors of its own', () => {
  it.each([
    ['rgb(15, 23, 42)', true],
    ['rgba(0, 0, 0, 0.9)', true],
    ['oklch(0.145 0 0)', true],
    ['lab(7.78 -1.5 -15)', true],
    ['color(srgb 0.1 0.1 0.1)', true],
    ['rgb(255, 255, 255)', false],
    ['oklch(0.98 0.01 250)', false],
    ['lab(98 0 0)', false],
    ['color(display-p3 0.9 0.9 0.9)', false],
    ['rgba(0, 0, 0, 0.1)', false],
    ['rgba(0, 0, 0, 0)', false]
  ])('on %s is dark: %s', (color, isDark) => {
    const original = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      element === document.body
        ? ({ backgroundColor: color } as CSSStyleDeclaration)
        : original(element)
    )
    expect(mount().getTheme()).toEqual(
      isDark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME
    )
    vi.restoreAllMocks()
  })

  it('follows a page that changes its look, until it is gone', async () => {
    paint('rgb(255, 255, 255)')
    const engine = mount()
    paint('rgb(10, 10, 10)')
    await vi.waitFor(() =>
      expect(engine.getTheme()).toEqual(GRAPHORA_DARK_THEME)
    )
    engine.unmount()
    paint('rgb(255, 255, 255)')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(engine.getTheme()).toEqual(GRAPHORA_DARK_THEME)
  })

  it('reads the color again after a fade', () => {
    const engine = mount()
    const style = vi
      .spyOn(window, 'getComputedStyle')
      .mockReturnValue({ backgroundColor: 'rgb(0, 0, 0)' } as never)
    document.dispatchEvent(
      Object.assign(new Event('transitionend'), {
        propertyName: 'background-color'
      })
    )
    style.mockRestore()
    expect(engine.getTheme()).toEqual(GRAPHORA_DARK_THEME)
  })

  it('keeps what the app set', () => {
    paint('rgb(10, 10, 10)')
    const engine = mount({
      label: { visible: false },
      node: { radius: 20, fill: undefined as never }
    })
    const { node, label, backgroundColor } = engine.getTheme()
    expect(node).toMatchObject({
      radius: 20,
      fill: GRAPHORA_DARK_THEME.node.fill
    })
    expect(label).toMatchObject({
      visible: false,
      fill: GRAPHORA_DARK_THEME.label.fill
    })
    expect(backgroundColor).toBe(GRAPHORA_DARK_THEME.backgroundColor)
    engine.setTheme({ label: { fontSize: 20 } })
    expect(engine.getTheme().label.fill).toBe(GRAPHORA_DARK_THEME.label.fill)
  })
})

describe('a theme with colors', () => {
  it.each([
    ['light theme', GRAPHORA_LIGHT_THEME],
    ['preset', createEmberTheme('light').theme],
    ['single color', { node: { fill: '#123456' } }]
  ])('looks the same on a dark page: %s', (_name, theme) => {
    const light = mount(theme).getTheme()
    paint('rgb(10, 10, 10)')
    expect(mount(theme).getTheme()).toEqual(light)
  })
})

it('listens to the page only without colors of its own', () => {
  const add = vi.spyOn(document, 'addEventListener')
  const remove = vi.spyOn(document, 'removeEventListener')
  const count = (spy: typeof add) =>
    spy.mock.calls.filter(([type]) => String(type) === 'transitionend').length
  const engine = mount(GRAPHORA_LIGHT_THEME)
  expect(count(add)).toBe(0)
  paint('rgb(10, 10, 10)')
  engine.setTheme(undefined)
  expect(engine.getTheme()).toEqual(GRAPHORA_DARK_THEME)
  expect(count(add)).toBe(1)
  engine.setTheme(GRAPHORA_LIGHT_THEME)
  expect(engine.getTheme()).toEqual(GRAPHORA_LIGHT_THEME)
  expect(count(remove as typeof add)).toBe(1)
  vi.restoreAllMocks()
})
