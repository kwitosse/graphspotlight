import {
  getSourceNodeSize,
  validateRawGraph,
  type GraphAttributeValue,
  type GraphId,
  type GraphLabel,
  type GraphNode,
  type GraphSnapshot,
  type Point,
  type RawGraph,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import {
  DEFAULT_RENDER_THEME,
  isCheckedGraph,
  LARGE_GRAPH_ITEMS
} from '@graphspotlight/renderer/internal'

import { GRAPHORA_COLLAPSE_ATTRIBUTE } from './collapse.js'
import { estimateNodeLabelBlock } from './node-label-block.js'
import type { KnownPlaces } from './known-places.js'
import type { GraphNodeMeasurement } from './node-measurements.js'
import {
  createOccupiedPlaces,
  roundSide,
  type Extent,
  type NodeRoom,
  type NodeSize,
  type OccupiedPlaces
} from './occupied-places.js'
import { createGroupMembership, type GroupMembership } from './group-members.js'
import { groupViewNodeId, type GraphViewGrouping } from './grouped-view.js'
import {
  boundsNear,
  pushAside,
  type AsideLine,
  type AsideNode
} from './push-aside.js'
import type { GraphViewSnapshot } from './view.js'
import {
  createDirectedGrowth,
  type DirectedGrowthInput
} from './reading-direction.js'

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
  /**
   * Moves nearby nodes aside when a new node finds no free place near its
   * neighbors, or only places where its edges run through other nodes. `engine.loadGraph` animates the move.
   * Defaults to false.
   */
  readonly makeRoom?: boolean | undefined
  /**
   * Nodes that never make room, such as pinned ones. Defaults to those that have
   * a position in the graph.
   */
  readonly fixedNodeIds?: readonly GraphId[] | undefined
  /**
   * Nodes with a position that are in the picture, but not in this graph. New
   * nodes keep clear of them.
   */
  readonly otherNodes?: readonly GraphNode[] | undefined
}

export interface GraphPositionMemory {
  /** Pass `engine.getNodeSizes()` too, so that new nodes keep clear of large ones. */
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
// A free place counts as next to a neighbor up to this many new-node distances
// from the best one. Beyond that, `makeRoom` moves others aside.
const FAR_AWAY = 2
// Label widths are rounded up to this, so that similar nodes share a search.
const LABEL_WIDTH_STEP = 20
// Free places outside a box that a new member compares when each of them makes
// the box reach over other nodes.
const MAX_STRETCHED = 24
// Points inside a box where a new member looks for a gap.
const MAX_GAP_POINTS = 400
/** Free places to compare when the edges of the nearest one cross a node. */
const MAX_CLEAR_PLACES = 36
/** Rings to look at beyond the first one with a free place. */
const MAX_CLEAR_RINGS = 3
/** Of a node with many neighbors, only this many edges count. */
const MAX_COUNTED_EDGES = 8
/** One update pushes nodes aside at most this often. */
const MAX_ROOMS = 32
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** What the search for free places starts with. */
export interface PlacingState extends Pick<
  DirectedGrowthInput,
  'edges' | 'direction' | 'arrows'
> {
  /** Known places. The search adds to them. */
  readonly resolved: Map<string, Point>
  readonly rooms: Map<string, NodeRoom>
  readonly occupied: OccupiedPlaces
  readonly pendingKeys: Set<string>
  /** The nodes without a place, in the order of the graph. */
  readonly pendingNodes: readonly RawNode[]
  /** Placed neighbors of these nodes, in the order of the graph. */
  starts(): readonly string[]
}

let createKnownPlaces:
  typeof import('./known-places.js').createKnownPlaces | undefined

const graphsWithRoom = new WeakSet<object>()

/** Whether known nodes moved in this prepared graph to make room. */
export function hasMadeRoom(graph: object): boolean {
  return graphsWithRoom.has(graph)
}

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
  let captured: GraphSnapshot['nodes'] = []
  /** The same while nothing else has written their positions. */
  let known: GraphSnapshot['nodes'] = []
  /** Nodes that got another position since then. */
  const rewritten = new Set<string>()
  const createOccupied = (side: number) =>
    createOccupiedPlaces(distance * NEW_NODE_CLEARANCE, side)
  let knownPlaces: KnownPlaces | undefined

