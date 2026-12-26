// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import { keepFitsClearOf } from '@graphspotlight/engine/internal'
import { createViewport, worldToScreen } from '@graphspotlight/renderer'

const size = { width: 800, height: 400 }
/** A minimap in the lower right corner. */
const minimap = { left: 608, top: 256, width: 180, height: 132 }

function elementAt(rect: {
  left: number
  top: number
  width: number
  height: number
}) {
  const element = document.createElement('div')
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(rect.left, rect.top, rect.width, rect.height)
  )
  return element
}

const engines: GraphEngine[] = []
function engineWith(
  positions: readonly (readonly [number, number])[],
  origin = { left: 0, top: 0 },
  shown: { width: number; height: number } = size
) {
  const engine = createGraphEngine({
    graph: {
      nodes: positions.map(([x, y], index) => ({
        id: index,
        position: { x, y }
      }))
    },
    viewport: createViewport(size),
    resizeObserverFactory: null,
    renderer: {
      mount: vi.fn(),
      unmount: vi.fn(),
      render: vi.fn(),
      resize: vi.fn(),
      pick: vi.fn(() => null),
      destroy: vi.fn()
    } as never
  })
  const host = elementAt({ ...origin, ...shown })
  vi.spyOn(host, 'clientWidth', 'get').mockReturnValue(size.width)
  vi.spyOn(host, 'clientHeight', 'get').mockReturnValue(size.height)
  engine.mount(host)
  engines.push(engine)
  return engine
}
const grid = [
  [0, 0],
  [600, 0],
  [0, 300],
  [600, 300]
] as const
/** The nodes whose circle lies under the minimap. */
const covered = (engine: GraphEngine, area = minimap) =>
  engine
    .viewSnapshot()
    .nodes.filter(({ position }) => {
      const { x, y } = worldToScreen(engine.getViewport(), position!)
      const radius = 16 * engine.getViewport().zoom
      return (
        x + radius > area.left &&
        x - radius < area.left + area.width &&
        y + radius > area.top &&
        y - radius < area.top + area.height
      )
    })
    .map(({ id }) => id)
const fit: GraphEngineFitOptions = {
  padding: 24,
  extent: 'rendered',
  maxZoom: 1.25
}

afterEach(() => {
  for (const engine of engines.splice(0)) engine.destroy()
  vi.restoreAllMocks()
})

describe('elements above the graph', () => {
  it('keeps nodes out from under a minimap when the graph is fitted', () => {
    const engine = engineWith(grid)
    engine.fitToView(fit)
    expect(covered(engine)).toEqual([3])
    const element = elementAt(minimap)
    keepFitsClearOf(engine, () => element)
    engine.fitToView(fit)
    expect(covered(engine)).toEqual([])
    expect(engine.getFitViewport(fit)).toEqual(engine.getViewport())
  })

  it('uses the side that leaves the graph larger', () => {
    const element = elementAt(minimap)
    const zoomFor = (positions: Parameters<typeof engineWith>[0]) => {
      const engine = engineWith(positions)
      keepFitsClearOf(engine, () => element)
      engine.fitToView({ padding: 24 })
      expect(covered(engine)).toEqual([])
      const { zoom, center } = engine.getViewport()
      return { zoom, center }
    }
    const tall = zoomFor([
      [0, 0],
      [1400, 0],
      [0, 1400],
      [1400, 1400]
    ])
    // Room at the right costs a square graph nothing.
    expect(tall.zoom).toBeCloseTo((400 - 48) / 1400)
    const flat = zoomFor([
      [0, 0],
      [3000, 0],
      [0, 700],
      [3000, 700]
    ])
    // Room at the bottom costs a flat one nothing.
    expect(flat.zoom).toBeCloseTo((800 - 48) / 3000)
  })

  it('leaves a graph alone that has nothing under the minimap', () => {
    const line = [
      [0, 0],
      [600, 0]
    ] as const
    const engine = engineWith(line)
    const before = engine.fitToView(fit)
    const element = elementAt(minimap)
    keepFitsClearOf(engine, () => element)
    expect(engine.getViewport()).toEqual(before)
    expect(engine.fitToView(fit)).toEqual(before)
  })

  it('moves a fitted graph once when the minimap appears later', () => {
    const engine = engineWith(grid)
    engine.fitToView(fit)
    const element = elementAt(minimap)
    const stop = keepFitsClearOf(engine, () => element)
    expect(covered(engine)).toEqual([])
    const camera = engine.getViewport()
    stop()
    expect(engine.getViewport()).toEqual(camera)
    engine.fitToView(fit)
    expect(covered(engine)).toEqual([3])
  })

  it('waits for an element that appears with a later frame', () => {
    const engine = engineWith(grid)
    engine.fitToView(fit)
    let element: HTMLElement | null = null
    keepFitsClearOf(engine, () => element)
    engine.render()
    expect(covered(engine)).toEqual([3])
    element = elementAt(minimap)
    engine.render()
    expect(covered(engine)).toEqual([])
    // It moves the camera only once.
    const chosen = engine.setViewport({ zoom: 0.9 })
    engine.render()
    expect(engine.getViewport()).toEqual(chosen)
  })

  it('does not move a camera that someone else set', () => {
    const engine = engineWith(grid)
    engine.fitToView(fit)
    const chosen = engine.setViewport({ zoom: 0.9 })
    const element = elementAt(minimap)
    keepFitsClearOf(engine, () => element)
    expect(engine.getViewport()).toEqual(chosen)
  })

  it('works for the fit of a layout and for chosen nodes', async () => {
    const engine = engineWith(grid)
    const element = elementAt(minimap)
    keepFitsClearOf(engine, () => element)
    await engine.startLayout(
      {
        name: 'shifted',
        run: async (snapshot) => ({
          positions: snapshot.nodes.map(({ id, position }) => ({
            id,
            position: { x: position!.x + 5000, y: position!.y }
          }))
        })
      },
      { fitToView: fit }
    ).finished
    expect(covered(engine)).toEqual([])
    engine.fitToView({ nodeIds: [0, 3], padding: 24 })
    expect(covered(engine)).toEqual([])
  })

  it('ignores elements outside the graph and hidden ones', () => {
    const engine = engineWith(grid)
    const before = engine.fitToView(fit)
    for (const rect of [
      { left: 820, top: 0, width: 180, height: 132 },
      { left: 0, top: 0, width: 0, height: 0 }
    ]) {
      const element = elementAt(rect)
      keepFitsClearOf(engine, () => element)
    }
    keepFitsClearOf(engine, () => null)
    expect(engine.fitToView(fit)).toEqual(before)
  })

  it('keeps the fit when the element leaves too little room', () => {
    const engine = engineWith(grid)
    const before = engine.fitToView(fit)
    const element = elementAt({ left: 40, top: 40, width: 720, height: 320 })
    keepFitsClearOf(engine, () => element)
    expect(engine.fitToView(fit)).toEqual(before)
  })

  it('measures from the graph, also when the page shows it smaller', () => {
    const engine = engineWith(
      grid,
      { left: 100, top: 50 },
      { width: 400, height: 200 }
    )
    const element = elementAt({
      left: 100 + minimap.left / 2,
      top: 50 + minimap.top / 2,
      width: minimap.width / 2,
      height: minimap.height / 2
    })
    keepFitsClearOf(engine, () => element)
    engine.fitToView(fit)
    expect(covered(engine)).toEqual([])
  })
})
