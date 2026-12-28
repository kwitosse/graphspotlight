import { getSourceNodeSize, type Point } from '@graphspotlight/core'
import {
  createInitialLayout,
  type GraphLayout,
  type LayoutInput,
  type LayoutResult,
  type LayoutRunContext,
  type LayoutSize
} from '@graphspotlight/layouts'
import type {
  ArrangedNodes,
  EarlierPictures,
  GraphStructure,
  PreviousArrangement
} from './arranged-nodes.js'
import type { GraphViewGroupSnapshot } from './grouped-view.js'
import { separateBoxes, type MovableBox } from './separate-boxes.js'

/** Room for a node that does not have its own size. */
const DEFAULT_SIZE = { width: 32, height: 32 }
/** Room around a node for the label below it and a gap to a group. */
const NODE_GAP = { x: 28, y: 28 }
/** Two nodes come closer to each other than to a group. */
const CARD_SLACK = 20
/** Nodes without their own size still need room for the label below them. */
const DEFAULT_SLACK = 10
/** Room around the members of a group for its box, its name and a gap. */
const GROUP_GAP = { x: 36, y: 40 }
/** The box of a group grows with every level of groups inside it. */
const LEVEL_GAP = 26

/** With fewer known nodes than this share, groups are arranged from scratch. */
const MIN_KNOWN_SHARE = 0.5
/** With more nodes shown for the first time, everything is arranged again. */
const MOST_ADDED_SHARE = 0.2
/** Directions to try for a group that opens. */
const TURNS = 24
/** Rounding when a whole group moves. */
const SAME_PLACE = 1e-3
/** After this long, the page gets a turn. */
const WORK_SLICE_MS = 10

// Loaded on demand, so graphs that bring their own positions or layout do not
// ship the force simulation.
export function createFirstLayout<NodeData, EdgeData>(
  groups: readonly GraphViewGroupSnapshot[] = [],
  /** The picture before new data replaced it. The new one stays close to it. */
  previous?: PreviousArrangement,
  structure?: GraphStructure,
  picture?: PictureNow,
  /** Where the picture appears. A new one is turned and packed to fill it. */
  viewSize?: LayoutSize,
  compactness?: number
): GraphLayout<NodeData, EdgeData> {
  const open = openGroups(groups)
  if (!previous && picture) {
    const layout = createFirstLayout<NodeData, EdgeData>(
      groups,
      undefined,
      undefined,
      undefined,
      viewSize,
      compactness
    )
    return {
      name: 'force',
      async run(input, context) {
        const { arrangedTogether } = picture
        const { earlier } = arrangedTogether
        if (!context?.fixedNodes && earlier instanceof PicturesBeforeOpening) {
          const places = earlier.goBack(input.nodes)
          if (places) return withPositions(input, context, places)
        }
        const result = await fitIntoPicture(
          input,
          context,
          open,
          picture,
          compactness
        )
        if (result) return result
        arrangedTogether.earlier = undefined
        return layout.run(input, context)
      }
    }
  }
  const known = previous?.positions
  // The first picture without groups needs no more work.
  if (open.length === 0 && !previous)
    return createInitialLayout({ viewSize, compactness })
  return {
    name: 'force',
    async run(input, context) {
      const kept = known
        ? input.nodes.filter(({ key }) => known.has(key)).length
        : 0
      // Only names or data changed, so every node keeps its place.
      if (
        known &&
        kept === input.nodes.length &&
        previous.structure?.sum === structure?.sum
      )
        return withPositions(input, context, known)

      const graph = withHubs(input, open)
      const before =
        previous && withHubPlaces(placesInView(previous, input), open)
      let result = await createInitialLayout<NodeData, EdgeData>({
        viewSize,
        compactness,
        ...(before && {
          previousPositions: before,
          changedNodeKeys:
            previous?.structure && structure
              ? changedNodes(previous.structure, structure, before)
              : []
        })
      }).run(graph, context)
      // After a small change, all other nodes are exactly where they were.
      const isLocal = result.positions.some(({ key, position }) => {
        const place = before?.get(key)
        return place && place.x === position.x && place.y === position.y
      })
      if (open.length > 0 && !isLocal) {
        // A second, gentler run draws the groups closer together. If there was
        // a picture before, it starts there and only makes room for changes.
        const keeps = kept > input.nodes.length * MIN_KNOWN_SHARE
        const places = new Map(
          result.positions.map(({ key, position }) => [
            key,
            (keeps && known?.get(key)) || position
          ])
        )
        if (keeps)
          for (const { id, visibleNodeKeys } of open)
            places.set(
              hubKey(id),
              middle(visibleNodeKeys.flatMap((key) => places.get(key) ?? []))
            )
        const nodes = graph.nodes.map((node) => ({
          ...node,
          position: places.get(node.key)!
        }))
        result = await createInitialLayout<NodeData, EdgeData>({
          viewSize,
          compactness,
          previousPositions: places
        }).run({ ...graph, nodes }, context)
      }
      const positions = new Map(
        result.positions.map(({ key, position }) => [key, { ...position }])
      )
      await inSlices(
        separate(createUnits(input, context, positions, open), open)
      )
      return withPositions(input, context, positions)
    }
  }
}

