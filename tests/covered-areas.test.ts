// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createGraphEngine,
  type GraphEngine,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import { keepFitsClearOf, placePanel } from '@graphspotlight/engine/internal'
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
  shown: { width: number; height: number } = size,
  layerBounds: object[] = []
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
      getLayerBounds: () => layerBounds,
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

  it('finds room when space for one element moves nodes under another', () => {
    const engine = engineWith(grid)
    const bar = { left: 300, top: 0, width: 200, height: 60 }
    const areas = [minimap, bar, { left: 0, top: 0, width: 90, height: 60 }]
    for (const area of areas) {
      const element = elementAt(area)
      keepFitsClearOf(engine, () => element)
    }
    engine.fitToView(fit)
    for (const area of areas) expect(covered(engine, area)).toEqual([])
  })

  it('keeps the title of an open group clear', () => {
    const frame = { x: -60, y: -60, width: 720, height: 420 }
    const engine = engineWith([[300, 150]], undefined, size, [frame])
    engine.fitToView(fit)
    const before = worldToScreen(engine.getViewport(), frame)
    const area = { left: 0, top: 0, width: 160, height: 80 }
    expect(before.x).toBeLessThan(area.width)
    expect(before.y).toBeLessThan(area.height)

    keepFitsClearOf(engine, () => elementAt(area))
    const after = worldToScreen(engine.fitToView(fit), frame)
    expect(after.x >= area.width || after.y >= area.height).toBe(true)
  })

  it('covers a node rather than making the graph tiny', () => {
    const engine = engineWith(grid)
    const { zoom } = engine.fitToView(fit)
    const element = elementAt({ left: 0, top: 0, width: 800, height: 230 })
    keepFitsClearOf(engine, () => element)
    expect(engine.fitToView(fit).zoom).toBe(zoom)
  })
})

describe('fitToView without options', () => {
  it('shows whole nodes like the fit of a layout', () => {
    const engine = engineWith(grid)
    const plain = engine.fitToView()
    expect(plain).toEqual(engine.fitToView(fit))
    const top = worldToScreen(plain, { x: 0, y: 0 }).y - 16 * plain.zoom
    expect(top).toBeGreaterThanOrEqual(0)
  })
})

describe('panels in a corner', () => {
  /** A panel whose place follows the length that the stack sets. */
  function panelIn(frame: HTMLElement, width: number, height: number) {
    const panel = elementAt({ left: 0, top: 0, width: 0, height: 0 })
    const shift = () =>
      parseFloat(panel.style.getPropertyValue('--graphspotlight-shift')) || 0
    const values = {
      offsetParent: () => frame,
      offsetTop: () => 12 + shift(),
      offsetLeft: () => 12,
      offsetWidth: () => width,
      offsetHeight: () => height
    }
    for (const [name, get] of Object.entries(values))
      Object.defineProperty(panel, name, { get, configurable: true })
    vi.spyOn(panel, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(12, 12 + shift(), width, height)
    )
    frame.append(panel)
    return { panel, shift }
  }
  function frameOf(height: number) {
    const frame = document.createElement('div')
    Object.defineProperty(frame, 'clientHeight', { value: height })
    return frame
  }

  it('places them below each other in the order of the document', () => {
    const frame = frameOf(400)
    const [first, second, third] = [30, 50, 40].map((height) =>
      panelIn(frame, 200, height)
    )
    const at = () => 'top' as const
    placePanel(third!.panel, at, null)
    const leave = placePanel(first!.panel, at, null)
    placePanel(second!.panel, at, null)
    expect([first, second, third].map((item) => item!.shift())).toEqual([
      0, 38, 96
    ])
    leave()
    expect([second, third].map((item) => item!.shift())).toEqual([0, 58])
  })

  it('leaves a panel in place that would not fit below', () => {
    const frame = frameOf(200)
    const [first, second] = [panelIn(frame, 200, 150), panelIn(frame, 200, 90)]
    for (const { panel } of [first, second])
      placePanel(panel, () => 'top', null)
    expect(second.shift()).toBe(0)
  })

  it('moves a fitted graph out from under them once', async () => {
    const engine = engineWith(grid)
    engine.fitToView(fit)
    const { panel } = panelIn(frameOf(400), 150, 60)
    const area = { left: 12, top: 12, width: 150, height: 60 }
    expect(covered(engine, area)).toEqual([0])
    const leave = placePanel(panel, () => 'top', engine)
    engine.render()
    await Promise.resolve()
    expect(covered(engine, area)).toEqual([])
    leave()
    engine.fitToView(fit)
    expect(covered(engine, area)).toEqual([0])
  })

  it('leaves the camera alone when a panel appears later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const engine = engineWith(grid)
    const before = engine.fitToView(fit)
    const { panel } = panelIn(frameOf(400), 150, 60)
    placePanel(panel, () => 'top', engine)
    vi.setSystemTime(Date.now() + 2000)
    engine.render()
    await Promise.resolve()
    expect(engine.getViewport()).toEqual(before)
    vi.useRealTimers()
  })
})
