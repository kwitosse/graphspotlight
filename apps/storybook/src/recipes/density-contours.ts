import {
  computeDensityGrid,
  paintDensityGrid,
  type DensityGrid
} from '@graphspotlight/layer-density'
import type {
  CanvasGraphLayer,
  RenderSnapshot,
  WorldPoint
} from '@graphspotlight/renderer'

const cellSize = 24
export const contourSampleLimit = 2048
export const outerContour = { level: 4, color: '#136456', dash: [7, 5] }
export const coreContour = { color: '#853918', dash: [] }

export function sampleDensity(grid: DensityGrid) {
  if (grid.maxValue <= 0) return { kind: 'empty' } as const
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const { column, row, value } of grid.cells) {
    if (value <= 0) continue
    left = Math.min(left, column - 1)
    right = Math.max(right, column + 1)
    top = Math.min(top, row - 1)
    bottom = Math.max(bottom, row + 1)
  }
  // Include a halo of zero-valued cell centers so a positive contour can close.
  const columns = right - left + 1
  const rows = bottom - top + 1
  if (
    ![left, right, top, bottom].every(Number.isSafeInteger) ||
    columns * rows > contourSampleLimit
  ) {
    return { kind: 'budget' } as const
  }
  const values = new Float64Array(columns * rows)
  for (const { column, row, value } of grid.cells) {
    if (value > 0) values[(row - top) * columns + column - left] = value
  }
  return {
    kind: 'samples',
    values,
    columns,
    rows,
    left,
    top,
    step: grid.worldCellSize
  } as const
}

type Samples = Extract<ReturnType<typeof sampleDensity>, { kind: 'samples' }>
type Crossing = { point: WorldPoint; neighbors: number[] }

/** Closed, piecewise-linear isolines through interpolated cell-center samples. */
export function traceDensity(samples: Samples, level: number): WorldPoint[][] {
  if (!Number.isFinite(level) || level <= 0) return []
  const { values, columns, rows, left, top, step } = samples
  const crossings = new Map<number, Crossing>()

  // The shared lattice edge is the identity, even when a crossing is exactly
  // at a vertex. Neighbors thus agree without rounding world coordinates.
  function crossing(a: number, b: number) {
    const aInside = values[a] >= level
    const bInside = values[b] >= level
    if (aInside === bInside) return null
    const vertical = b - a === columns
    const id = a * 2 + Number(vertical)
    if (!crossings.has(id)) {
      const t = (level - values[a]) / (values[b] - values[a])
      const x = left + (a % columns) + 0.5 + (vertical ? 0 : t)
      const y = top + Math.floor(a / columns) + 0.5 + (vertical ? t : 0)
      crossings.set(id, { point: { x: x * step, y: y * step }, neighbors: [] })
    }
    return id
  }

  function connect(a: number, b: number) {
    crossings.get(a)!.neighbors.push(b)
    crossings.get(b)!.neighbors.push(a)
  }

  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const nw = row * columns + column
      const ne = nw + 1
      const sw = nw + columns
      const se = sw + 1
      const [a, b, c, d] = [
        crossing(nw, ne),
        crossing(ne, se),
        crossing(sw, se),
        crossing(nw, sw)
      ].filter((edge) => edge !== null)
      if (c !== undefined && d !== undefined) {
        // Resolve the two diagonal cases using the bilinear saddle. At an
        // exact tie use NW–SE connectivity to keep traversal deterministic.
        const nwSe =
          (values[nw] - level) * (values[se] - level) >=
          (values[ne] - level) * (values[sw] - level)
        connect(a, nwSe ? b : d)
        connect(c, nwSe ? d : b)
      } else if (b !== undefined) {
        connect(a, b)
      }
    }
  }

  const visited = new Set<number>()
  const rings: WorldPoint[][] = []
  for (const start of crossings.keys()) {
    if (visited.has(start)) continue
    const points: WorldPoint[] = []
    let previous: number | undefined
    let current = start
    do {
      visited.add(current)
      const { point, neighbors } = crossings.get(current)!
      const last = points.at(-1)
      if (last?.x !== point.x || last.y !== point.y) points.push(point)
      const next = neighbors[0] === previous ? neighbors[1] : neighbors[0]
      previous = current
      current = next
    } while (current !== start)
    const first = points[0]
    const last = points.at(-1)!
    if (first.x === last.x && first.y === last.y) points.pop()
    // A level that touches only a point or edge has no ring to stroke.
    let twiceArea = 0
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      twiceArea +=
        (a.x - first.x) * (b.y - first.y) - (a.y - first.y) * (b.x - first.x)
    }
    if (twiceArea !== 0) rings.push(points)
  }
  return rings
}

