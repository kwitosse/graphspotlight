// Numbers that describe how good a picture is. Positions are node centres in a
// Map by node id. Routes are optional: edge index -> points between the ends.

import { openGroups } from './graphs.mjs'

/** All pairs of line segments from different edges that cross. */
export function countCrossings(edges, segments) {
  if (segments.length === 0) return 0
  // A grid keeps this fast. A pair counts only in the cell of its crossing.
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { a, b } of segments) {
    minX = Math.min(minX, a.x, b.x)
    minY = Math.min(minY, a.y, b.y)
    maxX = Math.max(maxX, a.x, b.x)
    maxY = Math.max(maxY, a.y, b.y)
  }
  const cells = Math.max(
    1,
    Math.min(256, Math.round(Math.sqrt(segments.length)))
  )
  const width = Math.max(1e-9, (maxX - minX) / cells)
  const height = Math.max(1e-9, (maxY - minY) / cells)
  const column = (x) => Math.min(cells - 1, Math.floor((x - minX) / width))
  const row = (y) => Math.min(cells - 1, Math.floor((y - minY) / height))
  const grid = new Map()
  segments.forEach((segment, index) => {
    const { a, b } = segment
    const [c0, c1] = [column(Math.min(a.x, b.x)), column(Math.max(a.x, b.x))]
    const [r0, r1] = [row(Math.min(a.y, b.y)), row(Math.max(a.y, b.y))]
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        // Skip cells that the line does not touch.
        if (r0 !== r1 && c0 !== c1 && !touchesCell(a, b, c, r)) continue
        const key = r * cells + c
        const list = grid.get(key)
        if (list) list.push(index)
        else grid.set(key, [index])
      }
  })
  function touchesCell(a, b, c, r) {
    const x0 = minX + c * width - 1e-6
    const y0 = minY + r * height - 1e-6
    const x1 = x0 + width + 2e-6
    const y1 = y0 + height + 2e-6
    const side = (x, y) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
    const s = [side(x0, y0), side(x1, y0), side(x0, y1), side(x1, y1)]
    return !(s.every((v) => v > 0) || s.every((v) => v < 0))
  }
  let crossings = 0
  for (const [key, list] of grid)
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const one = segments[list[i]]
        const two = segments[list[j]]
        if (one.edge === two.edge) continue
        const e = edges[one.edge]
        const f = edges[two.edge]
        if (
          e.source === f.source ||
          e.source === f.target ||
          e.target === f.source ||
          e.target === f.target
        )
          continue
        const point = crossing(one.a, one.b, two.a, two.b)
        if (point && row(point.y) * cells + column(point.x) === key) crossings++
      }
  return crossings
}

function crossing(a, b, c, d) {
  const rx = b.x - a.x
  const ry = b.y - a.y
  const sx = d.x - c.x
  const sy = d.y - c.y
  const det = rx * sy - ry * sx
  if (Math.abs(det) < 1e-12) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / det
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / det
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) return null
  return { x: a.x + t * rx, y: a.y + t * ry }
}

/** Pairs of node boxes that share more than a hair of area. */
export function countOverlaps(points, size) {
  const { width, height } = size
  const grid = new Map()
  let pairs = 0
  for (const point of points) {
    const c = Math.floor(point.x / width)
    const r = Math.floor(point.y / height)
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++)
        for (const other of grid.get(`${r + dr},${c + dc}`) ?? [])
          if (
            Math.abs(other.x - point.x) < width - 0.01 &&
            Math.abs(other.y - point.y) < height - 0.01
          )
            pairs++
    const key = `${r},${c}`
    if (grid.has(key)) grid.get(key).push(point)
    else grid.set(key, [point])
  }
  return pairs
}