  return {
    capture(snapshot, measurements = []) {
      for (const size of measurements)
        measured.set(normalizedKey(size.id), size)
      const before = known
      captured = known = snapshot.nodes
      for (const [place, node] of known.entries()) {
        if (node === before[place] && !rewritten.has(node.key)) continue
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
      rewritten.clear()
    },
    prepare(graph, options = {}) {
      const {
        groups,
        view,
        makeRoom = false,
        fixedNodeIds,
        otherNodes = []
      } = options
      // Validate all nodes and edges before publishing anything to memory.
      if (!isCheckedGraph(graph)) validateRawGraph(graph)
      const hidden = hiddenNodeKeys(captured, view)
      let membershipOf:
        ((key: string) => GroupMembership | undefined) | undefined

      const readAll = (): PlacingState => {
        known = []
        const resolved = new Map<string, Point>()
        const pendingNodes: RawNode[] = []
        for (const node of graph.nodes) {
          const key = normalizedKey(node.id)
          // Incoming finite coordinates are controlled values and always win.
          const point = node.position ?? positions.get(key)
          if (point) resolved.set(key, copyPoint(point))
          else pendingNodes.push(node)
          if (node.position) positions.set(key, copyPoint(node.position))
        }
        const pendingKeys = new Set(
          pendingNodes.map(({ id }) => normalizedKey(id))
        )
        const rooms = new Map<string, NodeRoom>()
        let sides = 0
        let sized = 0
        if (pendingKeys.size > 0) {
          membershipOf =
            groups && createGroupMembership(groups, (key) => !hidden.has(key))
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
              label: labelRoom(label),
              groups: membership?.groups,
              unseen: hidden.has(key) || membership?.closedGroupId !== undefined
            })
            if (!size) continue
            sized += 1
            sides += (size.width + size.height) / 2
          }
        }
        return {
          resolved,
          pendingKeys,
          pendingNodes,
          rooms,
          occupied: createOccupied(roundSide(sides / Math.max(1, sized))),
          edges: graph.edges ?? [],
          starts: () => [...resolved.keys()]
        }
      }
      if (
        graph.nodes.length < LARGE_GRAPH_ITEMS ||
        groups ||
        makeRoom ||
        otherNodes.length > 0 ||
        hidden.size > 0
      )
        knownPlaces = undefined
      else if (createKnownPlaces)
        knownPlaces ??= createKnownPlaces({
          positions,
          rewritten,
          measured,
          labelRoom,
          roundSide,
          createOccupied
        })
      // Only large graphs need it, and they do well without until it is there.
      else
        import('./known-places.js').then(
          (loaded) => (createKnownPlaces = loaded.createKnownPlaces),
          () => {}
        )
      const state = knownPlaces?.read(graph) ?? readAll()
      const { resolved, pendingKeys, pendingNodes, rooms, occupied } = state
      const neighbors = neighborKeys(state.edges, pendingKeys)
      const roomOf = (key: string) => rooms.get(key) ?? {}
      /** What the graph does not contain itself. */
      const extra = [
        ...(groups && membershipOf
          ? closedGroupPlaces(groups, membershipOf, resolved, view)
          : []),
        ...otherNodes.flatMap(({ id, key, label, attributes, position }) =>
          position && !resolved.has(key)
            ? {
                point: position,
                room: {
                  size:
                    getSourceNodeSize(attributes) ??
                    measured.get(normalizedKey(id)),
                  label: labelRoom(label)
                }
              }
            : []
        )
      ]
      const occupy = () => {
        // In a fixed order, so that a search does not depend on the data's order.
        for (const key of [...resolved.keys()].sort())
          occupied.add(resolved.get(key)!, roomOf(key), key)
        for (const { point, room } of extra) occupied.add(point, room)
      }
      if (pendingKeys.size > 0 && !knownPlaces) occupy()
      const edgesAt = (key: string, point: Point): readonly AsideLine[] =>
        [...(neighbors.get(key) ?? [])]
          .filter((other) => resolved.has(other) && !roomOf(other).unseen)
          .slice(0, MAX_COUNTED_EDGES)
          .map((other) => ({
            from: resolved.get(other)!,
            to: point,
            ends: [other, key]
          }))
      const countCrossed = (key: string, point: Point) =>
        roomOf(key).unseen
          ? 0
          : edgesAt(key, point).reduce(
              (sum, { from, to, ends }) =>
                sum + occupied.countCrossed(from, to, ends),
              0
            )
      const freePoint = createPlaceFinder(occupied, distance, countCrossed)
      const added: string[] = []
      const put = (key: string, point: Point) => {
        added.push(key)
        resolved.set(key, point)
        occupied.add(point, roomOf(key), key)
        pendingKeys.delete(key)
      }
      const fixed = new Set(
        makeRoom
          ? (fixedNodeIds?.map(normalizedKey) ??
              graph.nodes.flatMap(({ id, position }) =>
                position ? normalizedKey(id) : []
              ))
          : []
      )
      let roomsLeft = makeRoom && distance > 0 ? MAX_ROOMS : 0
      let hasMoved = false
      /** Places a node, and pushes others aside if that keeps edges clear. */
      const place = (key: string, point: Point, ideal?: Point) => {
        if (roomsLeft === 0) return put(key, point)
        const lines = edgesAt(key, point)
        const candidates = ideal
          ? [ideal]
          : placesBeside(
              lines.map(({ from, ends }) => ({
                point: from,
                room: roomOf(ends[0])
              })),
              roomOf(key),
              occupied
            )
        const crossed = countCrossed(key, point)
        const isFar =
          !ideal &&
          candidates.length > 0 &&
          candidates.every(
            ({ x, y }) =>
              Math.hypot(x - point.x, y - point.y) > FAR_AWAY * distance
          )
        if (crossed === 0 && !isFar) return put(key, point)
        roomsLeft -= 1
        const nodes = [
          ...[...resolved].flatMap(([other, { x, y }]) =>
            roomOf(other).unseen
              ? []
              : asideNode(other, { x, y }, roomOf(other), fixed.has(other))
          ),
          ...extra.map(({ point, room }, index) =>
            asideNode(`\0extra:${index}`, point, room, true)
          )
        ]
        const made = findRoom({
          key,
          room: roomOf(key),
          nodes,
          lines,
          candidates,
          // To bring a node closer, its edges have to stay clear.
          crossed: Math.max(1, crossed)
        })
        if (!made) return put(key, point)
        for (const { key: other, x, y } of made.moved)
          resolved.set(other, { x, y })
        occupied.reset()
        occupy()
        hasMoved ||= made.moved.length > 0
        put(key, made.point)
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
      for (const node of pendingNodes)
        if (anchorOf(node)) anchored.add(normalizedKey(node.id))
      const growAlong =
        distance === 0 || pendingKeys.size === 0
          ? null
          : createDirectedGrowth({
              ...state,
              neighbors,
              placed: resolved,
              pending: pendingKeys,
              roomOf,
              isAnchored: (key) => anchored.has(key),
              countCrossed,
              place: (key, point, ideal) =>
                point && occupied.countSwallowed(point, roomOf(key)) === 0
                  ? place(key, point, ideal)
                  : placeBesideNeighbors(key)
            })
      const spreadFromPlaced = (isWanted: (key: string) => boolean) => {
        const queue = [...state.starts(), ...added]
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

      let fallbackCenter: Point | undefined
      let fallbackIndex = 0
      for (const node of pendingNodes) {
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
        fallbackCenter ??= centroid([
          ...resolved.values(),
          ...positions.values()
        ])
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
        // Only a node that made room is not where the graph says.
        if (node.position && !hasMoved) return node
        const key = normalizedKey(node.id)
        const position = resolved.get(key)!
        if (positions.get(key) !== position) {
          positions.set(key, copyPoint(position))
          rewritten.add(key)
        }
        return { ...node, position: copyPoint(position) }
      })

      // Preserve array/item identity where possible while returning fresh input.
      const prepared = {
        nodes: preparedNodes,
        ...(graph.edges === undefined ? {} : { edges: [...graph.edges] })
      }
      if (hasMoved) graphsWithRoom.add(prepared)
      return prepared
    },
    clear() {
      positions.clear()
      collapsedPositionByMember.clear()
      measured.clear()
      captured = known = []
      knownPlaces = undefined
    },
    get size() {
      return positions.size
    }
  }
}

