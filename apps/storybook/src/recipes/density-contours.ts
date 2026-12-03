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
type Link = { to: number; through?: WorldPoint }
type Crossing = { point: WorldPoint; links: Link[] }

/** Closed, piecewise-linear isolines through interpolated cell-center samples. */
export function traceDensity(samples: Samples, level: number): WorldPoint[][] {
  if (!Number.isFinite(level) || level <= 0) return []
  const { values, columns, rows, left, top, step } = samples
  const crossings = new Map<number, Crossing>()

  function samplePoint(index: number, dx = 0, dy = 0): WorldPoint {
    return {
      x: (left + (index % columns) + 0.5 + dx) * step,
      y: (top + Math.floor(index / columns) + 0.5 + dy) * step
    }
  }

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
      crossings.set(id, {
        point: samplePoint(a, vertical ? 0 : t, vertical ? t : 0),
        links: []
      })
    }
    return id
  }

  function connect(a: number, b: number, through?: WorldPoint) {
    crossings.get(a)!.links.push({ to: b, through })
    crossings.get(b)!.links.push({ to: a, through })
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
        const corners = [nw, ne, se, sw]
        const below = corners.findIndex((index) => values[index] < level)
        // Three level-valued corners and a lower corner form two level edges
        // meeting at the opposite corner. A chord would cut below the level.
        const through =
          corners.filter((index) => values[index] === level).length === 3
            ? samplePoint(corners[(below + 2) % 4])
            : undefined
        connect(a, b, through)
      }
    }
  }

  const visited = new Set<number>()
  const rings: WorldPoint[][] = []
  for (const start of crossings.keys()) {
    if (visited.has(start)) continue
    const walk: WorldPoint[] = []
    let previous: number | undefined
    let current = start
    do {
      visited.add(current)
      const { point, links } = crossings.get(current)!
      const link = links[0].to === previous ? links[1] : links[0]
      walk.push(point)
      if (link.through) walk.push(link.through)
      previous = current
      current = link.to
    } while (current !== start)
    walk.push(walk[0])

    // Exact contacts can revisit a vertex while following distinct lattice
    // edges. Close each cycle there and discard point contacts and retraces.
    const path: WorldPoint[] = []
    const indices = new Map<string, number>()
    const vertex = ({ x, y }: WorldPoint) => `${x}:${y}`
    for (const point of walk) {
      const key = vertex(point)
      const index = indices.get(key)
      if (index === undefined) {
        indices.set(key, path.length)
        path.push(point)
        continue
      }
      const first = path[index]
      let twiceArea = 0
      for (let i = index + 1; i < path.length - 1; i++) {
        const a = path[i]
        const b = path[i + 1]
        twiceArea +=
          (a.x - first.x) * (b.y - first.y) - (a.y - first.y) * (b.x - first.x)
      }
      if (twiceArea !== 0) rings.push(path.slice(index))
      for (const removed of path.splice(index + 1))
        indices.delete(vertex(removed))
    }
  }
  return rings
}

export type DensityMode = 'contours' | 'cells' | 'graph'
export type DensityFrame =
  | { mode: 'cells' | 'graph'; message: string }
  | {
      mode: 'contours'
      message: string
      outer: boolean
      coreLevel: number | null
    }

export function createDensityContours<NodeData = unknown, EdgeData = unknown>(
  onReport: (frame: DensityFrame) => void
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
  const report = (frame: DensityFrame) => {
    if (lastReport === frame.message) return
    lastReport = frame.message
    onReport(frame)
  }
  const layer: CanvasGraphLayer<NodeData, EdgeData> = {
    id: 'host-density-contours',
    type: 'canvas',
    order: 'underlay',
    coordinates: 'screen',
    draw(context, { snapshot, viewport, worldToScreen }) {
      if (mode === 'graph') {
        report({ mode: 'graph', message: 'Graph only. Density is hidden.' })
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
        report({ mode: 'cells', message: `Density cells. ${cellSummary}` })
        return
      }

      const samples = (cache.samples ??= sampleDensity(grid))
      if (samples.kind !== 'samples') {
        paintDensityGrid(context, grid, viewport)
        report({
          mode: 'cells',
          message:
            samples.kind === 'budget'
              ? `Density cells shown. Contours exceed the ${contourSampleLimit}-sample limit. Zoom out to try again. ${cellSummary}`
              : 'Density cells shown. No visible density to outline.'
        })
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
        report({
          mode: 'cells',
          message: `Density cells shown. No closed contour at these levels. ${cellSummary}`
        })
        return
      }
      for (const { rings, color, dash } of [
        { rings: outer, ...outerContour },
        { rings: core, ...coreContour }
      ]) {
        if (!rings.length) continue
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
      report({
        mode: 'contours',
        message: `Dashed at ${outerContour.level}: ${ringCount(outer.length)}. Solid at ${coreLevel}: ${ringCount(core.length)}. ${cellSummary}`,
        outer: outer.length > 0,
        coreLevel: core.length > 0 ? coreLevel : null
      })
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