function openGroups(
  groups: readonly GraphViewGroupSnapshot[]
): readonly GraphViewGroupSnapshot[] {
  return groups.filter(
    (group) => !group.collapsed && group.visibleNodeKeys.length > 0
  )
}

/** What the engine knows about the nodes on screen. */
interface PictureNow {
  readonly arrangedTogether: Pick<
    ArrangedNodes,
    'areMixed' | 'movedWithout' | 'earlier'
  >
  /** Also for a node inside a closed group, but not for the group itself. */
  readonly nodePlace: (key: string) => Point | null | undefined
  /** Where closed groups are, or were before they opened. */
  readonly groupPlaces: ReadonlyMap<string, Point | null>
  /** Handed over, because an import would split the first download. */
  readonly groupKey: (id: string) => string
}

/**
 * Remembers where everything was before a group opened. Once it is closed
 * again, the nodes that made room for it can return to a picture that the
 * person knows, instead of staying at the side.
 */
class PicturesBeforeOpening implements EarlierPictures {
  private readonly pictures: ReadonlyMap<string, Point>[] = []
  /** Where this layout has put each node. */
  private readonly now = new Map<string, Point>()

  constructor(private readonly picture: PictureNow) {}

  add(
    before: ReadonlyMap<string, Point>,
    after: ReadonlyMap<string, Point>
  ): void {
    if (!this.isUntouched()) {
      this.pictures.length = 0
      this.now.clear()
    }
    this.pictures.push(before)
    // The place of an open group follows its members, which are checked anyway.
    for (const key of before.keys()) this.now.delete(key)
    for (const [key, place] of after) this.now.set(key, { ...place })
  }

  canReturn(nodes: readonly { readonly key: string }[]): boolean {
    return this.find(nodes) >= 0 && this.isUntouched()
  }

  goBack(
    nodes: readonly { readonly key: string }[]
  ): ReadonlyMap<string, Point> | undefined {
    if (!this.canReturn(nodes)) return undefined
    const places = this.pictures[this.find(nodes)]!
    this.pictures.length = this.find(nodes)
    for (const [key, place] of places) this.now.set(key, place)
    return places
  }

  /** The earliest picture that shows exactly these nodes. */
  private find(nodes: readonly { readonly key: string }[]): number {
    return this.pictures.findIndex(
      (places) =>
        places.size === nodes.length &&
        nodes.every(({ key }) => places.has(key))
    )
  }

  /** Whether each node is still where this layout has put it. */
  private isUntouched(): boolean {
    const { groupPlaces, nodePlace } = this.picture
    return [...this.now].every(([key, { x, y }]) => {
      const place = nodePlace(key) ?? groupPlaces.get(key)
      return (
        place &&
        Math.abs(place.x - x) < SAME_PLACE &&
        Math.abs(place.y - y) < SAME_PLACE
      )
    })
  }
}

/**
 * Puts nodes that are shown for the first time into the picture on screen. A
 * group opens where its closed node was, and the others only make room for it.
 * Returns undefined when the picture has to be arranged as a whole.
 */