/** Neighbors along the edges that have at least one end among these nodes. */
function neighborKeys(
  edges: PlacingState['edges'],
  nodes: ReadonlySet<string>
): ReadonlyMap<string, ReadonlySet<string>> {
  const result = new Map<string, Set<string>>()
  for (const edge of edges) {
    const source = normalizedKey(edge.source)
    const target = normalizedKey(edge.target)
    if (source === target || !(nodes.has(source) || nodes.has(target))) continue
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
  known: GraphSnapshot['nodes'],
  view: GraphViewSnapshot | undefined
): ReadonlySet<string> {
  if (
    !view ||
    // Usually nothing is hidden, and then the records are the same.
    (view.nodes.length === known.length &&
      known.every((node, place) => node === view.nodes[place]))
  )
    return new Set()
  const hidden = new Set(known.map(({ key }) => key))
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

/** A node that can make room, with its label as a part of it. */
function asideNode(
  key: string,
  { x, y }: Point,
  { size = { width: 32, height: 32 }, label, groups }: NodeRoom,
  fixed: boolean
): AsideNode {
  return {
    key,
    x,
    y,
    width: Math.max(size.width, label?.width ?? 0),
    height: size.height,
    below: label?.height ?? 0,
    ...(groups && { groups }),
    fixed
  }
}

/** The best places for a node if nothing else were there. */
function placesBeside(
  neighbors: readonly { readonly point: Point; readonly room: NodeRoom }[],
  room: NodeRoom,
  occupied: OccupiedPlaces
): readonly Point[] {
  const sides = neighbors.slice(0, 3).flatMap(({ point, room: other }) => {
    const { x, y } = point
    const across = occupied.apart(other, room, 'x')
    return [
      { x: x + across, y },
      { x: x - across, y },
      { x, y: y + occupied.apart(other, room, 'y') },
      { x, y: y - occupied.apart(room, other, 'y') }
    ]
  })
  return neighbors.length > 1
    ? [centroid(neighbors.map(({ point }) => point)), ...sides]
    : sides
}

/**
 * Tries each place and pushes the others aside there. The one with the fewest
 * crossed nodes wins, and then the one where others move the least. Returns
 * nothing when no place is better than `crossed`.
 */
function findRoom({
  key,
  room,
  nodes,
  lines,
  candidates,
  crossed
}: {
  readonly key: string
  readonly room: NodeRoom
  readonly nodes: readonly AsideNode[]
  readonly lines: readonly AsideLine[]
  readonly candidates: readonly Point[]
  readonly crossed: number
}): { point: Point; moved: readonly AsideNode[] } | undefined {
  // The edges of the new node need their other ends in place.
  const ends = new Set(lines.map((line) => line.ends[0]))
  let best: { point: Point; moved: readonly AsideNode[] } | undefined
  let fewest = crossed
  let least = 0
  for (const point of candidates) {
    const trial = nodes.map((node) => ({
      ...node,
      fixed: node.fixed || ends.has(node.key)
    }))
    const edges = lines.map((line) => ({ ...line, to: point }))
    const all = [...trial, asideNode(key, point, room, true)]
    if (!pushAside(all, new Set([key]), edges)) continue
    const moved = trial.filter(
      ({ x, y }, index) => x !== nodes[index]!.x || y !== nodes[index]!.y
    )
    const left = edges.reduce(
      (sum, line) => sum + trial.filter((node) => isCrossed(node, line)).length,
      0
    )
    const way = trial.reduce(
      (sum, { x, y }, index) =>
        sum + Math.hypot(x - nodes[index]!.x, y - nodes[index]!.y),
      0
    )
    if (left > fewest || left >= crossed || (left === fewest && way >= least))
      continue
    fewest = left
    least = way
    best = { point, moved }
  }
  return best
}

function isCrossed(
  { key, x, y, width, height }: AsideNode,
  line: AsideLine
): boolean {
  if (line.ends.includes(key)) return false
  return (
    boundsNear(
      line,
      {
        left: x - width / 2,
        right: x + width / 2,
        top: y - height / 2,
        bottom: y + height / 2
      },
      0
    ) !== null
  )
}

/** A circle without room for a node of this size. */
interface FullCircle {
  readonly center: Point
  readonly radius: number
  readonly room: NodeRoom
}

/**
 * Finds a place beside an anchor, on the nearest ring that has room. If the
 * edges there run through another node, a place a little further out can win.
 * Rings that
 * an earlier search found full are skipped. Otherwise thousands of new nodes in
 * a crowded area would each search all of it.
 */
function createPlaceFinder(
  occupied: OccupiedPlaces,
  distance: number,
  countCrossed: (key: string, point: Point) => number
) {
  const fullCircles: FullCircle[] = []
  let { revision } = occupied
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
    if (revision !== occupied.revision) {
      revision = occupied.revision
      fullCircles.length = 0
    }
    let full = 0
    let radius = distance * firstRing(origin, room)
    let fallback: Point | undefined
    let fewest = Infinity
    let stretched = 0
    let clearest: Point | undefined
    let leastCrossed = Infinity
    let compared = 0
    let lastRing = Infinity
    for (let ring = 1; ; ring += 1) {
      if (ring > lastRing) return clearest!
      const slots = Math.min(Math.round(radius / distance), MAX_RING) * 12
      for (let slot = 0; slot < slots; slot += 1) {
        const point = ringPoint(origin, start + slot * GOLDEN_ANGLE, radius)
        if (occupied.blocker(point, room)) continue
        const swallowed = occupied.countSwallowed(point, room)
        if (swallowed > 0) {
          if (clearest) continue
          const gap = stretched === 0 && findGap(origin, room)
          if (gap) return gap
          if (swallowed < fewest) {
            fewest = swallowed
            fallback = point
          }
          if (++stretched < MAX_STRETCHED) continue
          return fallback!
        }
        if (!clearest) {
          if (full > 0) remember({ center: origin, radius: full, room })
          lastRing = ring + MAX_CLEAR_RINGS
        }
        const crossed = countCrossed(key, point)
        if (crossed < leastCrossed) {
          leastCrossed = crossed
          clearest = point
        }
        compared += 1
        if (crossed === 0 || compared >= MAX_CLEAR_PLACES) return clearest!
      }
      if (!fallback && !clearest) full = radius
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
function labelRoom(label: GraphLabel | undefined): NodeSize | undefined {
  const text = String(label ?? '')
  if (!text) return undefined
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
