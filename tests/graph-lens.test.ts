// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { attachGraphLens, createGraphEngine } from '@graphspotlight/engine'
import type { GraphRenderer, RenderSnapshot } from '@graphspotlight/renderer'

const createRenderer = () => {
  const frames: RenderSnapshot[] = []
  const renderer: GraphRenderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn(),
    render: (snapshot) => void frames.push(snapshot),
    pick: () => null
  }
  return { renderer, frames }
}
/** The lens draws in the next frame. A busy computer needs more than 40 ms. */
const nextFrame = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  )

function show(options: { magnification?: number; size?: number } = {}) {
  const surface = document.body.appendChild(document.createElement('div'))
  // A browser measures the surface and places the pointer by its corner.
  surface.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px'
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } }
      ],
      edges: []
    },
    renderer: createRenderer().renderer,
    viewport: {
      width: 400,
      height: 300,
      center: { x: 0, y: 0 },
      zoom: 0.5,
      minZoom: 0.1,
      maxZoom: 1
    }
  })
  engine.mount(surface)
  const lens = createRenderer()
  const stop = attachGraphLens(engine, { renderer: lens.renderer, ...options })
  const glass = surface.querySelector<HTMLElement>('[aria-hidden]')!
  const point = (type: string, x: number, y: number, init = {}) => {
    surface.dispatchEvent(
      new PointerEvent(type, {
        clientX: x,
        clientY: y,
        pointerType: 'mouse',
        ...init
      })
    )
    return nextFrame()
  }
  return { surface, engine, lens, stop, glass, point }
}

describe('lens over the graph', () => {
  it('shows the place below the mouse larger than the camera allows', async () => {
    const { engine, lens, stop, glass, point } = show({
      magnification: 4,
      size: 100
    })
    expect(glass.style.visibility).toBe('hidden')
    await point('pointermove', 250, 150)
    expect(glass.style.visibility).toBe('visible')
    const { viewport, nodes } = lens.frames.at(-1)!
    expect(viewport).toMatchObject({
      width: 100,
      height: 100,
      // 50 pixels right of the middle, at half size.
      center: { x: 100, y: 0 },
      zoom: 2,
      maxZoom: 2
    })
    expect(nodes).toHaveLength(2)
    expect(engine.getViewport().zoom).toBe(0.5)

    engine.setViewport({ center: { x: 10, y: 0 } })
    engine.render()
    await nextFrame()
    expect(lens.frames.at(-1)!.viewport.center.x).toBe(110)
    stop()
    engine.destroy()
  })

  it('stays away from fingers and while a button is pressed', async () => {
    const { engine, stop, glass, point } = show()
    await point('pointermove', 200, 150, { pointerType: 'touch' })
    expect(glass.style.visibility).toBe('hidden')
    await point('pointermove', 200, 150)
    expect(glass.style.visibility).toBe('visible')
    await point('pointerdown', 200, 150, { buttons: 1 })
    expect(glass.style.visibility).toBe('hidden')
    await point('pointermove', 210, 150, { buttons: 1 })
    expect(glass.style.visibility).toBe('hidden')
    await point('pointermove', 210, 150)
    expect(glass.style.visibility).toBe('visible')
    await point('pointerleave', 500, 150)
    expect(glass.style.visibility).toBe('hidden')
    stop()
    engine.destroy()
  })

  it('leaves nothing behind, also after the graph', () => {
    const first = show()
    first.stop()
    first.stop()
    expect(first.surface.contains(first.glass)).toBe(false)
    expect(first.lens.renderer.destroy).toHaveBeenCalledOnce()
    first.engine.destroy()
    const second = show()
    second.engine.destroy()
    expect(second.lens.renderer.destroy).toHaveBeenCalledOnce()
  })

  it('names what is wrong', () => {
    const { engine, stop } = show()
    expect(() => attachGraphLens(engine, { magnification: 1 })).toThrow(
      'larger than 1'
    )
    expect(() => attachGraphLens(engine, { size: 0 })).toThrow('positive')
    stop()
    engine.destroy()
    const unseen = createGraphEngine()
    expect(() => attachGraphLens(unseen)).toThrow('Show the graph before')
    unseen.destroy()
  })
})
