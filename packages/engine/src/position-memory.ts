import {
  validateRawGraph,
  type GraphAttributeValue,
  type GraphId,
  type GraphSnapshot,
  type Point,
  type RawGraph,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'

import { GRAPHORA_COLLAPSE_ATTRIBUTE } from './collapse.js'

export interface GraphPositionMemoryOptions {
  readonly newNodeDistance?: number
}

export interface GraphPositionMemory {
  capture(snapshot: GraphSnapshot): void
  prepare<NodeData, EdgeData>(
    graph: RawGraphInput<NodeData, EdgeData>
  ): RawGraph<NodeData, EdgeData>
  clear(): void
  readonly size: number
}

const DEFAULT_NEW_NODE_DISTANCE = 72
// Share of the new-node distance that added nodes keep from every other node.
// The defaults leave room for a short label under each node.
const NEW_NODE_CLEARANCE = 0.9
const MAX_PLACEMENT_RINGS = 12
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/**
 * Remembers finite node positions across derived graph visibility changes.
 * State belongs to this helper instance and is never written into source input.
 */
export function createGraphPositionMemory(
  options: GraphPositionMemoryOptions = {}
): GraphPositionMemory {
  const distance = options.newNodeDistance ?? DEFAULT_NEW_NODE_DISTANCE

  if (!Number.isFinite(distance) || distance < 0) {
    throw new RangeError(
      'newNodeDistance must be a finite non-negative number.'
    )
  }

  const positions = new Map<string, Point>()
  const collapsedPositionByMember = new Map<string, Point>()

  return {
    capture(snapshot) {
      for (const node of snapshot.nodes) {
        if (isFinitePoint(node.position)) {
          positions.set(normalizedKey(node.id), copyPoint(node.position))
          for (const memberId of collapsedMemberIds(node.attributes)) {
            collapsedPositionByMember.set(
              normalizedKey(memberId),
              copyPoint(node.position)
            )
          }
        }
      }
    },
    prepare(graph) {
      // Validate all nodes and edges before publishing anything to memory.
      validateRawGraph(graph)

      const resolved = new Map<string, Point>()
      // Incoming finite coordinates are controlled values and always win.
      for (const node of graph.nodes) {
        if (node.position !== undefined) {
          if (isFinitePoint(node.position)) {
            const point = copyPoint(node.position)
            resolved.set(normalizedKey(node.id), point)
            positions.set(normalizedKey(node.id), point)
          }
          continue
        }

        const remembered = positions.get(normalizedKey(node.id))
        if (remembered !== undefined) {
          resolved.set(normalizedKey(node.id), copyPoint(remembered))
        }
      }

      const neighbors = neighborKeys(graph)
      const pendingKeys = new Set(
        graph.nodes
          .filter(
            (node) =>
              node.position === undefined &&
              !resolved.has(normalizedKey(node.id))
          )
          .map((node) => normalizedKey(node.id))
      )
      const occupied = createOccupiedPoints(
        distance * NEW_NODE_CLEARANCE,
        resolved.values()
      )
      const place = (key: string, point: Point) => {
        resolved.set(key, point)
        occupied.add(point)
      }
      const queue = [...resolved.keys()]
      let queueIndex = 0

      while (queueIndex < queue.length) {
        const anchorKey = queue[queueIndex++]
        for (const key of neighbors.get(anchorKey) ?? []) {
          if (!pendingKeys.has(key)) continue
          const anchors = [...(neighbors.get(key) ?? [])]
            .map((neighborKey) => resolved.get(neighborKey))
            .filter(isFinitePoint)
          if (anchors.length === 0) continue
          place(key, freePoint(centroid(anchors), key, distance, occupied))
          pendingKeys.delete(key)
          queue.push(key)
        }
      }

      const fallbackCenter = centroid([
        ...resolved.values(),
        ...positions.values()
      ])
      let fallbackIndex = 0
      for (const node of graph.nodes) {
        const key = normalizedKey(node.id)
        if (!pendingKeys.has(key)) continue
        const groupAnchor =
          collapsedPositionByMember.get(key) ??
          collapsedGroupAnchor(node, positions)
        if (groupAnchor !== null && groupAnchor !== undefined) {
          place(key, freePoint(groupAnchor, key, distance, occupied))
          continue
        }
        let point = fallbackPoint(fallbackCenter, fallbackIndex++, distance)
        while (distance > 0 && occupied.near(point))
          point = fallbackPoint(fallbackCenter, fallbackIndex++, distance)
        place(key, point)
      }

      const preparedNodes = graph.nodes.map((node) => {
        const position = resolved.get(normalizedKey(node.id))
        if (position === undefined) return node
        positions.set(normalizedKey(node.id), copyPoint(position))
        return { ...node, position: copyPoint(position) }
      })

      // Preserve array/item identity where possible while returning fresh input.
      return {
        nodes: preparedNodes,
        ...(graph.edges === undefined ? {} : { edges: [...graph.edges] })
      }
    },
    clear() {
      positions.clear()
      collapsedPositionByMember.clear()
    },
    get size() {
      return positions.size
    }
  }
}

function neighborKeys<NodeData, EdgeData>(
  graph: RawGraphInput<NodeData, EdgeData>
): ReadonlyMap<string, ReadonlySet<string>> {
  const result = new Map<string, Set<string>>()
  const visible = new Set(graph.nodes.map((node) => normalizedKey(node.id)))
  for (const edge of graph.edges ?? []) {
    const source = normalizedKey(edge.source)
    const target = normalizedKey(edge.target)
    if (!visible.has(source) || !visible.has(target) || source === target)
      continue
    append(result, source, target)
    append(result, target, source)
  }
  return result
}

function append(
  map: Map<string, Set<string>>,
  key: string,
  value: string
): void {
  const values = map.get(key)
  if (values === undefined) map.set(key, new Set([value]))
  else values.add(value)
}

function collapsedGroupAnchor(
  node: RawNode,
  positions: ReadonlyMap<string, Point>
): Point | null {
  const metadata = node.attributes?.[GRAPHORA_COLLAPSE_ATTRIBUTE]
  if (!isRecord(metadata) || !Array.isArray(metadata.sourceNodeIds)) return null
  const memberPositions = metadata.sourceNodeIds
    .filter(isGraphId)
    .map((id) => positions.get(normalizedKey(id)))
    .filter(isFinitePoint)
  return memberPositions.length === 0 ? null : centroid(memberPositions)
}

function collapsedMemberIds(
  attributes: Readonly<Record<string, GraphAttributeValue>>
): readonly GraphId[] {
  const metadata = attributes[GRAPHORA_COLLAPSE_ATTRIBUTE]
  if (!isRecord(metadata) || !Array.isArray(metadata.sourceNodeIds)) return []
  return metadata.sourceNodeIds.filter(isGraphId)
}

function centroid(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 }
  const total = points.reduce(
    (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }),
    { x: 0, y: 0 }
  )
  return { x: total.x / points.length, y: total.y / points.length }
}

