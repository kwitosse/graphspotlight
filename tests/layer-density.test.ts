import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  computeDensityGrid,
  createDensityOverview,
  densityCellAt,
  layerDensityPackageName,
  paintDensityGrid
} from '@graphspotlight/layer-density'

function snapshotOf(
  nodes: { id: string; position: { x: number; y: number }; hidden?: boolean }[],
  zoom = 1
): RenderSnapshot {
  const frames: RenderSnapshot[] = []
  const renderer: GraphRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      frames.push(snapshot)
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph: {
      nodes: nodes.map((node) => ({
        id: node.id,
        position: node.position,
        ...(node.hidden
          ? { attributes: { 'graphora:style': { visible: false } } }
          : {})
      })),
      edges: []
    },
    renderer,
    viewport: createViewport({ width: 400, height: 300, zoom })
  })
  engine.render()
  return frames.at(-1)!
}

/** A container whose Canvas contexts accept every call. */
function host(): HTMLElement {
  const createElement = () => ({
    style: {},
    setAttribute() {},
    getContext: () =>
      new Proxy({ measureText: () => ({ width: 8 }) } as object, {
        get: (target, key) => Reflect.get(target, key) ?? (() => {})
      }),
    toDataURL: () => 'data:image/png;base64,AA=='
  })
  return {
    ownerDocument: { createElement },
    appendChild() {}
  } as unknown as HTMLElement
}

const cluster = [
  { id: 'a', position: { x: 1, y: 1 } },
  { id: 'b', position: { x: 5, y: 3 } },
  { id: 'c', position: { x: 7, y: 7 } },
  { id: 'd', position: { x: 100, y: 100 } },
  { id: 'e', position: { x: 101, y: 102 }, hidden: true }
]

