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
  type Extent,
  type NodeRoom,
  type NodeSize,
  type OccupiedPlaces
} from './occupied-places.js'
import { createGroupMembership, type GroupMembership } from './group-members.js'
import { groupViewNodeId, type GraphViewGrouping } from './grouped-view.js'
import type { GraphViewSnapshot } from './view.js'
import { createDirectedGrowth } from './reading-direction.js'

export interface GraphPositionMemoryOptions {
  /**
   * How far a new node lands from its neighbors, unless the edges of the picture
   * share a direction. Then the usual length of these edges counts. Defaults to
   * 72.
   */
  readonly newNodeDistance?: number
}

export interface GraphPositionGroups {
  /**
   * The groups of the new graph. New nodes stay out of the boxes of open groups
   * that they do not belong to, and new members land next to their group.
   */
  readonly groups?: GraphViewGrouping | undefined
  /**
   * What `engine.viewSnapshot()` shows before the update. It tells which members
   * are hidden and where the closed groups are.
   */
  readonly view?: GraphViewSnapshot | undefined
}

export interface GraphPositionMemory {
  /** Pass `engine.getNodeMeasurements()` too when nodes are measured in the page. */
  capture(
    snapshot: GraphSnapshot,
    measurements?: readonly GraphNodeMeasurement[]
  ): void
  prepare<NodeData, EdgeData>(
    graph: RawGraphInput<NodeData, EdgeData>,
    options?: GraphPositionGroups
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
// Free places outside a box that a new member compares when each of them makes
// the box reach over other nodes.
const MAX_STRETCHED = 24
// Points inside a box where a new member looks for a gap.
const MAX_GAP_POINTS = 400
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
  /** The nodes of the graph that was captured last. */
  let captured: ReadonlySet<string> = new Set()

  return {
    capture(snapshot, measurements = []) {
      for (const { id, width, height } of measurements)
        measured.set(normalizedKey(id), { width, height })
      captured = new Set(snapshot.nodes.map(({ id }) => normalizedKey(id)))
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
    prepare(graph, { groups, view } = {}) {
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
      const hidden = hiddenNodeKeys(captured, view)
      const membershipOf =
        groups && pendingKeys.size > 0
          ? createGroupMembership(groups, (key) => !hidden.has(key))
          : undefined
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
          const membership = membershipOf?.(key)
          rooms.set(key, {
            size,
            label: label ? labelRoom(label) : undefined,
            groups: membership?.groups,
            unseen: hidden.has(key) || membership?.closedGroupId !== undefined
          })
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
      if (groups && membershipOf)
        for (const { point, room } of closedGroupPlaces(
          groups,
          membershipOf,
          resolved,
          view
        ))
          occupied.add(point, room)
      const freePoint = createPlaceFinder(occupied, distance)
      const place = (key: string, point: Point) => {
        resolved.set(key, point)
        occupied.add(point, roomOf(key))
        pendingKeys.delete(key)
      }
      const placeBesideNeighbors = (key: string) => {
        const room = roomOf(key)
        const placed = [...(neighbors.get(key) ?? [])].filter((neighborKey) =>
          resolved.has(neighborKey)
        )
        // A member stays with its group, even when it only has outside contacts.
        const middle = occupied.middleOf(room.groups)
        const fellows = middle
          ? placed.filter((neighborKey) =>
              roomOf(neighborKey).groups?.includes(middle.group)
            )
          : placed
        const origin =
          middle && fellows.length === 0
            ? middle.point
            : centroid(fellows.map((neighborKey) => resolved.get(neighborKey)!))
        place(key, freePoint(origin, key, room))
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
                point && occupied.countSwallowed(point, roomOf(key)) === 0
                  ? place(key, point)
                  : placeBesideNeighbors(key)
            })
      const spreadFromPlaced = (isWanted: (key: string) => boolean) => {
        const queue = [...resolved.keys()]
        for (let index = 0; index < queue.length; index += 1)
          for (const key of neighbors.get(queue[index]!) ?? []) {
            if (!pendingKeys.has(key) || !isWanted(key)) continue
            placeBesideNeighbors(key)
            queue.push(key)
          }
      }
      // New members come first, so that the other new nodes see the whole box.
      if (membershipOf) {
        const members = new Set(
          [...pendingKeys].filter(
            (key) => !anchored.has(key) && occupied.middleOf(roomOf(key).groups)
          )
        )
        if (!growAlong) spreadFromPlaced((key) => members.has(key))
        for (const key of members)
          if (pendingKeys.has(key) && !(growAlong && neighbors.has(key)))
            placeBesideNeighbors(key)
      }
      growAlong?.()
      spreadFromPlaced(() => true)

      const fallbackCenter = centroid([
        ...resolved.values(),
        ...positions.values()
      ])
      let fallbackIndex = 0
      for (const node of graph.nodes) {
        const key = normalizedKey(node.id)
        if (!pendingKeys.has(key)) continue
        const groupAnchor =
          anchorOf(node) ?? occupied.middleOf(roomOf(key).groups)?.point ?? null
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
      captured = new Set()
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

/** Known nodes that a filter or a closed branch keeps from the screen. */
function hiddenNodeKeys(
  known: ReadonlySet<string>,
  view: GraphViewSnapshot | undefined
): ReadonlySet<string> {
  if (!view) return new Set()
  const hidden = new Set(known)
  for (const { visibleKey, sourceNodeKeys } of view.provenance.nodes)
    for (const key of [visibleKey, ...sourceNodeKeys]) hidden.delete(key)
  return hidden
}

/** The nodes that stand for closed groups. */
function closedGroupPlaces(
  { groups, collapsedGroupIds = [] }: GraphViewGrouping,
  membershipOf: (nodeKey: string) => GroupMembership | undefined,
  resolved: ReadonlyMap<string, Point>,
  view: GraphViewSnapshot | undefined
): readonly { readonly point: Point; readonly room: NodeRoom }[] {
  if (collapsedGroupIds.length === 0) return []
  const members = new Map<string, { points: Point[]; of: GroupMembership }>()
  for (const [key, point] of resolved) {
    const of = membershipOf(key)
    if (of?.closedGroupId === undefined) continue
    const found = members.get(of.closedGroupId)
    if (found) found.points.push(point)
    else members.set(of.closedGroupId, { points: [point], of })
  }
  const shown = new Map(view?.nodes.map((node) => [node.key, node.position]))
  return groups.flatMap(({ id, label, attributes }) => {
    const closed = members.get(id)
    if (!closed) return []
    return {
      point: shown.get(groupViewNodeId(id)) ?? centroid(closed.points),
      room: {
        size: attributes && getSourceNodeSize(attributes),
        label: labelRoom(label ?? id),
        groups: closed.of.groups
      }
    }
  })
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
  const withoutGaps = new WeakMap<Extent, NodeRoom[]>()

  /** The free point inside the box of the group that is nearest to the origin. */
  const findGap = (origin: Point, room: NodeRoom): Point | undefined => {
    const extent = occupied.middleOf(room.groups)?.extent
    if (!extent) return undefined
    const full = withoutGaps.get(extent) ?? []
    if (full.some((other) => fitsIn(other, room))) return undefined
    const { width, height } = room.size ?? { width: 32, height: 32 }
    const left = extent.left + width / 2
    const top = extent.top + height / 2
    const across = extent.right - width / 2 - left
    const down = extent.bottom - height / 2 - top
    if (across < 0 || down < 0) return undefined
    const step = Math.max(
      distance / 4,
      Math.sqrt((across * down) / MAX_GAP_POINTS),
      (across + down) / MAX_GAP_POINTS
    )
    let best: Point | undefined
    let nearest = Infinity
    for (let x = 0; x <= across; x += step)
      for (let y = 0; y <= down; y += step) {
        const point = { x: left + x, y: top + y }
        const away = Math.hypot(point.x - origin.x, point.y - origin.y)
        if (away >= nearest || occupied.blocker(point, room)) continue
        nearest = away
        best = point
      }
    if (!best) withoutGaps.set(extent, [...full, room])
    return best
  }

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
    let fallback: Point | undefined
    let fewest = Infinity
    let stretched = 0
    for (let ring = 1; ; ring += 1) {
      const slots = Math.min(Math.round(radius / distance), MAX_RING) * 12
      for (let slot = 0; slot < slots; slot += 1) {
        const point = ringPoint(origin, start + slot * GOLDEN_ANGLE, radius)
        if (occupied.blocker(point, room)) continue
        const swallowed = occupied.countSwallowed(point, room)
        if (swallowed > 0) {
          const gap = stretched === 0 && findGap(origin, room)
          if (gap) return gap
          if (swallowed < fewest) {
            fewest = swallowed
            fallback = point
          }
          if (++stretched < MAX_STRETCHED) continue
          return fallback!
        }
        if (full > 0) remember({ center: origin, radius: full, room })
        return point
      }
      if (!fallback) full = radius
      radius += ring < MAX_RING ? distance : radius
    }
  }
}

/** Whether every free spot for `large` is also free for `small`. */
function fitsIn(small: NodeRoom, large: NodeRoom): boolean {
  return (
    small.groups === large.groups &&
    small.unseen === large.unseen &&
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