async function fitIntoPicture<NodeData, EdgeData>(
  input: LayoutInput<NodeData, EdgeData>,
  context: LayoutRunContext | undefined,
  open: readonly GraphViewGroupSnapshot[],
  picture: PictureNow,
  compactness: number | undefined
): Promise<LayoutResult | undefined> {
  if (context?.fixedNodes) return undefined
  const { arrangedTogether, groupPlaces, groupKey } = picture
  const nodes = new Map(input.nodes.map((node) => [node.key, node]))
  const opened = open.flatMap((group) => {
    const key = groupKey(group.id)
    const center = groupPlaces.get(key)
    return center &&
      (group.visibleNodeKeys.every((member) => !nodes.get(member)?.position) ||
        arrangedTogether.movedWithout(key, group.visibleNodeKeys))
      ? [{ ...group, center }]
      : []
  })
  const inside = new Set(
    opened.flatMap(({ visibleNodeKeys }) => visibleNodeKeys)
  )
  const others = input.nodes.filter(({ key }) => !inside.has(key))
  const added = others.filter(({ position }) => !position)
  if (
    others.length === added.length ||
    (inside.size === 0 && added.length === 0) ||
    arrangedTogether.areMixed(others)
  )
    return undefined
  const places = new Map(
    others.flatMap(({ key, position }) =>
      position ? [[key, { ...position }] as const] : []
    )
  )
  const before = new Map([...places].map(([key, at]) => [key, { ...at }]))
  const partOf = createPartFinder(input, open)
  if (added.length > 0) {
    if (added.length > MOST_ADDED_SHARE * places.size) return undefined
    const { positions } = await createInitialLayout<NodeData, EdgeData>({
      compactness,
      previousPositions: new Map(places)
    }).run(partOf(others.map(({ key }) => key)).input, context)
    for (const { key, position } of positions) places.set(key, { ...position })
  }
  const openedIds = new Set(opened.map(({ id }) => id))
  const pause = createPauses()
  for (const { id, parentId, visibleNodeKeys, center } of opened) {
    // The group around it brings its members along.
    if (parentId !== undefined && openedIds.has(parentId)) continue
    before.set(groupKey(id), center)
    // Each run is short, so none of them pauses by itself.
    await pause()
    const part = partOf(visibleNodeKeys)
    const { positions } = await createFirstLayout<NodeData, EdgeData>(
      // With the group itself, which keeps its members close together.
      part.groups,
      undefined,
      undefined,
      undefined,
      undefined,
      compactness
    ).run(part.input, context)
    for (const [key, place] of turnToNeighbors(
      new Map(positions.map(({ key, position }) => [key, position])),
      center,
      part.outerEdges,
      places
    ))
      places.set(key, place)
  }
  await inSlices(separate(createUnits(input, context, places, open), open))
  if (added.length > 0) arrangedTogether.earlier = undefined
  else {
    const { earlier } = arrangedTogether
    const pictures =
      earlier instanceof PicturesBeforeOpening
        ? earlier
        : new PicturesBeforeOpening(picture)
    pictures.add(before, places)
    arrangedTogether.earlier = pictures
  }
  return withPositions(input, context, places)
}

/** Finds what belongs to some nodes without a look at the whole graph. */
function createPartFinder<NodeData, EdgeData>(
  input: LayoutInput<NodeData, EdgeData>,
  groups: readonly GraphViewGroupSnapshot[]
) {
  const nodeAt = new Map(input.nodes.map(({ key }, index) => [key, index]))
  const edgesAt = new Map<string, number[]>()
  const groupsAt = new Map<string, number[]>()
  const add = (lists: Map<string, number[]>, key: string, index: number) => {
    const list = lists.get(key)
    if (list) list.push(index)
    else lists.set(key, [index])
  }
  input.edges.forEach(({ sourceKey, targetKey }, index) => {
    add(edgesAt, sourceKey, index)
    add(edgesAt, targetKey, index)
  })
  groups.forEach(({ visibleNodeKeys }, index) => {
    for (const key of visibleNodeKeys) add(groupsAt, key, index)
  })
  /** In the order of the graph, so that the picture depends on nothing else. */
  const pick = <Item>(items: readonly Item[], indexes: readonly number[]) =>
    [...new Set(indexes)].sort((a, b) => a - b).map((index) => items[index]!)
  return (keys: readonly string[]) => {
    const members = new Set(keys)
    const edges = pick(
      input.edges,
      keys.flatMap((key) => edgesAt.get(key) ?? [])
    )
    const isInner = ({ sourceKey, targetKey }: (typeof edges)[number]) =>
      members.has(sourceKey) && members.has(targetKey)
    return {
      input: {
        ...input,
        nodes: pick(
          input.nodes,
          keys.flatMap((key) => nodeAt.get(key) ?? [])
        ).map((node) => ({ ...node, position: null })),
        edges: edges.filter(isInner)
      },
      outerEdges: edges.filter((edge) => !isInner(edge)),
      groups: pick(
        groups,
        keys.flatMap((key) => groupsAt.get(key) ?? [])
      ).filter(({ visibleNodeKeys }) =>
        visibleNodeKeys.every((key) => members.has(key))
      )
    }
  }
}