interface OccupiedPoints {
  add(point: Point): void
  /** Whether a point lies closer than the clearance to an occupied one. */
  near(point: Point): boolean
}

function createOccupiedPoints(
  clearance: number,
  points: Iterable<Point>
): OccupiedPoints {
  const cells = new Map<string, Point[]>()
  const cell = (value: number) => Math.floor(value / clearance)
  const occupied: OccupiedPoints = {
    add(point) {
      if (clearance === 0) return
      const key = `${cell(point.x)}:${cell(point.y)}`
      const found = cells.get(key)
      if (found === undefined) cells.set(key, [point])
      else found.push(point)
    },
    near(point) {
      if (clearance === 0) return false
      for (let dx = -1; dx <= 1; dx += 1)
        for (let dy = -1; dy <= 1; dy += 1) {
          const key = `${cell(point.x) + dx}:${cell(point.y) + dy}`
          for (const other of cells.get(key) ?? [])
            if (Math.hypot(other.x - point.x, other.y - point.y) < clearance)
              return true
        }
      return false
    }
  }
  for (const point of points) occupied.add(point)
  return occupied
}

/** Places a node beside its anchor, on the nearest ring that has room. */
function freePoint(
  origin: Point,
  key: string,
  distance: number,
  occupied: OccupiedPoints
): Point {
  const start = (stableHash(key) / 0x1_0000_0000) * Math.PI * 2
  let point = ringPoint(origin, start, distance)
  if (distance === 0) return point
  for (let ring = 1; ring <= MAX_PLACEMENT_RINGS; ring += 1) {
    for (let slot = 0; slot < ring * 12; slot += 1) {
      point = ringPoint(origin, start + slot * GOLDEN_ANGLE, distance * ring)
      if (!occupied.near(point)) return point
    }
  }
  return point
}

function ringPoint(origin: Point, angle: number, radius: number): Point {
  return {
    x: origin.x + Math.cos(angle) * radius,
    y: origin.y + Math.sin(angle) * radius
  }
}

function fallbackPoint(origin: Point, index: number, distance: number): Point {
  return ringPoint(
    origin,
    index * GOLDEN_ANGLE,
    distance * Math.sqrt(index + 1)
  )
}

function stableHash(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function normalizedKey(id: GraphId): string {
  return String(id)
}

function isFinitePoint(value: unknown): value is Point {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  )
}

function isGraphId(value: GraphAttributeValue): value is GraphId {
  return (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
}

function isRecord(
  value: unknown
): value is Record<string, GraphAttributeValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function copyPoint(point: Point): Point {
  return { x: point.x, y: point.y }
}
