import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine, type GraphInput } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE
} from '@graphspotlight/renderer'

const nodes = Array.from({ length: 30 }, (_, id) => ({
  id,
  position: { x: (id % 6) * 40, y: Math.floor(id / 6) * 40 }
}))
const viewport = createViewport({
  width: 800,
  height: 600,
  center: { x: 100, y: 80 }
})
const graphWith = (styleOf: (index: number) => object): GraphInput => ({
  nodes,
  edges: Array.from({ length: 25 }, (_, id) => ({
    id: `e${id}`,
    source: id,
    target: id + 5,
    attributes: { [STYLE]: styleOf(id) }
  }))
})

/** Counts what a canvas is asked to paint, in order. */
function recordingCanvas() {
  const painted: string[] = []
  let lines = 0
  const context: Record<string, unknown> = {
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    measureText: () => ({ width: 10 }),
    beginPath: () => (lines = 0),
    lineTo: () => lines++,
    stroke: () => painted.push(`stroke ${context.strokeStyle} ${lines}`),
    fill: () => painted.push(`fill ${context.fillStyle}`)
  }
  for (const name of [
    'save restore setTransform transform clearRect fillRect moveTo arc',
    'closePath setLineDash quadraticCurveTo'
  ].flatMap((names) => names.split(' ')))
    context[name] = () => {}
  const canvas = {
    style: {},
    getContext: () => context,
    setAttribute() {},
    remove() {}
  }
  const container = {
    ownerDocument: { createElement: () => canvas },
    appendChild: () => canvas,
    removeChild: () => canvas
  } as unknown as HTMLElement
  return { painted, container }
}

function paint(graph: GraphInput): string[] {
  const { painted, container } = recordingCanvas()
  const engine = createGraphEngine({
    graph,
    viewport,
    renderer: new CanvasGraphRenderer({ pixelRatio: () => 1 }),
    renderScheduler: { schedule: () => 0, cancel() {} }
  })
  engine.mount(container)
  engine.render()
  engine.destroy()
  return painted.filter((entry) => /#(cc0|0c0)/.test(entry))
}

describe('lines of the first picture', () => {
  const line = { strokeWidth: 1, arrow: { end: false } }

  it('paints many lines of one color with one stroke', () => {
    expect(paint(graphWith(() => ({ ...line, stroke: '#cc0000' })))).toEqual([
      'stroke #cc0000 25'
    ])
  })

  it('keeps the order of different colors', () => {
    const colorOf = (index: number) =>
      index < 10 || index >= 20 ? '#cc0000' : '#0c0000'
    expect(
      paint(graphWith((index) => ({ ...line, stroke: colorOf(index) })))
    ).toEqual(['stroke #cc0000 10', 'stroke #0c0000 10', 'stroke #cc0000 5'])
  })

  it('paints each translucent line on its own, so that crossings stay darker', () => {
    for (const style of [
      { stroke: '#cc0000', opacity: 0.5 },
      { stroke: '#cc000080' }
    ])
      expect(paint(graphWith(() => ({ ...line, ...style })))).toHaveLength(25)
  })

  it('paints arrowheads after the lines of their color and before the next one', () => {
    const painted = paint(
      graphWith((index) => ({
        strokeWidth: 1,
        stroke: index < 10 ? '#cc0000' : '#0c0000'
      }))
    )
    expect(painted).toEqual([
      'stroke #cc0000 10',
      ...Array.from({ length: 10 }, () => 'fill #cc0000'),
      'stroke #0c0000 15',
      ...Array.from({ length: 15 }, () => 'fill #0c0000')
    ])
  })
})

describe('work before the first frame', () => {
  afterEach(() => vi.unstubAllGlobals())

  function mounted() {
    const frames: (() => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (run: () => void) =>
      frames.push(run)
    )
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const { painted, container } = recordingCanvas()
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const prepare = vi.spyOn(renderer, 'prepare')
    const engine = createGraphEngine({
      graph: graphWith(() => ({ stroke: '#cc0000' })),
      viewport,
      renderer
    })
    engine.mount(container)
    return { frames, painted, prepare, engine }
  }

  it('computes the picture while the browser waits, and draws it in the frame', async () => {
    const { frames, painted, prepare, engine } = mounted()
    expect(prepare).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(1))
    expect(painted).toEqual([])
    frames.forEach((run) => run())
    expect(painted.length).toBeGreaterThan(0)
    engine.destroy()
  })

  it('does nothing for a graph that is gone or already drawn', async () => {
    const gone = mounted()
    gone.engine.destroy()
    const drawn = mounted()
    drawn.frames.forEach((run) => run())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(gone.prepare).not.toHaveBeenCalled()
    expect(drawn.prepare).not.toHaveBeenCalled()
    drawn.engine.destroy()
  })
})
