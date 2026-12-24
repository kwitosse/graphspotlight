import {
  getSourceNodeSize,
  validateRawGraph,
  type GraphAttributeValue,
  type GraphId,
  type GraphSnapshot,
  type Point,
  type RawGraph,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import { DEFAULT_RENDER_THEME } from '@graphspotlight/renderer'

import { GRAPHORA_COLLAPSE_ATTRIBUTE } from './collapse.js'
import { estimateNodeLabelBlock } from './node-label-block.js'
import type { GraphNodeMeasurement } from './node-measurements.js'
import {
  createOccupiedPlaces,
  type NodeRoom,
  type NodeSize,
  type OccupiedPlaces
} from './occupied-places.js'
import { createDirectedGrowth } from './reading-direction.js'

export interface GraphPositionMemoryOptions {
  /**
   * How far a new node lands from its neighbors, unless the edges of the picture
   * share a direction. Then the usual length of these edges counts. Defaults to
   * 72.
   */
  readonly newNodeDistance?: number
}

export interface GraphPositionMemory {
  /** Pass `engine.getNodeMeasurements()` too when nodes are measured in the page. */
  capture(
    snapshot: GraphSnapshot,
    measurements?: readonly GraphNodeMeasurement[]
  ): void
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
// Rings beyond this one get no more slots, and the search takes larger steps
// after this many rings, so that it always comes to an end.
const MAX_RING = 24
const MAX_FULL_CIRCLES = 64
const FALLBACK_TRIES = 4096
// A longer label can reach over other nodes. Otherwise one sentence would push
// everything apart.
const MAX_LABEL_WIDTH = 200
// Label widths are rounded up to this, so that similar nodes share a search.
const LABEL_WIDTH_STEP = 20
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
  const measured = new Map<string, NodeSize>()

  return {
    capture(snapshot, measurements = []) {
      for (const { id, width, height } of measurements)
        measured.set(normalizedKey(id), { width, height })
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
      const rooms = new Map<string, NodeRoom>()
      const roomOf = (key: string) => rooms.get(key) ?? {}
      let sides = 0
      let sized = 0
      if (pendingKeys.size > 0) {
        const known = [...resolved.keys()].flatMap(
          (key) => measured.get(key) ?? []
        )
        // Most nodes are measured, so a new one will probably look like them.
        const typical =
          known.length * 2 > resolved.size ? averageSize(known) : undefined
        for (const { id, label, attributes } of graph.nodes) {
          const key = normalizedKey(id)
          const size =
            (attributes && getSourceNodeSize(attributes)) ??
            measured.get(key) ??
            (pendingKeys.has(key) ? typical : undefined)
          rooms.set(key, { size, label: label ? labelRoom(label) : undefined })
          if (!size) continue
          sized += 1
          sides += (size.width + size.height) / 2
        }
      }
      const occupied = createOccupiedPlaces(
        distance * NEW_NODE_CLEARANCE,
        sides / Math.max(1, sized)
      )
      if (pendingKeys.size > 0)
        // In a fixed order, so that a search does not depend on the data's order.
        for (const key of [...resolved.keys()].sort())
          occupied.add(resolved.get(key)!, roomOf(key))
      const freePoint = createPlaceFinder(occupied, distance)
      const place = (key: string, point: Point) => {
        resolved.set(key, point)
        occupied.add(point, roomOf(key))
        pendingKeys.delete(key)
      }
      const placeBesideNeighbors = (key: string) => {
        const anchors = [...(neighbors.get(key) ?? [])]
          .map((neighborKey) => resolved.get(neighborKey))
          .filter(isFinitePoint)
        place(key, freePoint(centroid(anchors), key, roomOf(key)))
      }
      const anchorOf = (node: RawNode) =>
        collapsedPositionByMember.get(normalizedKey(node.id)) ??
        collapsedGroupAnchor(node, positions)

      // A picture that reads in one direction continues in that direction.
      const anchored = new Set<string>()
      if (pendingKeys.size > 0)
        for (const node of graph.nodes) {
          const key = normalizedKey(node.id)
          if (pendingKeys.has(key) && anchorOf(node)) anchored.add(key)
        }
      const growAlong =
        distance === 0 || pendingKeys.size === 0
          ? null
          : createDirectedGrowth({
              edges: graph.edges ?? [],
              neighbors,
              placed: resolved,
              pending: pendingKeys,
              occupied,
              roomOf,
              isAnchored: (key) => anchored.has(key),
              place: (key, point) =>
                point ? place(key, point) : placeBesideNeighbors(key)
            })
      growAlong?.()

      const queue = [...resolved.keys()]
      let queueIndex = 0

      while (queueIndex < queue.length) {
        const anchorKey = queue[queueIndex++]
        for (const key of neighbors.get(anchorKey) ?? []) {
          if (!pendingKeys.has(key)) continue
          placeBesideNeighbors(key)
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
        const groupAnchor = anchorOf(node)
        if (groupAnchor !== null) {
          place(key, freePoint(groupAnchor, key, roomOf(key)))
          growAlong?.(key)
          continue
        }
        const room = roomOf(key)
        let point = fallbackPoint(fallbackCenter, fallbackIndex++, distance)
        for (let tries = 1; occupied.blocker(point, room); tries += 1) {
          // Larger steps bring the search out of a very large node.
          fallbackIndex += Math.floor(tries / FALLBACK_TRIES)
          point = fallbackPoint(fallbackCenter, fallbackIndex++, distance)
        }
        place(key, point)
        growAlong?.(key)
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
      measured.clear()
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

/** A circle without room for a node of this size. */
interface FullCircle {
  readonly center: Point
  readonly radius: number
  readonly room: NodeRoom
}

/**
 * Finds a place beside an anchor, on the nearest ring that has room. Rings that
 * an earlier search found full are skipped. Otherwise thousands of new nodes in
 * a crowded area would each search all of it.
 */
function createPlaceFinder(occupied: OccupiedPlaces, distance: number) {
  const fullCircles: FullCircle[] = []

  const firstRing = (origin: Point, room: NodeRoom): number => {
    let radius = 0
    for (const full of fullCircles)
      if (fitsIn(full.room, room))
        radius = Math.max(
          radius,
          full.radius -
            Math.hypot(full.center.x - origin.x, full.center.y - origin.y)
        )
    return 1 + Math.floor(radius / distance)
  }
  const remember = (full: FullCircle) => {
    const same = fullCircles.findIndex(
      ({ center, room }) =>
        center.x === full.center.x &&
        center.y === full.center.y &&
        fitsIn(room, full.room) &&
        fitsIn(full.room, room)
    )
    if (same !== -1) fullCircles.splice(same, 1)
    fullCircles.push(full)
    if (fullCircles.length <= MAX_FULL_CIRCLES) return
    fullCircles.sort((a, b) => b.radius - a.radius)
    fullCircles.pop()
  }

  return (origin: Point, key: string, room: NodeRoom): Point => {
    const start = (stableHash(key) / 0x1_0000_0000) * Math.PI * 2
    if (distance === 0) return ringPoint(origin, start, 0)
    let full = 0
    let radius = distance * firstRing(origin, room)
    for (let ring = 1; ; ring += 1) {
      const slots = Math.min(Math.round(radius / distance), MAX_RING) * 12
      for (let slot = 0; slot < slots; slot += 1) {
        const point = ringPoint(origin, start + slot * GOLDEN_ANGLE, radius)
        if (occupied.blocker(point, room)) continue
        if (full > 0) remember({ center: origin, radius: full, room })
        return point
      }
      full = radius
      radius += ring < MAX_RING ? distance : radius
    }
  }
}

/** Whether every free spot for `large` is also free for `small`. */
function fitsIn(small: NodeRoom, large: NodeRoom): boolean {
  return (
    !small.size === !large.size &&
    isWithin(small.size, large.size) &&
    isWithin(small.label, large.label)
  )
}

function isWithin(small: NodeSize | undefined, large: NodeSize | undefined) {
  return (
    !small ||
    (large !== undefined &&
      small.width <= large.width &&
      small.height <= large.height)
  )
}

/** Room for a label in the default style below its node. */
function labelRoom(text: string): NodeSize {
  const style = DEFAULT_RENDER_THEME.label
  const lines = text.split('\n')
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a))
  const { width, height } = estimateNodeLabelBlock({ text: longest, style }, 0)
  return {
    width: Math.min(
      MAX_LABEL_WIDTH,
      Math.ceil(width / LABEL_WIDTH_STEP) * LABEL_WIDTH_STEP
    ),
    height: height + (lines.length - 1) * style.fontSize * 1.25
  }
}

function averageSize(sizes: readonly NodeSize[]): NodeSize {
  const average = (side: 'width' | 'height') =>
    sizes.reduce((total, size) => total + size[side], 0) / sizes.length
  return { width: average('width'), height: average('height') }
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
