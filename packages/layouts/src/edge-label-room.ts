import type { Point } from '@graphspotlight/core'

import type { LayoutSize } from './types.js'

/** Larger graphs are shown so small that their edge labels hide anyway. */
export const MAX_LABELED_NODES = 100
export const MAX_EDGES_WITH_LABELS = 200

/** Steps at each zoom. */
const TURNS = 240
/** The part of an overlap that one turn removes. */
const PUSH = 0.7
/** Where a label may sit on its edge, as shares of the edge. */
const FIRST_SHARE = 0.25
const LAST_SHARE = 0.75
/** Free pixels around an edge label, and between two names. */
const GAP = 5
/** With fewer free pixels than this, one of two names is hidden. */
const TOUCH = 2
/** Pixels between a node and the name below it. */
const NAME_GAP = 9
/** Where the size of the view is not known. */
const USUAL_VIEW = { width: 800, height: 500 }
/** A small picture is first drawn together until it can be shown this large. */
const GOOD_ZOOM = 0.65
/** If names still overlap, the next try shows everything a little smaller. */
const NEXT_ZOOM = 0.88
const LOWEST_ZOOM = 0.32
/** How much more one side may be stretched than the other. */
const MOST_UNEVEN = 1.5
/** The share of a side that the nodes may take, so names fit beyond them. */
const NODES_FILL = 0.85
/** The zoom to assume when the names need more room than the view has. */
const CROWDED_ZOOM = 0.5
/** The share of the view that names and nodes can take. */
const MOST_FILLED = 0.9
/** With at most this share of the texts hidden, it is good enough. */
const FEW_HIDDEN = 0.02
/** One more crossing of two edges is as bad as so many hidden texts. */
const CROSSING_COST = 0.5
/** This many more do not count, as a factor and a number. */
const USUAL_CROSSINGS = 1.1
const FEW_CROSSINGS = 2
/** Among more edges, nobody follows a single one. */
const MOST_COUNTED_EDGES = 400
/** How strongly the picture keeps the shape of the view. */
const STRETCH_POWER = 3
/** Now and then, texts evade to the side. Stacks of them come apart that way. */
const SIDEWAYS_EVERY = 4
const SIDEWAYS_COST = 0.4

export interface LabeledLink {
  readonly source: number
  readonly target: number
  readonly label: LayoutSize
}

export interface LabeledNode {
  readonly width: number
  readonly height: number
  readonly name?: LayoutSize
}

/** A node with its name, or the label of an edge. */
interface Item {
  /** The same node twice for a node. */
  readonly source: number
  readonly target: number
  /** The name lies below the body. An edge label is only a name. */
  readonly body?: LayoutSize
  readonly name?: LayoutSize
  /** Where an edge label sits on its edge. */
  share: number
  parts: Rectangle[]
}

interface Rectangle {
  left: number
  right: number
  top: number
  bottom: number
}

export interface LabelRoomOptions {
  /** People know an earlier picture, so nodes in it only make room. */
  readonly isNew: boolean
  /** Where the result appears, if that is known. */
  readonly view?: LayoutSize
}

/**
 * Moves the nodes of a small picture apart until their names and the labels of
 * the edges fit between them. A new picture for an unknown view is first turned so
 * that it is wide rather than high, like most screens and all texts.
 *
 * Texts keep their size on screen, so they take more room in a picture that is
 * shown smaller. This looks for the largest zoom at which all of them fit.
 */
