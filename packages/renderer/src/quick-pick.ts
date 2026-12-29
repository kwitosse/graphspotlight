import { addIncidentEdges } from './incident-edges.js'
import type { RenderEdge, RenderNode, RenderSnapshot } from './contract.js'
import { createEdgeShaper } from './edge-geometry.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import { badgeBounds } from './node-decorations.js'
import { nodeExtent, nodeZoom, sameNodeBody } from './node-shapes.js'
import {
  edgeEndPlaces,
  recordChanges,
  type RecordChanges
} from './record-changes.js'
import { MIN_NODE_HIT_SIZE } from './spatial-scene.js'
import type { WorldPoint } from './viewport.js'

/** World center and half extents of each node. */
interface NodeRows {
  readonly boxes: Float32Array
  /** Bounds the error of 32-bit coordinates. */
  rounding: number
  /** CSS pixels from the center within which the pointer hits every node. */
  reach: number
}

/**
 * World bounds of the node centers, anchors and route points of each edge, as
 * the first and last point of a straight edge or as opposite corners.
 */
interface EdgeRows {
  readonly ends: Float32Array
  /** Extra CSS pixels and world units of a bent edge. */
  readonly bend: Float32Array
  readonly bent: Uint8Array
  rounding: number
  width: number
  marker: number
}

const nodeRows = new WeakMap<object, NodeRows>()
const edgeRows = new WeakMap<
  object,
  { readonly nodes: object; readonly rows: EdgeRows }
>()

export interface PickCandidates {
  /** In paint order, like the edges. */
  readonly nodes: readonly number[]
  readonly edges: readonly number[]
}

/**
 * Places of the items that may be under a point. The rows are in world units
 * and stay valid for every camera, so a pick after a pan or zoom does not
 * resolve all shapes again. One linear scan of 300,000 edges takes about a
 * millisecond.
 */
export function pickCandidates(
  snapshot: RenderSnapshot,
  { x, y }: WorldPoint,
  /** Narrowest painted stroke when widths scale with zoom. */
  minStroke: number
): PickCandidates {
  const { zoom } = snapshot.viewport
  const nodes = recordChanges(snapshot.nodes)
  const edges = recordChanges(snapshot.edges)

  const isNodeNear = (
    { boxes, rounding, reach }: NodeRows,
    place: number
  ): boolean => {
    const at = place * 4
    const margin = rounding + reach / zoom
    return (
      Math.abs(boxes[at] - x) <= boxes[at + 2] + margin &&
      Math.abs(boxes[at + 1] - y) <= boxes[at + 3] + margin
    )
  }
  const single = createNodeRows(1)
  const foundNodes = search(nodes, nodes.changed.keys(), rowsOfNodes(nodes), {
    near: isNodeNear,
    nearChanged(place) {
      single.rounding = 0
      writeNodeRow(single, 0, nodes.changed.get(place) ?? nodes.base[place])
      return isNodeNear(single, 0)
    }
  })

  const isEdgeNear = (rows: EdgeRows, place: number): boolean => {
    const at = place * 4
    const { ends, bend, bent } = rows
    const fromX = ends[at],
      fromY = ends[at + 1],
      toX = ends[at + 2],
      toY = ends[at + 3]
    const strokeReach = (rows.width * Math.max(1, zoom)) / 2
    let reach =
      (Math.max(6, strokeReach, minStroke / 2, rows.marker) + 1) / zoom +
      rows.rounding
    if (bent[place] === 1) reach += bend[place * 2] / zoom + bend[place * 2 + 1]
    if (
      (fromX < toX ? fromX : toX) - reach > x ||
      (fromX < toX ? toX : fromX) + reach < x ||
      (fromY < toY ? fromY : toY) - reach > y ||
      (fromY < toY ? toY : fromY) + reach < y
    )
      return false
    if (bent[place] === 1) return true
    const dx = toX - fromX,
      dy = toY - fromY
    const area = dx * (y - fromY) - dy * (x - fromX)
    // Without a square root, which this loop would feel.
    return area * area <= reach * reach * (dx * dx + dy * dy) * 1.000001
  }
  // A changed node can bend its edges elsewhere without changing their records.
  const changedEdges = new Set(edges.changed.keys())
  for (const [place, node] of nodes.changed)
    if (!sameNodeBody(node, nodes.base[place]))
      addIncidentEdges(
        edgeEndPlaces(edges, nodes),
        nodes.base.length,
        place,
        changedEdges
      )
  const rows = rowsOfEdges(snapshot, edges, nodes)
  const one = createEdgeRows(1)
  const write =
    changedEdges.size + edges.raised.length > 0
      ? edgeRowWriter(snapshot)
      : undefined
  const foundEdges = search(edges, changedEdges, rows, {
    near: isEdgeNear,
    nearChanged(place) {
      one.rounding = one.width = one.marker = 0
      write?.(one, 0, place)
      return isEdgeNear(one, 0)
    }
  })
  return { nodes: foundNodes, edges: foundEdges }
}

function search<Rows>(
  { base, raised }: RecordChanges<unknown>,
  changed: Iterable<number>,
  rows: Rows,
  test: {
    near(rows: Rows, place: number): boolean
    nearChanged(place: number): boolean
  }
): number[] {
  const skipped = new Set([...changed, ...raised])
  const found: number[] = []
  for (let place = 0; place < base.length; place++)
    if (test.near(rows, place) && !skipped.has(place)) found.push(place)
  if (skipped.size === 0) return found
  const onTop = new Set(raised)
  for (const place of skipped)
    if (!onTop.has(place) && test.nearChanged(place)) found.push(place)
  found.sort((a, b) => a - b)
  for (const place of raised) if (test.nearChanged(place)) found.push(place)
  return found
}