function throughNodes(edges, segments, positions, size) {
  const { width, height } = size
  const cell = Math.max(width, height) * 2
  const grid = new Map()
  for (const [id, point] of positions) {
    const key = `${Math.floor(point.x / cell)},${Math.floor(point.y / cell)}`
    if (grid.has(key)) grid.get(key).push([id, point])
    else grid.set(key, [[id, point]])
  }
  // A little smaller than the node, so that touching a border is fine.
  const halfW = width / 2 - 1
  const halfH = height / 2 - 1
  const hits = new Set()
  for (const { a, b, edge } of segments) {
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / cell)
    )
    const seen = new Set()
    for (let step = 0; step <= steps; step++) {
      const c = Math.floor((a.x + ((b.x - a.x) * step) / steps) / cell)
      const r = Math.floor((a.y + ((b.y - a.y) * step) / steps) / cell)
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) seen.add(`${c + dc},${r + dr}`)
    }
    for (const key of seen)
      for (const [id, p] of grid.get(key) ?? []) {
        if (id === edges[edge].source || id === edges[edge].target) continue
        if (hitsBox(a, b, p, halfW, halfH)) hits.add(`${edge}|${id}`)
      }
  }
  return hits.size
}

function hitsBox(a, b, p, halfW, halfH) {
  let from = 0
  let to = 1
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, p.x - halfW, p.x + halfW],
    [a.y, b.y - a.y, p.y - halfH, p.y + halfH]
  ]) {
    if (Math.abs(delta) < 1e-12) {
      if (start < low || start > high) return false
      continue
    }
    const t1 = (low - start) / delta
    const t2 = (high - start) / delta
    from = Math.max(from, Math.min(t1, t2))
    to = Math.min(to, Math.max(t1, t2))
    if (from > to) return false
  }
  return true
}

/**
 * Normalized stress with the best possible scale: 0 means that distances in the
 * picture match distances in the graph. Uses up to 100 start nodes.
 */
export function measureStress(graph, positions) {
  const ids = graph.nodes.map(({ id }) => id)
  const index = new Map(ids.map((id, i) => [id, i]))
  const neighbors = ids.map(() => [])
  for (const { source, target } of graph.edges) {
    neighbors[index.get(source)].push(index.get(target))
    neighbors[index.get(target)].push(index.get(source))
  }
  const xs = ids.map((id) => positions.get(id).x)
  const ys = ids.map((id) => positions.get(id).y)
  const sources = Math.min(100, ids.length)
  let sumRatio = 0
  let sumRatioSquared = 0
  let pairs = 0
  for (let s = 0; s < sources; s++) {
    const start = Math.floor((s * ids.length) / sources)
    const distance = new Int32Array(ids.length).fill(-1)
    distance[start] = 0
    const queue = [start]
    for (let head = 0; head < queue.length; head++)
      for (const next of neighbors[queue[head]])
        if (distance[next] < 0) {
          distance[next] = distance[queue[head]] + 1
          queue.push(next)
        }
    for (const node of queue) {
      if (node === start) continue
      const ratio =
        Math.hypot(xs[node] - xs[start], ys[node] - ys[start]) / distance[node]
      sumRatio += ratio
      sumRatioSquared += ratio * ratio
      pairs++
    }
  }
  if (pairs === 0 || sumRatioSquared === 0) return 0
  // Minimum over all scales of the mean of (scale * drawn / graph - 1)^2.
  return 1 - (sumRatio * sumRatio) / (sumRatioSquared * pairs)
}

function angularResolution(graph, positions, bendsOf) {
  const angles = new Map()
  graph.edges.forEach(({ source, target }, edge) => {
    const a = positions.get(source)
    const b = positions.get(target)
    const bends = bendsOf(edge)
    const push = (id, from, to) => {
      if (!angles.has(id)) angles.set(id, [])
      angles.get(id).push(Math.atan2(to.y - from.y, to.x - from.x))
    }
    push(source, a, bends[0] ?? b)
    push(target, b, bends.at(-1) ?? a)
  })
  let sum = 0
  let count = 0
  for (const list of angles.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a - b)
    let smallest = list[0] + 2 * Math.PI - list.at(-1)
    for (let i = 1; i < list.length; i++)
      smallest = Math.min(smallest, list[i] - list[i - 1])
    sum += smallest / ((2 * Math.PI) / list.length)
    count++
  }
  return count === 0 ? 1 : sum / count
}