describe('@graphspotlight/layer-density', () => {
  it('keeps its on-screen state while an image export draws it', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const onChange = vi.fn()
    const overview = createDensityOverview({
      minNodes: 1,
      maxZoom: 1,
      onChange
    })
    renderer.addLayer(overview.layer)
    renderer.mount(host())
    renderer.resize({ width: 400, height: 300 })
    renderer.render(snapshotOf(cluster, 0.5))
    const state = overview.getState()
    const point = { x: 201, y: 151 }
    expect(overview.cellAt(point)?.nodeIds).toEqual(['a', 'b', 'c'])

    renderer.exportImage({ scope: 'graph' })
    renderer.exportImage({ scope: 'graph', scale: 2 })
    expect(overview.getState()).toBe(state)
    expect(overview.cellAt(point)?.nodeIds).toEqual(['a', 'b', 'c'])
    expect(onChange).toHaveBeenCalledTimes(1)
    renderer.destroy()
  })

  it('turns off when its layer is disabled', () => {
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const active: boolean[] = []
    const overview = createDensityOverview({
      minNodes: 1,
      maxZoom: 1,
      onChange: (state) => active.push(state.active)
    })
    const handle = renderer.addLayer(overview.layer)
    renderer.mount(host())
    renderer.resize({ width: 400, height: 300 })
    renderer.render(snapshotOf(cluster, 0.5))
    expect(overview.getState().active).toBe(true)

    handle.disable()
    expect(overview.getState().active).toBe(false)
    expect(overview.cellAt({ x: 201, y: 151 })).toBeNull()
    expect(active).toEqual([true, false])
    renderer.destroy()
  })

  it('exports its package name', () => {
    expect(layerDensityPackageName).toBe('@graphspotlight/layer-density')
  })

  it('bins visible nodes into deterministic world cells with member ids', () => {
    const snapshot = snapshotOf(cluster)
    const grid = computeDensityGrid(snapshot, { cellSize: 16 })
    expect(grid.worldCellSize).toBe(16)
    expect(grid.nodeCount).toBe(4)
    expect(grid.maxValue).toBe(3)
    expect(
      grid.cells.map((cell) => [cell.column, cell.row, cell.value])
    ).toEqual([
      [0, 0, 3],
      [6, 6, 1]
    ])
    expect(grid.cells[0]!.nodeIds).toEqual(['a', 'b', 'c'])
    expect(grid.cells[1]!.bounds).toEqual({
      minX: 96,
      minY: 96,
      maxX: 112,
      maxY: 112
    })
    expect(computeDensityGrid(snapshot, { cellSize: 16 })).toEqual(grid)
  })

  it('snaps the world cell to a power of two of the zoom and coarsens to maxCells', () => {
    const snapshot = snapshotOf(cluster, 0.25)
    expect(computeDensityGrid(snapshot, { cellSize: 24 }).worldCellSize).toBe(
      128
    )
    const coarse = computeDensityGrid(snapshotOf(cluster), {
      cellSize: 1,
      maxCells: 1
    })
    expect(coarse.cells).toHaveLength(1)
    expect(coarse.cells[0]!.value).toBe(4)
  })

  it('supports weights and rejects invalid options', () => {
    const snapshot = snapshotOf(cluster)
    const weighted = computeDensityGrid(snapshot, {
      cellSize: 16,
      weight: (node) => (node.id === 'd' ? 10 : 1)
    })
    expect(weighted.maxValue).toBe(10)
    expect(() => computeDensityGrid(snapshot, { cellSize: 0 })).toThrow(
      RangeError
    )
    expect(() =>
      computeDensityGrid(snapshot, { weight: () => Number.NaN })
    ).toThrow(RangeError)
    expect(() => createDensityOverview({ maxZoom: -1 })).toThrow(RangeError)
  })

  it('finds the cell under a screen point', () => {
    const snapshot = snapshotOf(cluster)
    const grid = computeDensityGrid(snapshot, { cellSize: 16 })
    const { viewport } = snapshot
    const screen = {
      x: (4 - viewport.center.x) * viewport.zoom + viewport.width / 2,
      y: (4 - viewport.center.y) * viewport.zoom + viewport.height / 2
    }
    expect(densityCellAt(grid, viewport, screen)?.nodeIds).toEqual([
      'a',
      'b',
      'c'
    ])
    expect(
      densityCellAt(grid, viewport, { x: screen.x + 40, y: screen.y })
    ).toBeNull()
  })

  it('paints only cells inside the viewport', () => {
    const snapshot = snapshotOf(cluster)
    const grid = computeDensityGrid(snapshot, { cellSize: 16 })
    const fills: string[] = []
    const context = {
      set fillStyle(value: string) {
        fills.push(value)
      },
      fillRect() {}
    } as unknown as CanvasRenderingContext2D
    expect(paintDensityGrid(context, grid, snapshot.viewport)).toBe(2)
    expect(fills).toHaveLength(2)
    expect(
      paintDensityGrid(context, grid, {
        ...snapshot.viewport,
        center: { x: 10_000, y: 10_000 }
      })
    ).toBe(0)
  })

  it('activates the underlay by zoom and node count and reports changes', () => {
    const changes: boolean[] = []
    const overview = createDensityOverview({
      maxZoom: 0.5,
      minNodes: 3,
      cellSize: 16,
      onChange: (state) => changes.push(state.active)
    })
    expect(overview.layer.order).toBe('underlay')
    const context = {
      fillStyle: '',
      fillRect() {}
    } as unknown as CanvasRenderingContext2D
    const draw = (snapshot: RenderSnapshot) =>
      overview.layer.draw(context, {
        snapshot,
        viewport: snapshot.viewport,
        worldToScreen: (point) => point,
        screenToWorld: (point) => point,
        invalidate() {}
      })
    draw(snapshotOf(cluster, 1))
    expect(overview.getState().active).toBe(false)
    expect(overview.cellAt({ x: 0, y: 0 })).toBeNull()
    const zoomedOut = snapshotOf(cluster, 0.25)
    draw(zoomedOut)
    expect(overview.getState().active).toBe(true)
    expect(overview.getState().description).toContain('derived')
    expect(overview.getState().grid?.nodeCount).toBe(4)
    draw(zoomedOut)
    draw(snapshotOf(cluster.slice(0, 2), 0.25))
    expect(changes).toEqual([true, false])
  })
})
