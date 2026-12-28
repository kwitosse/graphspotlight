import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { createColorResolver } from '../packages/renderer-webgl/src/color.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('CSS', {
    supports: (_property: string, value: string) =>
      /^(#|rgb|var\(|red$)/.test(value)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The texts load on demand. */
const textsLoaded = () => vi.dynamicImportSettled()

/** Every method of a context, with only the results the renderer reads. */
const canvas = () => {
  const context = new Proxy({} as Record<string, unknown>, {
    get: (own, name: string) =>
      name === 'measureText'
        ? (text: string) => ({ width: text.length * 8 })
        : name in own
          ? own[name]
          : /Style$/.test(name)
            ? '#000000'
            : () => ({})
  })
  return { style: {}, setAttribute() {}, getContext: () => context }
}

function paint(style: object, times = 1) {
  const frames: RenderSnapshot[] = []
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 50, y: 0 } }
      ].map((node) => ({ ...node, attributes: { 'graphora:style': style } }))
    },
    viewport: createViewport({ width: 400, height: 300 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (frame) => void frames.push(frame),
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  const renderer = new CanvasGraphRenderer()
  const container = {
    ownerDocument: { createElement: canvas },
    appendChild() {}
  }
  renderer.mount(container as unknown as HTMLElement)
  for (let frame = 0; frame < times; frame++) renderer.render(frames.at(-1)!)
  renderer.destroy()
}

it('names a CSS variable once and says what to do about it', async () => {
  paint({ fill: 'var(--brand-1)' }, 3)
  await textsLoaded()
  expect(warn).toHaveBeenCalledTimes(1)
  expect(warn.mock.calls[0][0]).toMatch(
    /"var\(--brand-1\)".*getPropertyValue\("--brand-1"\)/
  )
})

it('names an invalid color once', async () => {
  paint({ fill: 'red', stroke: 'bluu' }, 2)
  await textsLoaded()
  expect(warn).toHaveBeenCalledTimes(1)
  expect(warn.mock.calls[0][0]).toContain('"bluu"')
})

it('warns for the WebGL renderer too, but once for both', async () => {
  const resolve = createColorResolver(undefined)
  resolve('var(--brand-2)')
  resolve('rgb(1, 2, 3)')
  createColorResolver(undefined)('var(--brand-2)')
  paint({ fill: 'var(--brand-2)' })
  await textsLoaded()
  expect(warn).toHaveBeenCalledTimes(1)
})

it('stays silent where the browser cannot check a color', async () => {
  vi.stubGlobal('CSS', undefined)
  paint({ fill: 'not-checked' })
  await textsLoaded()
  expect(warn).not.toHaveBeenCalled()
})