// Half the distance between neighboring 32-bit floats, with some margin.
const roundingAt = (value: number) => Math.abs(value) * 2 ** -22

function createNodeRows(count: number): NodeRows {
  return {
    boxes: new Float32Array(count * 4),
    rounding: 0,
    reach: MIN_NODE_HIT_SIZE / 2
  }
}

function writeNodeRow(rows: NodeRows, at: number, node: RenderNode): void {
  const { x, y } = node.position
  let extent = nodeExtent(node)
  const badges = node.style.badges === undefined ? null : badgeBounds(node)
  if (badges)
    extent = {
      x: Math.max(extent.x, -badges.minX, badges.maxX),
      y: Math.max(extent.y, -badges.minY, badges.maxY)
    }
  rows.boxes[at * 4] = x
  rows.boxes[at * 4 + 1] = y
  rows.boxes[at * 4 + 2] = extent.x
  rows.boxes[at * 4 + 3] = extent.y
  rows.reach = Math.max(
    rows.reach,
    Math.max(extent.x, extent.y) * nodeZoom(node, 0)
  )
  rows.rounding = Math.max(
    rows.rounding,
    roundingAt(x) + roundingAt(extent.x),
    roundingAt(y) + roundingAt(extent.y)
  )
}

function rowsOfNodes({ base }: RecordChanges<RenderNode>): NodeRows {
  let rows = nodeRows.get(base)
  if (!rows) {
    rows = createNodeRows(base.length)
    for (let place = 0; place < base.length; place++)
      writeNodeRow(rows, place, base[place])
    if (arePreparedRecords(base)) nodeRows.set(base, rows)
  }
  return rows
}

function createEdgeRows(count: number): EdgeRows {
  return {
    ends: new Float32Array(count * 4),
    bend: new Float32Array(count * 2),
    bent: new Uint8Array(count),
    rounding: 0,
    width: 0,
    marker: 0
  }
}

function rowsOfEdges(
  snapshot: RenderSnapshot,
  { base }: RecordChanges<RenderEdge>,
  nodes: RecordChanges<RenderNode>
): EdgeRows {
  const cached = edgeRows.get(base)
  if (cached?.nodes === nodes.base) return cached.rows
  const rows = createEdgeRows(base.length)
  const write = edgeRowWriter({ ...snapshot, nodes: nodes.base, edges: base })
  for (let place = 0; place < base.length; place++) write(rows, place, place)
  if (arePreparedRecords(base) && arePreparedRecords(nodes.base))
    edgeRows.set(base, { nodes: nodes.base, rows })
  return rows
}

function edgeRowWriter(snapshot: RenderSnapshot) {
  const { fans, edgeAt, endsAt } = createEdgeShaper(snapshot)
  return (rows: EdgeRows, at: number, place: number): void => {
    const edge = edgeAt(place)
    const { style, sourcePoint, targetPoint } = edge
    let fromX = sourcePoint.x,
      fromY = sourcePoint.y,
      toX = targetPoint.x,
      toY = targetPoint.y
    const count = fans?.at(place).count ?? 1
    const bent =
      count > 1 ||
      style.curved ||
      (style.shape !== undefined && style.shape !== 'line') ||
      edge.route !== undefined ||
      edge.sourceAnchor !== undefined ||
      edge.targetAnchor !== undefined ||
      edge.sourceKey === edge.targetKey
    if (bent) {
      const xs = [fromX, toX],
        ys = [fromY, toY]
      for (const point of [
        ...(edge.route ?? []),
        edge.sourceAnchor,
        edge.targetAnchor
      ])
        if (point) {
          xs.push(point.x)
          ys.push(point.y)
        }
      fromX = xs.reduce((a, b) => Math.min(a, b))
      toX = xs.reduce((a, b) => Math.max(a, b))
      fromY = ys.reduce((a, b) => Math.min(a, b))
      toY = ys.reduce((a, b) => Math.max(a, b))
      const extent = Math.max(
        0,
        ...endsAt(place).flatMap((node) => {
          if (!node) return [12]
          const { x, y } = nodeExtent(node)
          return [x, y]
        })
      )
      // Covers the widest curve of a fan, a loop and the stub of an anchor.
      rows.bend[at * 2] = 44 * Math.max(1, count)
      rows.bend[at * 2 + 1] = extent * 4
      rows.bent[at] = 1
    } else rows.bent[at] = 0
    rows.ends[at * 4] = fromX
    rows.ends[at * 4 + 1] = fromY
    rows.ends[at * 4 + 2] = toX
    rows.ends[at * 4 + 3] = toY
    // Two rounded coordinates, and their product in the distance test.
    rows.rounding = Math.max(
      rows.rounding,
      4 * roundingAt(fromX),
      4 * roundingAt(fromY),
      4 * roundingAt(toX),
      4 * roundingAt(toY)
    )
    rows.width = Math.max(rows.width, style.strokeWidth)
    rows.marker = Math.max(
      rows.marker,
      style.arrow.size,
      style.startMarker?.size ?? 0,
      style.endMarker?.size ?? 0
    )
  }
}
