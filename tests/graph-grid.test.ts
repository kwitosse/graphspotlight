// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  attachGraphGrid,
  createGraphEngine,
  type GraphGridHandle,
  type GraphGridOptions
} from '@graphspotlight/engine'
import type { GraphGridProps } from '@graphspotlight/react'
import { CanvasGraphRenderer, exportGraphSvg } from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'
import type {
  GraphBackdrop,
  GraphRenderer,
  RenderSnapshot
} from '@graphspotlight/renderer'

const drawings = vi.fn()
/** The test environment has no canvas. This one takes every call. */
function addCanvas() {
  const context = new Proxy(
    { stroke: drawings, measureText: () => ({ width: 8 }) },
    {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as never
  )
}

function show(options?: GraphGridOptions, zoom = 1) {
  addCanvas()
  const surface = document.body.appendChild(document.createElement('div'))
  // The examples in Storybook run this in a browser, where sizes are real.
  surface.style.cssText = 'width:100px;height:80px'
  let backdrop: GraphBackdrop | null = null
  let last: RenderSnapshot | undefined
  const renderer: GraphRenderer = {
    mount: (host) => {
      const canvas = document.createElement('canvas')
      canvas.setAttribute('data-graphora-renderer', 'test')
      // Other parts of a component can come first.
      host.append(document.createElement('div'), canvas)
    },
    unmount: vi.fn(),
    resize: vi.fn(),
    render: (snapshot) => void (last = snapshot),
    pick: () => null,
    setBackdrop: (next) => void (backdrop = next)
  }
  const engine = createGraphEngine({
    renderer,
    graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] },
    viewport: {
      width: 100,
      height: 80,
      center: { x: 0, y: 0 },
      zoom,
      minZoom: 0.01,
      maxZoom: 8
    }
  })
  engine.mount(surface)
  engine.render()
  const grid: GraphGridHandle = attachGraphGrid(engine, options)
  /** Where marks lie from left to right, and how strong they are. */
  const marks = () =>
    backdrop!.svg({ ...last!, viewport: engine.getViewport() }).map((mark) => {
      if (mark.type !== 'path') throw new Error('A grid is made of paths.')
      const from = mark.commands.filter(([name]) => name === 'M')
      return {
        opacity: mark.opacity,
        dash: mark.strokeDash?.reduce((sum, part) => sum + part, 0),
        x: [...new Set(from.map((command) => command[1] as number))],
        y: [...new Set(from.map((command) => command[2] as number))]
      }
    })
  return { surface, engine, grid, marks, backdrop: () => backdrop }
}