/** Lets the page do something else when this work has kept it long enough. */
function createPauses(): () => Promise<void> | undefined {
  let sliceEnd = performance.now() + WORK_SLICE_MS
  return () => {
    if (performance.now() < sliceEnd) return undefined
    // Browsers slow timers down in background tabs, but not messages.
    return new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => {
        port1.close()
        sliceEnd = performance.now() + WORK_SLICE_MS
        resolve()
      }
      port2.postMessage(null)
    })
  }
}

async function inSlices(work: Generator<void, void>): Promise<void> {
  const pause = createPauses()
  while (!work.next().done) await pause()
}

/** Brings a part to its place, turned so that its links outside stay short. */
function turnToNeighbors(
  part: ReadonlyMap<string, Point>,
  center: Point,
  outerEdges: LayoutInput['edges'],
  places: ReadonlyMap<string, Point>
): Map<string, Point> {
  const from = middle([...part.values()])
  const links = outerEdges.flatMap(({ sourceKey, targetKey }) => {
    const source = part.get(sourceKey)
    const inner = source ?? part.get(targetKey)
    const outer = places.get(source ? targetKey : sourceKey)
    return inner && outer ? [{ inner, outer }] : []
  })
  const placed = ({ x, y }: Point, turn: number): Point => {
    const angle = (turn / TURNS) * 2 * Math.PI
    // The second round is the mirror image.
    const side = turn < TURNS ? x - from.x : from.x - x
    const down = y - from.y
    return {
      x: center.x + side * Math.cos(angle) - down * Math.sin(angle),
      y: center.y + side * Math.sin(angle) + down * Math.cos(angle)
    }
  }
  let best = 0
  let shortest = Infinity
  for (let turn = 0; turn < 2 * TURNS; turn++) {
    let length = 0
    for (const { inner, outer } of links) {
      const { x, y } = placed(inner, turn)
      length += Math.hypot(x - outer.x, y - outer.y)
    }
    if (length >= shortest - 1e-6) continue
    shortest = length
    best = turn
  }
  return new Map([...part].map(([key, point]) => [key, placed(point, best)]))
}

/** Without the nodes that a filter or closed group hid before and hides now. */
function placesInView(
  { positions, structure }: PreviousArrangement,
  { nodes }: LayoutInput
): ReadonlyMap<string, Point> {
  if (!structure) return positions
  const shown = new Set([...structure.nodes, ...nodes].map(({ key }) => key))
  return new Map([...positions].filter(([key]) => shown.has(key)))
}

/** The groups are where their members were. */
function withHubPlaces(
  known: ReadonlyMap<string, Point>,
  groups: readonly GraphViewGroupSnapshot[]
): ReadonlyMap<string, Point> {
  if (groups.length === 0) return known
  const places = new Map(known)
  for (const { id, visibleNodeKeys } of groups) {
    const members = visibleNodeKeys.flatMap((key) => known.get(key) ?? [])
    if (members.length > 0) places.set(hubKey(id), middle(members))
  }
  return places
}

