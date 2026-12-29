// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderSnapshot
} from '@graphspotlight/renderer'

import { recordedCanvases } from '../packages/renderer/src/recorded-canvases.js'
import { drawVectors } from '../packages/renderer/src/vector-picture.js'
import { CanvasViewportRaster } from '../packages/renderer/src/viewport-raster.js'

type Paint = (context: CanvasRenderingContext2D) => void

const measure = {
  save() {},
  restore() {},
  measureText: () => ({ alphabeticBaseline: -4 })
} as unknown as CanvasRenderingContext2D
const draw = (paint: Paint) => drawVectors(document, measure, paint)
/** The shapes of each element, one after the other. */
const shapes = (paint: Paint) =>
  [...draw(paint)!.children].map(
    (element) => element.getAttribute('d')?.match(/M/g)?.length ?? 0
  )
const line = (
  context: CanvasRenderingContext2D,
  [x1, y1, x2, y2]: readonly number[]
) => {
  context.beginPath()
  context.moveTo(x1, y1)
  context.lineTo(x2, y2)
  context.stroke()
}

describe('a picture made of vectors', () => {
  it('puts lines with one look into one element', () => {
    expect(
      shapes((context) => {
        for (let i = 0; i < 5; i++) line(context, [0, 0, 100, i * 20])
      })
    ).toEqual([5])
  })

  it('keeps see-through lines apart that cross', () => {
    const paint =
      (...lines: number[][]): Paint =>
      (context) => {
        context.globalAlpha = 0.4
        for (const points of lines) line(context, points)
      }
    // Both diagonals of a square, then two lines beside each other.
    expect(shapes(paint([0, 0, 90, 90], [0, 90, 90, 0]))).toEqual([1, 1])
    expect(shapes(paint([0, 0, 90, 90], [20, 0, 110, 90]))).toEqual([2])
    const [element] = draw(paint([0, 0, 9, 9]))!.children
    expect(element.getAttribute('opacity')).toBe('0.4')
  })

  it('keeps the order of colors that cover each other', () => {
    const colors = ['#ff0000', '#00ff00', '#ff0000']
    const picture = draw((context) => {
      for (const color of colors) {
        context.strokeStyle = color
        line(context, [0, 0, 50, 50])
      }
    })!
    expect(
      [...picture.children].map((element) => element.getAttribute('stroke'))
    ).toEqual(colors)
  })

  it('does not cut holes where filled shapes turn the other way', () => {
    const triangle = (context: CanvasRenderingContext2D, ys: number[]) => {
      context.beginPath()
      context.moveTo(0, 0)
      context.lineTo(10, ys[0])
      context.lineTo(10, ys[1])
      context.closePath()
      context.fill()
    }
    expect(
      shapes((context) => {
        triangle(context, [-5, 5])
        triangle(context, [5, -5])
        triangle(context, [-6, 6])
      })
    ).toEqual([2, 1])
  })

  it('places shapes and names with the transform of the canvas', () => {
    const picture = draw((context) => {
      context.setTransform(2, 0, 0, 2, 10, 20)
      context.lineWidth = 3
      context.setLineDash([4, 2])
      line(context, [1, 2, 3, 4])
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText('A & <b>', 30, 40)
    })!
    const [path, text] = picture.children
    expect(path.getAttribute('d')).toBe('M12 24L16 28')
    expect(path.getAttribute('stroke-width')).toBe('6')
    expect(path.getAttribute('stroke-dasharray')).toBe('8 4')
    expect([text.getAttribute('x'), text.getAttribute('y')]).toEqual([
      '30',
      '44'
    ])
    expect(text.textContent).toBe('A & <b>')
  })

  it('gives up on what SVG would show in another way', () => {
    const paints: Paint[] = [
      (context) => context.drawImage(document.createElement('img'), 0, 0),
      (context) => (context.fillStyle = {} as CanvasGradient),
      (context) => context.fillText('left', 0, 0),
      (context) => {
        for (let i = 0; i < 4_000; i++) {
          context.strokeStyle = i % 2 ? '#111111' : '#222222'
          line(context, [0, 0, i, 1])
        }
      }
    ]
    for (const paint of paints) expect(draw(paint)).toBeUndefined()
  })
})

describe('vectors that move instead of the canvas', () => {
  const snapshot: RenderSnapshot = {
    viewport: createViewport({ width: 200, height: 100, zoom: 1 }),
    nodes: [],
    edges: [],
    labels: [],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    version: 1
  }
  const at = (x: number, zoom = 1): RenderSnapshot => ({
    ...snapshot,
    viewport: { ...snapshot.viewport, center: { x, y: 0 }, zoom }
  })
  let raster: CanvasViewportRaster
  let surface: HTMLCanvasElement
  const paint = vi.fn((context: CanvasRenderingContext2D) =>
    line(context, [0, 0, 10, 10])
  )
  const move = (from: RenderSnapshot, to: RenderSnapshot) =>
    raster.move(surface, from, to, 2, paint, vi.fn(), { vectors: () => true })
  const size = () => [surface.width, surface.height]
  const picture = () =>
    [...document.body.children].find((element) => element.shadowRoot) as
      HTMLElement | undefined

  beforeEach(() => {
    vi.useFakeTimers()
    paint.mockClear()
    raster = new CanvasViewportRaster()
    surface = document.createElement('canvas')
    Object.assign(surface, { width: 400, height: 200 })
    vi.spyOn(surface, 'getContext').mockReturnValue(measure as never)
    document.body.replaceChildren(surface)
  })
  afterEach(() => vi.useRealTimers())

  it('empty the canvas for the move and wait for the next one', () => {
    expect(move(snapshot, at(5))).toBe(true)
    expect(size()).toEqual([1, 1])
    expect(surface.style.visibility).toBe('hidden')
    expect(picture()!.shadowRoot!.querySelectorAll('path')).toHaveLength(1)
    expect(move(at(5), at(9))).toBe(true)
    raster.rest()
    expect(size()).toEqual([400, 200])
    expect(surface.style.visibility).toBe('')
    expect(picture()!.style.display).toBe('none')
    expect(move(at(9), at(20))).toBe(true)
    expect(picture()!.style.display).toBe('')
    expect(paint).toHaveBeenCalledTimes(1)
    raster.clear()
    expect(size()).toEqual([400, 200])
    expect(picture()).toBeUndefined()
  })

  it('are drawn again after a zoom, so that lines keep their width', () => {
    move(snapshot, at(5))
    move(at(5), at(5, 1.2))
    expect(paint).toHaveBeenCalledTimes(1)
    raster.rest()
    move(at(5, 1.2), at(9, 1.2))
    expect(paint).toHaveBeenCalledTimes(2)
  })

  it('leave a canvas alone that a video records', () => {
    recordedCanvases.add(surface)
    expect(move(snapshot, at(5))).toBe(false)
    expect(size()).toEqual([400, 200])
    recordedCanvases.delete(surface)
    expect(move(snapshot, at(5))).toBe(true)
  })
})