describe('grid behind the graph', () => {
  it('has a dot at every step and moves with the camera', () => {
    const { engine, grid, marks } = show({ size: 20, opacity: 0.5 })
    // The point 0 lies in the middle, at (50, 40).
    const [even, between, odd] = marks()
    expect(even).toMatchObject({ opacity: 0.5, dash: 40 })
    expect(even!.x[0]! % 40).toBe(10)
    expect(even!.y).toContain(40)
    expect(between!.x[0]! - even!.x[0]!).toBe(-20)
    expect(odd!.dash).toBe(20)
    expect(odd!.y).toContain(20)

    engine.setViewport({ center: { x: -5, y: 0 }, zoom: 2 })
    expect(marks()[0]).toMatchObject({ dash: 80 })
    expect(marks()[0]!.y).toContain(40)
    // The point 0 is now 5 units, or 10 pixels, right of the middle.
    expect((marks()[0]!.x[0]! - 60) % 80).toBe(-0)
    grid()
    engine.destroy()
  })

  it('fades every second mark before it gets dense', () => {
    const { engine, grid, marks } = show({ size: 20, opacity: 1 })
    const at = (zoom: number) => {
      engine.setViewport({ zoom })
      return marks()
    }
    // 12 pixels apart, all of them. 10 pixels apart, half as strong.
    expect(at(0.6).map(({ opacity }) => opacity)).toEqual([1, 1, 1])
    expect(at(0.5).map(({ opacity }) => opacity)).toEqual([1, 0.5, 0.5])
    // At 8 pixels, only every second one is left, 16 pixels apart.
    expect(at(0.4)).toMatchObject([{ opacity: 1, dash: 16 }])
    expect(at(0.399)[2]!.dash).toBeCloseTo(15.96)
    for (const zoom of [0.3, 0.1, 0.05, 0.013])
      expect(at(zoom)[0]!.dash).toBeGreaterThanOrEqual(16)
    grid()
    engine.destroy()
  })

  it('draws lines with another distance in each direction', () => {
    const { engine, grid, marks } = show({
      pattern: 'lines',
      size: { x: 50, y: 20 }
    })
    const [even, odd] = marks()
    expect(even!.x).toEqual(expect.arrayContaining([-50, 50, 150]))
    expect(odd!.x).toEqual(expect.arrayContaining([0, 100]))
    expect(even!.y).toEqual(expect.arrayContaining([0, 40, 80]))
    expect(odd!.y).toEqual(expect.arrayContaining([20, 60]))
    expect(even!.dash).toBeUndefined()
    grid()
    engine.destroy()
  })

  it('lies behind the drawing and draws only for a new camera', () => {
    const { surface, engine, grid, backdrop } = show()
    const canvas = surface.firstElementChild as HTMLCanvasElement
    const graph = surface.querySelector<HTMLElement>(
      '[data-graphora-renderer]'
    )!
    expect(canvas.getAttribute('aria-hidden')).toBe('true')
    expect(canvas.style.pointerEvents).toBe('none')
    expect(canvas.style.width).toBe('100px')
    expect(graph.style.position).toBe('relative')
    drawings.mockClear()
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    engine.render()
    grid.update({})
    expect(drawings).not.toHaveBeenCalled()
    engine.setViewport({ center: { x: 3, y: 0 } })
    engine.render()
    expect(drawings).toHaveBeenCalled()

    const before = backdrop()
    grid.update({ pattern: 'lines' })
    expect(backdrop()).not.toBe(before)
    grid()
    grid()
    expect(backdrop()).toBeNull()
    expect(surface.children).toHaveLength(2)
    expect(graph.style.position).toBe('')
    expect(surface.style.position).toBe('')
    engine.destroy()
  })

  it('has the color of the edges or its own', () => {
    const { engine, grid, backdrop } = show()
    const colors = () =>
      backdrop()!
        .svg({
          viewport: engine.getViewport(),
          theme: engine.getTheme()
        } as RenderSnapshot)
        .map(({ stroke }) => stroke)
    expect(new Set(colors())).toEqual(new Set([engine.getTheme().edge.stroke]))
    // The components take the same options, and the view of a graph elsewhere.
    const props: GraphGridProps = { view: null, color: '#ff0000' }
    grid.update({ color: props.color })
    expect(new Set(colors())).toEqual(new Set(['#ff0000']))
    grid()
    engine.destroy()
  })

  it('leaves room for own drawings behind the graph', () => {
    addCanvas()
    const own: GraphBackdrop = {
      draw: vi.fn(),
      svg: () => [{ type: 'circle', cx: 10, cy: 10, r: 5, fill: '#ff0000' }]
    }
    const canvas = new CanvasGraphRenderer()
    const webgl = new WebGLGraphRenderer({ disableWebGL: true })
    canvas.setBackdrop(own)
    webgl.setBackdrop(own)
    for (const renderer of [canvas, webgl]) {
      const surface = document.body.appendChild(document.createElement('div'))
      const engine = createGraphEngine({ renderer })
      engine.setViewport({ width: 100, height: 80 })
      engine.mount(surface)
      engine.render()
      expect(own.draw).not.toHaveBeenCalled()
      expect(exportGraphSvg(renderer).svg).not.toContain('#ff0000')
      expect(exportGraphSvg(renderer, { backdrop: true }).svg).toContain(
        '<circle cx="10" cy="10" r="5" fill="#ff0000"'
      )
      engine.destroy()
    }
  })

  it('goes away with the graph', () => {
    const { surface, engine } = show()
    engine.destroy()
    expect(surface.querySelector('[aria-hidden]')).toBeNull()
  })

  it('names what is wrong', () => {
    const { engine, grid } = show()
    expect(() => grid.update({ size: 0 })).toThrow('positive')
    expect(() => grid.update({ size: { x: 20, y: Infinity } })).toThrow(
      'positive'
    )
    expect(() => grid.update({ thickness: -1 })).toThrow('positive')
    expect(() => grid.update({ opacity: 2 })).toThrow('from 0 to 1')
    expect(() => grid.update({ pattern: 'crosses' as 'dots' })).toThrow(
      "'dots' or 'lines'"
    )
    grid()
    engine.destroy()
    const unseen = createGraphEngine()
    expect(() => attachGraphGrid(unseen)).toThrow('Show the graph before')
    unseen.destroy()
  })
})