/** Pairs of an edge and an open group that holds neither of its ends. */
function throughGroups(graph, segments, positions) {
  const hits = new Set()
  const { size, groupPadding } = graph
  for (const [group, ids] of openGroups(graph)) {
    const own = new Set(ids)
    const xs = ids.map((id) => positions.get(id).x)
    const ys = ids.map((id) => positions.get(id).y)
    const [left, right] = [Math.min(...xs), Math.max(...xs)]
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
    const middle = { x: (left + right) / 2, y: (top + bottom) / 2 }
    // Touching a border is fine.
    const halfW = (right - left + size.width) / 2 + groupPadding - 1
    const halfH = (bottom - top + size.height) / 2 + groupPadding - 1
    for (const { a, b, edge } of segments) {
      const { source, target } = graph.edges[edge]
      if (own.has(source) || own.has(target)) continue
      if (hitsBox(a, b, middle, halfW, halfH)) hits.add(`${edge}|${group}`)
    }
  }
  return hits.size
}

/** Above this, crossings come from a sample of this many edges. */
const SAMPLED_EDGES = 5000

export function measureQuality(graph, positions, routes = new Map()) {
  for (const { id } of graph.nodes) {
    const point = positions.get(id)
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new Error(`Node ${id} has no usable position.`)
  }
  const bendsOf = (edge) => routes.get(edge) ?? []
  const segments = []
  const lengths = []
  let bends = 0
  graph.edges.forEach(({ source, target }, edge) => {
    const points = [
      positions.get(source),
      ...bendsOf(edge),
      positions.get(target)
    ]
    bends += countBends(points)
    let length = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      const part = Math.hypot(b.x - a.x, b.y - a.y)
      if (part < 1e-6) continue
      length += part
      segments.push({ edge, a, b })
    }
    lengths.push(length)
  })
  const { edges } = graph
  const share = Math.min(1, SAMPLED_EDGES / edges.length)
  // Every nth edge, so that the same graph always gives the same sample.
  const inSample = (edge) =>
    share === 1 || Math.floor(edge * share) !== Math.floor((edge - 1) * share)
  const sampled = segments.filter(({ edge }) => inSample(edge))
  const mean = lengths.reduce((sum, value) => sum + value, 0) / lengths.length
  const variance =
    lengths.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    lengths.length
  const points = [...positions.values()]
  const { width, height } = graph.size
  const span = (axis, extra) => {
    let low = Infinity
    let high = -Infinity
    for (const point of points) {
      low = Math.min(low, point[axis])
      high = Math.max(high, point[axis])
    }
    return high - low + extra
  }
  return {
    crossings: Math.round(countCrossings(edges, sampled) / share ** 2),
    overlaps: countOverlaps(points, graph.size),
    throughNodes: Math.round(
      throughNodes(edges, sampled, positions, graph.size) / share
    ),
    ...(graph.groupPadding === undefined
      ? {}
      : { throughGroups: throughGroups(graph, segments, positions) }),
    ...(share < 1 ? { sampledEdges: SAMPLED_EDGES } : {}),
    stress: measureStress(graph, positions),
    edgeLength: mean,
    edgeLengthVariation: mean > 0 ? Math.sqrt(variance) / mean : 0,
    bendsPerEdge: bends / Math.max(1, graph.edges.length),
    angularResolution: angularResolution(graph, positions, bendsOf),
    areaPerNode:
      (span('x', width) * span('y', height)) / (points.length * width * height)
  }
}

function countBends(points) {
  let count = 0
  for (let i = 1; i + 1 < points.length; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    const scale =
      Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y)
    if (scale > 1e-9 && Math.abs(cross) / scale > 0.02) count++
  }
  return count
}

/** How far nodes that both pictures share have moved, in mean edge lengths. */
export function measureMovement(before, after, edgeLength) {
  const moves = []
  for (const [id, a] of before) {
    const b = after.get(id)
    if (b) moves.push(Math.hypot(b.x - a.x, b.y - a.y) / edgeLength)
  }
  moves.sort((a, b) => a - b)
  return {
    meanMove: moves.reduce((sum, value) => sum + value, 0) / moves.length,
    medianMove: moves[Math.floor(moves.length / 2)],
    p95Move: moves[Math.floor(moves.length * 0.95)],
    maxMove: moves.at(-1)
  }
}
