import {
  resolveEdgeGroups,
  type EdgeGroups,
  type Point
} from '@graphspotlight/core'

import { createGroupTree, type GroupBranch } from './hierarchical-groups.js'
import { isDue, type Work } from './slices.js'
import type { HierarchicalLayoutDirection } from './hierarchical.js'
import type {
  LayoutEdgeRoute,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodePosition,
  LayoutPadding,
  LayoutResult,
  LayoutRunContext,
  LayoutSize
} from './types.js'
import {
  boundsFromGeometryBoxes,
  boundsFromPoints,
  freezeLayoutResult,
  freezePoint
} from './utils.js'

export type GroupDirections = Readonly<
  Record<string, HierarchicalLayoutDirection>
>

/** World units before a box where an edge turns toward its node. */
const ENTRY = 10
/** World units between an edge inside a box and the nodes that it passes. */
const CLEARANCE = 10
/** A route inside a box needs this much room up to the border. */
const ROUTE_ROOM = 10
/** Places next to a node that an edge tries on its way to the border. */
const MAX_CHANNELS = 8

const NO_PADDING: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

/** A group that is arranged on its own, as one large node for the others. */
export interface TurnedGroup {
  readonly id: string
  readonly direction: HierarchicalLayoutDirection
  readonly padding: LayoutPadding
  readonly nodeKeys: ReadonlySet<string>
}

/** Where an edge meets a box, from its middle across the layers. */
export interface EdgePorts {
  readonly source?: number
  readonly target?: number
}

/** What the graph around the boxes has to know about them. */
export interface BoxDetails {
  readonly ports: ReadonlyMap<string, EdgePorts>
  /** Room of the group border that is already part of the box. */
  readonly rooms: ReadonlyMap<string, LayoutPadding>
}