export function* makeRoomForLabels(
  points: readonly Point[],
  nodes: readonly LabeledNode[],
  links: readonly LabeledLink[],
  edges: readonly (readonly [source: number, target: number])[],
  { isNew, view }: LabelRoomOptions
): Generator<void, Point[]> {
  const start = isNew && !view && links.length > 0 ? turnWide(points) : points
  view ??= USUAL_VIEW
  const shown = shownZoom(start, nodes, view)
  const isCrowded = !holdsNames(nodes, view)
  if (!isNew || isCrowded) {
    // Nobody could read that many names, so only the edges get their room.
    if (isCrowded && links.length === 0) return [...start]
    const zoom = Math.max(CROWDED_ZOOM, shown)
    return (yield* spread(start, nodes, links, zoom)).places
  }
  // Moving nodes apart must not tangle the edges that the layout untangled.
  const crossings =
    countCrossings(start, edges) * USUAL_CROSSINGS + FEW_CROSSINGS
  const width = extentOf(start.map(({ x }) => x))
  const height = extentOf(start.map(({ y }) => y))
  let best = [...start]
  let leastCost = countHidden(start, nodes, links, shown)
  const enough = FEW_HIDDEN * (nodes.length + links.length)
  for (
    let zoom = Math.max(GOOD_ZOOM, shown);
    zoom >= LOWEST_ZOOM && leastCost > enough;
    zoom *= NEXT_ZOOM
  ) {
    const scale = Math.min(1, shown / zoom)
    const room = { width: view.width / zoom, height: view.height / zoom }
    // Where the view has room to spare on one side, less is drawn together.
    const scaleTo = (extent: number, space: number) =>
      Math.max(
        scale,
        Math.min(1, scale * MOST_UNEVEN, (NODES_FILL * space) / extent)
      )
    const across = scaleTo(width, room.width)
    const down = scaleTo(height, room.height)
    const { places, hidden } = yield* spread(
      start.map(({ x, y }) => ({ x: x * across, y: y * down })),
      nodes,
      links,
      zoom,
      room
    )
    const added = Math.max(0, countCrossings(places, edges) - crossings)
    const cost = hidden + added * CROSSING_COST
    if (cost >= leastCost) continue
    best = places
    leastCost = cost
  }
  return best
}

/** Pushes texts and nodes apart, within the room if there is a limit. */
function* spread(
  points: readonly Point[],
  nodes: readonly LabeledNode[],
  links: readonly LabeledLink[],
  zoom: number,
  room?: LayoutSize
): Generator<void, { readonly places: Point[]; readonly hidden: number }> {
  const places = points.map(({ x, y }) => ({ x, y }))
  const items = createItems(nodes, links)
  const middle = {
    x: middleOf(places.map(({ x }) => x)),
    y: middleOf(places.map(({ y }) => y))
  }
  for (let turn = 0; turn < TURNS; turn++) {
    const isSideways = turn % SIDEWAYS_EVERY === 0
    const stretch = room
      ? stretchOf(places, room) * (isSideways ? SIDEWAYS_COST : 1)
      : 1
    for (const item of items) item.parts = partsOf(item, places, zoom)
    let isOpen = true
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const push = pushApart(
          items[i]!.parts,
          items[j]!.parts,
          GAP / zoom,
          stretch
        )
        if (!push) continue
        isOpen = false
        const x = (push.x * PUSH) / 2
        const y = (push.y * PUSH) / 2
        shift(places, items[i]!, -x, -y)
        shift(places, items[j]!, x, y)
      }
    if (isOpen) break
    if (room)
      for (const [index, place] of places.entries())
        keepInside(place, items[index]!.parts, middle, room)
    yield
  }
  return { places, hidden: countHidden(places, nodes, links, zoom, items) }
}

function createItems(
  nodes: readonly LabeledNode[],
  links: readonly LabeledLink[]
): Item[] {
  const items: Item[] = nodes.map(({ width, height, name }, index) => ({
    source: index,
    target: index,
    body: { width, height },
    name,
    share: 0,
    parts: []
  }))
  for (const { source, target, label } of links)
    if (source !== target)
      items.push({ source, target, name: label, share: 0.5, parts: [] })
  return items
}

/** How large a view shows a picture as a whole, and how many names it hides. */
export function judgePicture(
  points: readonly Point[],
  nodes: readonly LabeledNode[],
  view: LayoutSize
): { readonly zoom: number; readonly hidden: number } {
  const zoom = shownZoom(points, nodes, view)
  return { zoom, hidden: countHidden(points, nodes, [], zoom) }
}