/** The nodes in both graphs whose size, links or groups are not the same. */
function changedNodes(
  before: GraphStructure,
  after: GraphStructure,
  known: ReadonlyMap<string, Point>
): Set<string> {
  const numbers = new Map<string, number>()
  const keys: string[] = []
  const sizeAfter = nodeSizes(after)
  const sizes = new Map<string, LayoutSize | undefined>()
  for (const node of after.nodes) {
    if (!known.has(node.key)) continue
    numbers.set(node.key, keys.length)
    keys.push(node.key)
    sizes.set(node.key, sizeAfter(node))
  }
  const changed = new Set<string>()
  const sizeBefore = nodeSizes(before)
  for (const node of before.nodes) {
    if (!sizes.has(node.key)) continue
    const old = sizeBefore(node)
    const now = sizes.get(node.key)
    if (old?.width !== now?.width || old?.height !== now?.height)
      changed.add(node.key)
  }
  /** One number per pair of linked nodes that both graphs have. */
  const linksOf = ({ edges }: GraphStructure) => {
    const links = new Set<number>()
    for (const { sourceKey, targetKey } of edges) {
      const source = numbers.get(sourceKey)
      const target = numbers.get(targetKey)
      if (source !== undefined && target !== undefined && source !== target)
        links.add(
          Math.min(source, target) * keys.length + Math.max(source, target)
        )
    }
    return links
  }
  const old = linksOf(before)
  const now = linksOf(after)
  for (const [links, others] of [
    [old, now],
    [now, old]
  ] as const)
    for (const link of links) {
      if (others.has(link)) continue
      changed.add(keys[Math.floor(link / keys.length)]!)
      changed.add(keys[link % keys.length]!)
    }
  return changed
}

/** Leaves out groups that also have nodes outside of the layout. */
export function groupsWithin(
  { nodes }: LayoutInput,
  groups: readonly GraphViewGroupSnapshot[] | undefined
): readonly GraphViewGroupSnapshot[] | undefined {
  const keys = new Set(nodes.map(({ key }) => key))
  return groups?.filter(({ visibleNodeKeys }) =>
    visibleNodeKeys.every((key) => keys.has(key))
  )
}

/** Describes what this layout looks at, with the open groups as extra nodes. */
export function describeStructure(
  input: LayoutInput,
  context: LayoutRunContext | undefined,
  groups: readonly GraphViewGroupSnapshot[] = []
): GraphStructure {
  const { nodes, edges } = withHubs(input, openGroups(groups))
  return {
    sum: hashStructure(input, context, groups),
    nodes,
    edges,
    geometry: context?.geometry
  }
}

/**
 * A number that is equal for graphs with the same nodes, sizes, edges and open
 * groups, in any order.
 */
function hashStructure(
  { nodes, edges }: LayoutInput,
  context: LayoutRunContext | undefined,
  groups: readonly GraphViewGroupSnapshot[]
): number {
  let sum = 0
  // JSON keeps the parts apart, whatever the keys contain.
  const add = (...parts: unknown[]) => {
    let hash = 2166136261
    for (const char of JSON.stringify(parts))
      hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619)
    sum += hash >>> 0
  }
  const sizeOf = nodeSizes(context)
  for (const node of nodes) {
    const size = sizeOf(node)
    add(node.key, size?.width, size?.height)
  }
  for (const { sourceKey, targetKey } of edges)
    if (sourceKey !== targetKey) add('edge', sourceKey, targetKey)
  for (const { id, parentId, visibleNodeKeys } of openGroups(groups))
    add('group', id, parentId, ...visibleNodeKeys)
  return sum
}

/** Sizes that were measured, or that the application gave its nodes. */
function nodeSizes(context: Pick<LayoutRunContext, 'geometry'> | undefined) {
  const measured = new Map(
    context?.geometry?.nodes.map(({ key, size }) => [key, size])
  )
  return ({ key, attributes }: LayoutInput['nodes'][number]) =>
    measured.get(key) ?? getSourceNodeSize(attributes)
}

const hubKey = (id: string) => `\0group:${id}`