interface Rectangle {
  readonly key: string
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** An arranged group. All places are relative to the middle of its nodes. */
interface Box {
  readonly key: string
  readonly group: TurnedGroup
  readonly size: LayoutSize
  readonly padding: LayoutPadding
  readonly places: ReadonlyMap<string, Point>
  readonly nodes: readonly Rectangle[]
  readonly routes: ReadonlyMap<string, readonly Point[]>
}

/** The groups at whose boxes edges end, by the key of the edge. */
export function findEdgeGroups(
  groups: LayoutRunContext['groups'],
  edges: LayoutInput['edges']
): ReadonlyMap<string, EdgeGroups> {
  const ends = new Map<string, EdgeGroups>()
  if (!groups?.length) return ends
  const members = new Map(
    groups.map(({ id, nodeKeys }) => [id, new Set<string>(nodeKeys)])
  )
  for (const edge of edges) {
    const named = resolveEdgeGroups(edge, (id) => members.get(id))
    if (named) ends.set(edge.key, named)
  }
  return ends
}

/**
 * Finds the outermost groups whose direction differs from `direction`, or at
 * whose box an edge ends.
 */
export function findTurnedGroups(
  groups: LayoutRunContext['groups'],
  nodes: readonly { readonly key: string }[],
  direction: HierarchicalLayoutDirection,
  directions: GroupDirections = {},
  edgeGroups: ReadonlyMap<string, EdgeGroups> = new Map()
): TurnedGroup[] {
  const ended = new Set(
    [...edgeGroups.values()].flatMap(({ source, target }) => [source, target])
  )
  if (Object.keys(directions).length === 0 && ended.size === 0) return []
  const tree = createGroupTree(groups, nodes)
  if (tree === undefined) return []
  const turned: TurnedGroup[] = []
  const visit = (branch: GroupBranch): void => {
    for (const group of branch.groups) {
      const own = Object.hasOwn(directions, group.id)
        ? directions[group.id]
        : direction
      if (own === direction && !ended.has(group.id)) {
        visit(group)
        continue
      }
      const nodeKeys = new Set<string>()
      const collect = (inner: GroupBranch): void => {
        for (const key of inner.nodeKeys) nodeKeys.add(key)
        inner.groups.forEach(collect)
      }
      collect(group)
      turned.push({
        id: group.id,
        direction: own,
        padding: group.padding,
        nodeKeys
      })
    }
  }
  visit(tree)
  return turned
}

/**
 * Arranges every turned group on its own and then the rest of the graph with
 * one large node for each of them. Edges that lead into a group end at their
 * node.
 */
export function* arrangeTurnedGroups(
  input: LayoutInput,
  context: LayoutRunContext,
  turned: readonly TurnedGroup[],
  edgeGroups: ReadonlyMap<string, EdgeGroups>,
  options: {
    readonly direction: HierarchicalLayoutDirection
    readonly center: Point
    /** The picture follows another one and stays where that one was. */
    readonly follows: boolean
    /** Size of a node that nobody measured. */
    readonly defaultSize: number
    readonly inside: (
      input: LayoutInput,
      context: LayoutRunContext,
      direction: HierarchicalLayoutDirection
    ) => Work<LayoutResult>
    readonly around: (
      input: LayoutInput,
      context: LayoutRunContext,
      details: BoxDetails
    ) => Work<LayoutResult>
  }
): Work<LayoutResult> {
  const wantsRoutes = (context.output?.edgeRoutes ?? 'ignore') !== 'ignore'
  const geometry =
    context.geometry ?? defaultGeometry(input, options.defaultSize)
  const measured = new Map(geometry.nodes.map((node) => [node.key, node]))
  const sizeOf = (key: string): LayoutSize =>
    measured.get(key)?.size ?? { width: 0, height: 0 }

  const boxes: Box[] = []
  for (const [index, group] of turned.entries()) {
    if (isDue()) yield
    const key = `group ${index} ${group.id}\u0000`
    const result = yield* options.inside(
      part(input, group.nodeKeys),
      partContext(context, geometry, input, group),
      group.direction
    )
    boxes.push(createBox(key, group, result, sizeOf))
  }
  const boxOf = new Map(
    boxes.flatMap((box) => [...box.group.nodeKeys].map((key) => [key, box]))
  )

  const horizontal = options.direction === 'LR' || options.direction === 'RL'
  const forward =
    options.direction === 'LR' || options.direction === 'TB' ? 1 : -1
  const ports = new Map<string, EdgePorts>()
  /** Whether an edge ends at this box itself and not at a node inside. */
  const meets = (box: Box | undefined, key: string, end: keyof EdgeGroups) =>
    box !== undefined && edgeGroups.get(key)?.[end] === box.group.id
  for (const { key, sourceKey, targetKey } of input.edges) {
    const [source, target] = [boxOf.get(sourceKey), boxOf.get(targetKey)]
    if (source === target) continue
    const [starts, ends] = [
      meets(source, key, 'source'),
      meets(target, key, 'target')
    ]
    ports.set(key, {
      ...(source &&
        !starts && {
          source: portOf(source, sourceKey, forward, horizontal)
        }),
      ...(target &&
        !ends && {
          target: portOf(target, targetKey, forward === 1 ? -1 : 1, horizontal)
        })
    })
  }
  const folded = fold(input, context, geometry, boxes, boxOf)
  const around = yield* options.around(folded.input, folded.context, {
    ports,
    rooms: new Map(boxes.map((box) => [box.key, box.group.padding]))
  })

  const centers = new Map(
    around.positions.map(({ key, position }) => [key, position])
  )
  const places = new Map<string, Point>()
  for (const { key } of input.nodes) {
    const box = boxOf.get(key)
    if (box === undefined) places.set(key, centers.get(key)!)
    else {
      const { x, y } = centers.get(box.key)!
      const place = box.places.get(key)!
      places.set(key, { x: x + place.x, y: y + place.y })
    }
  }
  const boundsOf = (place: (key: string) => Point) =>
    context.geometry === undefined
      ? boundsFromPoints(input.nodes.map(({ key }) => place(key)))
      : boundsFromGeometryBoxes(
          input.nodes.map(({ key }) => ({
            position: place(key),
            size: sizeOf(key),
            padding: measured.get(key)?.padding ?? NO_PADDING
          }))
        )
  const bounds = boundsOf((key) => places.get(key)!)!
  const shift = options.follows
    ? { x: 0, y: 0 }
    : {
        x: options.center.x - (bounds.minX + bounds.maxX) / 2,
        y: options.center.y - (bounds.minY + bounds.maxY) / 2
      }
  const moved = ({ x, y }: Point): Point => ({
    x: x + shift.x,
    y: y + shift.y
  })
  const positions = input.nodes.map(({ id, key }): LayoutNodePosition => ({
    id,
    key,
    position: moved(places.get(key)!)
  }))
  const ends = new Map(positions.map(({ key, position }) => [key, position]))
  const result = freezeLayoutResult(
    positions,
    boundsOf((key) => ends.get(key)!),
    context.geometry?.provenance
  )
  if (!wantsRoutes) return result

  const frozen = new Map(result.positions.map((item) => [item.key, item]))
  const outside = routesOf(around)
  const items = input.edges.flatMap((edge): LayoutEdgeRoute[] => {
    const { id, key, sourceKey, targetKey } = edge
    const [source, target] = [boxOf.get(sourceKey), boxOf.get(targetKey)]
    let between: readonly Point[]
    if (source !== undefined && source === target) {
      const { x, y } = centers.get(source.key)!
      between = (source.routes.get(key) ?? [])
        .slice(1, -1)
        .map((point) => ({ x: point.x + x, y: point.y + y }))
    } else {
      const middle = (outside.get(key) ?? []).slice(1, -1)
      const [from, to] = [places.get(sourceKey)!, places.get(targetKey)!]
      const enter = (
        box: Box,
        nodeKey: string,
        expected: number,
        next: Point
      ) =>
        crossBorder(
          box,
          centers.get(box.key)!,
          nodeKey,
          expected,
          next,
          horizontal
        )
      const { source: leaves = 0, target: arrives = 0 } = ports.get(key) ?? {}
      const targetCenter = target ? centers.get(target.key)! : to
      const leaving = meets(source, key, 'source')
        ? [centers.get(source!.key)!]
        : source
          ? enter(source, sourceKey, leaves, middle[0] ?? targetCenter)
          : []
      const arriving = meets(target, key, 'target')
        ? [centers.get(target!.key)!]
        : target
          ? enter(
              target,
              targetKey,
              arrives,
              middle[middle.length - 1] ?? leaving[leaving.length - 1] ?? from
            )
          : []
      between = withoutStraightPoints([
        from,
        ...leaving,
        ...middle,
        ...arriving.reverse(),
        to
      ]).slice(1, -1)
    }
    if (between.length === 0) return []
    return [
      Object.freeze({
        id,
        key,
        kind: 'polyline' as const,
        points: Object.freeze([
          frozen.get(sourceKey)!.position,
          ...between.map((point) => freezePoint(moved(point))),
          frozen.get(targetKey)!.position
        ])
      })
    ]
  })
  return Object.freeze({
    ...result,
    edgeRoutes: Object.freeze({
      mode: 'replace' as const,
      items: Object.freeze(items)
    })
  })
}

function createBox(
  key: string,
  group: TurnedGroup,
  result: LayoutResult,
  sizeOf: (key: string) => LayoutSize
): Box {
  // The border goes around the nodes themselves.
  const { minX, maxX, minY, maxY } = boundsFromGeometryBoxes(
    result.positions.map(({ key, position }) => ({
      position,
      size: sizeOf(key),
      padding: NO_PADDING
    }))
  )!
  const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
  const relative = ({ x, y }: Point): Point => ({
    x: x - middle.x,
    y: y - middle.y
  })
  const size = { width: maxX - minX, height: maxY - minY }
  const places = new Map(
    result.positions.map(({ key, position }) => [key, relative(position)])
  )
  const routes = new Map(
    [...routesOf(result)].map(([edge, points]) => [edge, points.map(relative)])
  )
  const padding = { ...group.padding }
  for (const points of routes.values())
    for (const { x, y } of points) {
      padding.left = Math.max(
        padding.left,
        ROUTE_ROOM * Number(-x > size.width / 2) - x - size.width / 2
      )
      padding.right = Math.max(
        padding.right,
        ROUTE_ROOM * Number(x > size.width / 2) + x - size.width / 2
      )
      padding.top = Math.max(
        padding.top,
        ROUTE_ROOM * Number(-y > size.height / 2) - y - size.height / 2
      )
      padding.bottom = Math.max(
        padding.bottom,
        ROUTE_ROOM * Number(y > size.height / 2) + y - size.height / 2
      )
    }
  return {
    key,
    group,
    size,
    padding,
    places,
    routes,
    nodes: [...places].map(([key, { x, y }]): Rectangle => {
      const { width, height } = sizeOf(key)
      return {
        key,
        left: x - width / 2,
        right: x + width / 2,
        top: y - height / 2,
        bottom: y + height / 2
      }
    })
  }
}

/**
 * Where an edge crosses the border on its way to a node: in front of the node,
 * or in the nearest gap beside it when other nodes are in the way.
 */
function portOf(
  box: Box,
  nodeKey: string,
  /** The end of the box at which the edge crosses, along the layers. */
  side: 1 | -1,
  horizontal: boolean
): number {
  const { x, y } = box.places.get(nodeKey)!
  const [along, across] = horizontal ? [x, y] : [y, x]
  const others = box.nodes.flatMap((node) => {
    if (node.key === nodeKey) return []
    const [start, end, low, high] = horizontal
      ? [node.left, node.right, node.top, node.bottom]
      : [node.top, node.bottom, node.left, node.right]
    return [{ start, end, low: low - CLEARANCE, high: high + CLEARANCE }]
  })
  const isFree = (port: number) =>
    others.every(({ start, end, low, high }) => {
      const isBeside = port > low && port < high
      const isAhead = side === 1 ? end > along : start < along
      if (isBeside && isAhead) return false
      // The way from the node to the gap beside it.
      return !(
        port !== across &&
        start < along &&
        end > along &&
        low + CLEARANCE < Math.max(port, across) &&
        high - CLEARANCE > Math.min(port, across)
      )
    })
  if (isFree(across)) return across
  const gaps = others
    .flatMap(({ low, high }) => [low, high])
    .sort((a, b) => Math.abs(a - across) - Math.abs(b - across))
  return gaps.slice(0, MAX_CHANNELS * 2).find(isFree) ?? across
}

/** Bend points from a node to the outside of its box, toward `next`. */
function crossBorder(
  box: Box,
  center: Point,
  nodeKey: string,
  /** Where the route outside meets the box. */
  expected: number,
  next: Point,
  horizontal: boolean
): Point[] {
  const { size, padding } = box
  const [middle, target, start, end] = horizontal
    ? [
        center.x,
        next.x,
        center.x - size.width / 2 - padding.left,
        center.x + size.width / 2 + padding.right
      ]
    : [
        center.y,
        next.y,
        center.y - size.height / 2 - padding.top,
        center.y + size.height / 2 + padding.bottom
      ]
  // The other end is beside the box.
  if (target >= start && target <= end) return []
  const side = target > middle ? 1 : -1
  const place = box.places.get(nodeKey)!
  const port = portOf(box, nodeKey, side, horizontal)
  const room = Math.abs(target - (side === 1 ? end : start))
  const border = (side === 1 ? end : start) + side * Math.min(ENTRY, room / 2)
  const point = (along: number, across: number): Point =>
    horizontal
      ? { x: along, y: center.y + across }
      : { x: center.x + across, y: along }
  return [
    point(horizontal ? center.x + place.x : center.y + place.y, port),
    point(border, port),
    // An edge against the reading direction crosses at the other end, where
    // other nodes can be in the way. It then runs along the border.
    ...(port === expected ? [] : [point(border, expected)])
  ]
}

/** Leaves out points in the middle of a straight line, and repeated ones. */
function withoutStraightPoints(points: readonly Point[]): Point[] {
  const kept: Point[] = []
  for (const point of points) {
    while (kept.length > 0) {
      const last = kept[kept.length - 1]
      const before = kept[kept.length - 2]
      const isSame =
        Math.abs(last.x - point.x) < 1e-6 && Math.abs(last.y - point.y) < 1e-6
      if (isSame) {
        if (kept.length === 1) break
        kept.pop()
        continue
      }
      if (before === undefined) break
      const turn =
        (last.x - before.x) * (point.y - last.y) -
        (last.y - before.y) * (point.x - last.x)
      const onward =
        (last.x - before.x) * (point.x - last.x) +
        (last.y - before.y) * (point.y - last.y)
      if (Math.abs(turn) > 1e-6 || onward < 0) break
      kept.pop()
    }
    kept.push(point)
  }
  return kept
}

/** The nodes in a group and the edges between them. */
function part(input: LayoutInput, keys: ReadonlySet<string>): LayoutInput {
  return {
    ...input,
    nodes: input.nodes.filter(({ key }) => keys.has(key)),
    edges: input.edges.filter(
      ({ sourceKey, targetKey }) => keys.has(sourceKey) && keys.has(targetKey)
    ),
    bounds: null
  } as LayoutInput
}

function partContext(
  context: LayoutRunContext,
  geometry: LayoutGeometrySnapshot,
  input: LayoutInput,
  { id, nodeKeys }: TurnedGroup
): LayoutRunContext {
  const inside = new Set<string>()
  const groups = context.groups!
  // Parents can come after their children in the list.
  for (let before = -1; before < inside.size;) {
    before = inside.size
    for (const group of groups)
      if (
        group.parentId === id ||
        (group.parentId !== undefined && inside.has(group.parentId))
      )
        inside.add(group.id)
  }
  const edgeKeys = new Set(
    input.edges.flatMap(({ key, sourceKey, targetKey }) =>
      nodeKeys.has(sourceKey) && nodeKeys.has(targetKey) ? [key] : []
    )
  )
  return {
    ...context,
    geometry: {
      ...geometry,
      nodes: geometry.nodes.filter(({ key }) => nodeKeys.has(key)),
      labels: []
    },
    groups: groups
      .filter((group) => inside.has(group.id))
      .map(({ parentId, ...group }) =>
        parentId === id ? group : { ...group, parentId: parentId! }
      ),
    labelSizes: context.labelSizes?.filter(({ ownerType, ownerKey }) =>
      (ownerType === 'node' ? nodeKeys : edgeKeys).has(ownerKey)
    )
  } as LayoutRunContext
}

/** The graph with one node for each box, and the context for it. */
function fold(
  input: LayoutInput,
  context: LayoutRunContext,
  geometry: LayoutGeometrySnapshot,
  boxes: readonly Box[],
  boxOf: ReadonlyMap<string, Box>
): { readonly input: LayoutInput; readonly context: LayoutRunContext } {
  const parents = new Map(
    context.groups!.map(({ id, parentId }) => [id, parentId])
  )
  const boxIds = new Set(boxes.map(({ group }) => group.id))
  const isOutside = ({ key }: { readonly key: string }) => !boxOf.has(key)
  const seen = new Set<Box>()
  // A box takes the place of its first node, which decides the order.
  const nodes = input.nodes.flatMap((node): object[] => {
    const box = boxOf.get(node.key)
    if (box === undefined) return [node]
    if (seen.has(box)) return []
    seen.add(box)
    return [{ id: box.key, key: box.key, attributes: {}, position: null }]
  })
  const edges = input.edges.flatMap((edge): object[] => {
    const [source, target] = [
      boxOf.get(edge.sourceKey),
      boxOf.get(edge.targetKey)
    ]
    if (source === undefined && target === undefined) return [edge]
    if (source === target) return []
    return [
      {
        ...edge,
        source: source?.key ?? edge.source,
        target: target?.key ?? edge.target,
        sourceKey: source?.key ?? edge.sourceKey,
        targetKey: target?.key ?? edge.targetKey
      }
    ]
  })
  const edgeKeys = new Set(
    (edges as { readonly key: string }[]).map(({ key }) => key)
  )
  const known = new Map(
    context.previousPositions?.map((item) => [item.key, item.position])
  )
  return {
    input: { ...input, nodes, edges, bounds: null } as unknown as LayoutInput,
    context: {
      ...context,
      geometry: {
        ...geometry,
        nodes: [
          ...geometry.nodes.filter(isOutside),
          ...boxes.map(({ key, size, padding }) => ({
            id: key,
            key,
            size,
            padding
          }))
        ],
        labels: []
      },
      // Empty groups have no box, so those inside a box disappear.
      groups: context.groups!.map((group) => ({
        ...group,
        nodeKeys: isInBox(group.id)
          ? []
          : [
              ...new Set(
                group.nodeKeys.map((key) => boxOf.get(key)?.key ?? key)
              )
            ]
      })),
      labelSizes: context.labelSizes?.filter(({ ownerType, ownerKey }) =>
        ownerType === 'node' ? !boxOf.has(ownerKey) : edgeKeys.has(ownerKey)
      ),
      previousPositions: context.previousPositions && [
        ...context.previousPositions.filter(isOutside),
        ...boxes.flatMap(({ key, group }): LayoutNodePosition[] => {
          const bounds = boundsFromPoints(
            [...group.nodeKeys].flatMap((node) => known.get(node) ?? [])
          )
          if (bounds === null) return []
          const x = (bounds.minX + bounds.maxX) / 2
          const y = (bounds.minY + bounds.maxY) / 2
          return [{ id: key, key, position: { x, y } }]
        })
      ]
    } as LayoutRunContext
  }

  function isInBox(id: string | undefined): boolean {
    while (id !== undefined && !boxIds.has(id)) id = parents.get(id)
    return id !== undefined
  }
}

function routesOf(result: LayoutResult): ReadonlyMap<string, readonly Point[]> {
  const { edgeRoutes } = result
  return new Map(
    edgeRoutes?.mode === 'replace'
      ? edgeRoutes.items.map(({ key, points }) => [key, points])
      : []
  )
}

/** Sizes for a run without an engine. */
function defaultGeometry(
  input: LayoutInput,
  size: number
): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: input.version,
      ...(input.view && { view: input.view }),
      styleRevision: 0,
      metricsRevision: 0
    },
    nodes: input.nodes.map(({ id, key }) => ({
      id,
      key,
      size: { width: size, height: size },
      padding: NO_PADDING
    })),
    labels: []
  }
}