/** How many items could not be shown without covering an earlier one. */
function countHidden(
  places: readonly Point[],
  nodes: readonly LabeledNode[],
  links: readonly LabeledLink[],
  zoom: number,
  items = createItems(nodes, links)
): number {
  for (const item of items) item.parts = partsOf(item, places, zoom)
  return items.filter((item, index) =>
    items
      .slice(0, index)
      .some((other) => pushApart(other.parts, item.parts, TOUCH / zoom, 1))
  ).length
}

function countCrossings(
  places: readonly Point[],
  edges: readonly (readonly [number, number])[]
): number {
  if (edges.length > MOST_COUNTED_EDGES) return 0
  /** On which side of the line from `a` to `b` a point lies. */
  const sideOf = (a: Point, b: Point, point: Point) =>
    (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
  let count = 0
  for (const [index, [from, to]] of edges.entries()) {
    const a = places[from]!
    const b = places[to]!
    for (const [source, target] of edges.slice(0, index)) {
      if (source === from || source === to || target === from || target === to)
        continue
      const c = places[source]!
      const d = places[target]!
      if (
        sideOf(a, b, c) * sideOf(a, b, d) < 0 &&
        sideOf(c, d, a) * sideOf(c, d, b) < 0
      )
        count++
    }
  }
  return count
}

/** Moves a node back into the room if it or its name reaches out of it. */
function keepInside(
  place: { x: number; y: number },
  parts: readonly Rectangle[],
  middle: Point,
  { width, height }: LayoutSize
): void {
  const left = Math.min(...parts.map((part) => part.left))
  const right = Math.max(...parts.map((part) => part.right))
  const { top } = parts[0]!
  const { bottom } = parts[parts.length - 1]!
  place.x +=
    Math.max(0, middle.x - width / 2 - left) -
    Math.max(0, right - middle.x - width / 2)
  place.y +=
    Math.max(0, middle.y - height / 2 - top) -
    Math.max(0, bottom - middle.y - height / 2)
}

const middleOf = (values: number[]) =>
  (Math.min(...values) + Math.max(...values)) / 2

/** The space an item takes in world units. Texts keep their size on screen. */
function partsOf(
  { source, target, body, name, share }: Item,
  places: readonly Point[],
  zoom: number
): Rectangle[] {
  const from = places[source]!
  const to = places[target]!
  const x = from.x + (to.x - from.x) * share
  const y = from.y + (to.y - from.y) * share
  const around = ({ width, height }: LayoutSize, centerY: number) => ({
    left: x - width / 2,
    right: x + width / 2,
    top: centerY - height / 2,
    bottom: centerY + height / 2
  })
  const text = name && {
    width: name.width / zoom,
    height: name.height / zoom
  }
  if (!body) return text ? [around(text, y)] : []
  const bottom = y + body.height / 2
  return [
    around(body, y),
    ...(text ? [around(text, bottom + NAME_GAP / zoom + text.height / 2)] : [])
  ]
}

/** The shortest move of `b` that ends its overlap with `a`. */
function pushApart(
  a: readonly Rectangle[],
  b: readonly Rectangle[],
  gap: number,
  /** How much a step to the side costs, compared with one up or down. */
  stretch: number
): Point | undefined {
  let left = 0
  let right = 0
  for (const one of a)
    for (const other of b) {
      if (
        one.bottom + gap <= other.top ||
        other.bottom + gap <= one.top ||
        one.right + gap <= other.left ||
        other.right + gap <= one.left
      )
        continue
      left = Math.max(left, other.right + gap - one.left)
      right = Math.max(right, one.right + gap - other.left)
    }
  if (left === 0) return undefined
  // Between a body and its name is no way out, so pass both of them.
  const up = b[b.length - 1]!.bottom + gap - a[0]!.top
  const down = a[a.length - 1]!.bottom + gap - b[0]!.top
  const x = left < right ? -left : right
  const y = up < down ? -up : down
  return Math.abs(x) * stretch < Math.abs(y) ? { x, y: 0 } : { x: 0, y }
}

/** Moves an item, and with it the nodes that it belongs to. */
function shift(
  places: { x: number; y: number }[],
  item: Item,
  x: number,
  y: number
): void {
  const from = places[item.source]!
  const to = places[item.target]!
  for (const part of item.parts) {
    part.left += x
    part.right += x
    part.top += y
    part.bottom += y
  }
  if (from !== to) {
    // A label first slides along its edge.
    const dx = to.x - from.x
    const dy = to.y - from.y
    const share = Math.min(
      LAST_SHARE,
      Math.max(
        FIRST_SHARE,
        item.share + (x * dx + y * dy) / Math.max(1, dx * dx + dy * dy)
      )
    )
    x -= (share - item.share) * dx
    y -= (share - item.share) * dy
    item.share = share
    to.x += x
    to.y += y
  }
  from.x += x
  from.y += y
}

/**
 * Texts are wide, so the shortest way out is mostly up or down. A picture that
 * is higher than its view would grow ever higher that way.
 */
function stretchOf(points: readonly Point[], view: LayoutSize): number {
  const width = extentOf(points.map(({ x }) => x)) / view.width
  const height = extentOf(points.map(({ y }) => y)) / view.height
  return height > 0 ? (width / height) ** STRETCH_POWER : 1
}

const extentOf = (values: number[]) => Math.max(...values) - Math.min(...values)

/** Whether the names of all nodes fit into the view, with room between them. */
function holdsNames(nodes: readonly LabeledNode[], view: LayoutSize): boolean {
  let area = 0
  for (const { width, height, name } of nodes)
    area +=
      (Math.max(width * LOWEST_ZOOM, name?.width ?? 0) + GAP) *
      (height * LOWEST_ZOOM + (name ? NAME_GAP + name.height : 0) + GAP)
  return area < view.width * view.height * MOST_FILLED
}

/** The zoom at which the view holds all nodes and their names. */
function shownZoom(
  points: readonly Point[],
  nodes: readonly LabeledNode[],
  view: LayoutSize
): number {
  const fits = (zoom: number) => {
    const across = nodes.map(({ width, name }) =>
      Math.max((width * zoom) / 2, (name?.width ?? 0) / 2)
    )
    const above = nodes.map(({ height }) => (height * zoom) / 2)
    const below = nodes.map(
      ({ name }, index) => above[index]! + (name ? NAME_GAP + name.height : 0)
    )
    return (
      Math.max(...points.map(({ x }, index) => x * zoom + across[index]!)) -
        Math.min(...points.map(({ x }, index) => x * zoom - across[index]!)) <=
        view.width &&
      Math.max(...points.map(({ y }, index) => y * zoom + below[index]!)) -
        Math.min(...points.map(({ y }, index) => y * zoom - above[index]!)) <=
        view.height
    )
  }
  let low = 0.02
  let high = 1
  if (fits(high)) return high
  while (high - low > 0.01) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return low
}

/** Turns the longest direction of the points to the horizontal. */
function turnWide(points: readonly Point[]): Point[] {
  const count = Math.max(1, points.length)
  const center = { x: 0, y: 0 }
  for (const { x, y } of points) {
    center.x += x / count
    center.y += y / count
  }
  let xx = 0
  let xy = 0
  let yy = 0
  for (const point of points) {
    const x = point.x - center.x
    const y = point.y - center.y
    xx += x * x
    xy += x * y
    yy += y * y
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return points.map((point) => {
    const x = point.x - center.x
    const y = point.y - center.y
    return { x: center.x + x * cos + y * sin, y: center.y + y * cos - x * sin }
  })
}