export type DensityMode = 'contours' | 'cells' | 'graph'

export function createDensityContours<NodeData = unknown, EdgeData = unknown>(
  onReport: (message: string) => void
) {
  let mode: DensityMode = 'contours'
  let coreLevel = 8
  let lastReport = ''
  let cache:
    | {
        nodes: RenderSnapshot<NodeData, EdgeData>['nodes']
        size: number
        grid: DensityGrid
        samples?: ReturnType<typeof sampleDensity>
        outer?: WorldPoint[][]
        core?: { level: number; rings: WorldPoint[][] }
      }
    | undefined
  const report = (message: string) => {
    if (lastReport === message) return
    lastReport = message
    onReport(message)
  }
  const layer: CanvasGraphLayer<NodeData, EdgeData> = {
    id: 'host-density-contours',
    type: 'canvas',
    order: 'underlay',
    coordinates: 'screen',
    draw(context, { snapshot, viewport, worldToScreen }) {
      if (mode === 'graph') {
        report('Graph only. Density is hidden.')
        return
      }
      const size = 2 ** Math.round(Math.log2(cellSize / viewport.zoom))
      if (cache?.nodes !== snapshot.nodes || cache.size !== size) {
        cache = {
          nodes: snapshot.nodes,
          size,
          grid: computeDensityGrid(snapshot, { cellSize })
        }
      }
      const { grid } = cache
      const cellSummary = `${grid.nodeCount} nodes in ${grid.cells.length} cells, up to ${grid.maxValue} per cell. World cell width ${grid.worldCellSize}.`
      if (mode === 'cells') {
        paintDensityGrid(context, grid, viewport)
        report(`Density cells. ${cellSummary}`)
        return
      }

      const samples = (cache.samples ??= sampleDensity(grid))
      if (samples.kind !== 'samples') {
        paintDensityGrid(context, grid, viewport)
        report(
          samples.kind === 'budget'
            ? `Density cells shown. Contours exceed the ${contourSampleLimit}-sample limit. Zoom out to try again. ${cellSummary}`
            : 'Density cells shown. No visible density to outline.'
        )
        return
      }
      const outer = (cache.outer ??= traceDensity(samples, outerContour.level))
      if (cache.core?.level !== coreLevel) {
        cache.core = {
          level: coreLevel,
          rings: traceDensity(samples, coreLevel)
        }
      }
      const { rings: core } = cache.core
      if (!outer.length && !core.length) {
        paintDensityGrid(context, grid, viewport)
        report(
          `Density cells shown. No closed contour at these levels. ${cellSummary}`
        )
        return
      }
      for (const { rings, color, dash } of [
        { rings: outer, ...outerContour },
        { rings: core, ...coreContour }
      ]) {
        context.beginPath()
        for (const ring of rings) {
          const start = worldToScreen(ring[0])
          context.moveTo(start.x, start.y)
          for (let i = 1; i < ring.length; i++) {
            const point = worldToScreen(ring[i])
            context.lineTo(point.x, point.y)
          }
          context.closePath()
        }
        context.strokeStyle = color
        context.lineWidth = 2.5
        context.lineJoin = 'round'
        context.setLineDash(dash)
        context.stroke()
      }
      const ringCount = (count: number) =>
        `${count} ${count === 1 ? 'ring' : 'rings'}`
      report(
        `Dashed at ${outerContour.level}: ${ringCount(outer.length)}. Solid at ${coreLevel}: ${ringCount(core.length)}. ${cellSummary}`
      )
    }
  }
  return {
    layer,
    setMode(next: DensityMode) {
      mode = next
    },
    setCoreLevel(next: number) {
      if (!Number.isFinite(next) || next <= outerContour.level)
        throw new RangeError('The core level must be above the outer level.')
      coreLevel = next
    }
  }
}