/** Pulls the members of a group together through an extra node in its middle. */
function withHubs<N, E>(
  input: LayoutInput<N, E>,
  groups: readonly GraphViewGroupSnapshot[]
): LayoutInput<N, E> {
  const [node] = input.nodes
  if (!node || groups.length === 0) return input
  const known = new Set(input.nodes.map(({ key }) => key))
  const nodes = [...input.nodes]
  const edges = [...input.edges]
  for (const { id, visibleNodeKeys } of groups) {
    const key = hubKey(id)
    nodes.push({ ...node, id: key, key, position: null, attributes: {} })
    for (const member of visibleNodeKeys)
      if (known.has(member))
        edges.push({
          id: `${key}:${member}`,
          key: `${key}:${member}`,
          source: key,
          sourceKey: key,
          target: member,
          targetKey: member,
          directed: false,
          attributes: {}
        } as (typeof edges)[number])
  }
  return { ...input, nodes, edges }
}

function middle(points: readonly Point[]): Point {
  let x = 0
  let y = 0
  for (const point of points) {
    x += point.x / points.length
    y += point.y / points.length
  }
  return { x, y }
}

interface Unit extends MovableBox {
  /** Levels of groups inside, 0 for a single node. */
  readonly levels: number
  /** Room between the box and the nodes in it. */
  readonly gap: Point
}

/** The boxes of the nodes that must not overlap. */
function createUnits(
  { nodes }: LayoutInput,
  context: LayoutRunContext | undefined,
  positions: ReadonlyMap<string, Point>,
  groups: readonly GraphViewGroupSnapshot[]
): Map<string, Unit> {
  const sizeOf = nodeSizes(context)
  const units = new Map<string, Unit>()
  for (const node of nodes) {
    const point = positions.get(node.key)!
    const size = sizeOf(node)
    // The layout already spaced nodes of the usual size.
    if (!size && groups.length === 0) continue
    const { width, height } = size ?? DEFAULT_SIZE
    const x = width / 2 + NODE_GAP.x
    const y = height / 2 + NODE_GAP.y
    units.set(node.key, {
      levels: 0,
      gap: NODE_GAP,
      points: [point],
      slack: size ? CARD_SLACK : DEFAULT_SLACK,
      left: point.x - x,
      right: point.x + x,
      top: point.y - y,
      bottom: point.y + y
    })
  }
  return units
}

/** Moves nodes and whole groups until none overlaps another. */
function* separate(
  waiting: Map<string, Unit>,
  groups: readonly GraphViewGroupSnapshot[]
): Generator<void, void> {
  const take = (key: string): Unit[] => {
    const unit = waiting.get(key)
    waiting.delete(key)
    return unit ? [unit] : []
  }
  const openIds = new Set(groups.map(({ id }) => id))
  function* inside(parent: string | undefined): Generator<void, Unit[]> {
    const boxes: Unit[] = []
    for (const { id, parentId, visibleNodeKeys } of groups) {
      if (parentId !== undefined && !openIds.has(parentId)) {
        if (parent !== undefined) continue
      } else if (parentId !== parent) continue
      const units = [...(yield* inside(id)), ...visibleNodeKeys.flatMap(take)]
      if (units.length === 0) continue
      yield* separateBoxes(units)
      boxes.push(surround(units))
    }
    return boxes
  }
  yield* separateBoxes([...(yield* inside(undefined)), ...waiting.values()])
}

/** One box around the units of a group. */
function surround(units: readonly Unit[]): Unit {
  const levels = 1 + Math.max(...units.map((unit) => unit.levels))
  const extra = LEVEL_GAP * (levels - 1)
  const gap = { x: GROUP_GAP.x + extra, y: GROUP_GAP.y + extra }
  return {
    levels,
    gap,
    points: units.flatMap(({ points }) => points),
    slack: 0,
    left: Math.min(...units.map((unit) => unit.left + unit.gap.x)) - gap.x,
    right: Math.max(...units.map((unit) => unit.right - unit.gap.x)) + gap.x,
    top: Math.min(...units.map((unit) => unit.top + unit.gap.y)) - gap.y,
    bottom: Math.max(...units.map((unit) => unit.bottom - unit.gap.y)) + gap.y
  }
}

function withPositions(
  { nodes }: LayoutInput,
  context: LayoutRunContext | undefined,
  positions: ReadonlyMap<string, Point>
): LayoutResult {
  const points = nodes.map(({ key }) => positions.get(key)!)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return {
    positions: nodes.map(({ id, key }, index) => ({
      id,
      key,
      position: points[index]!
    })),
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    ...(context?.geometry && { provenance: context.geometry.provenance })
  }
}
