import type { Point } from '@graphspotlight/core'

import type { LayoutSize } from './types.js'

/** Larger graphs are shown so small that their edge labels hide anyway. */
export const MAX_LABELED_NODES = 100
export const MAX_EDGES_WITH_LABELS = 200

const TURNS = 120
/** The part of an overlap that one turn removes. */
const PUSH = 0.45
/** Where a label may sit on its edge, as shares of the edge. */
const FIRST_SHARE = 0.25
const LAST_SHARE = 0.75
/** Free pixels around an edge label, and between two names. */
const GAP = 5
/** Pixels between a node and the name below it. */
const NAME_GAP = 9
/** A picture larger than this is probably zoomed out to fit. */
const USUAL_VIEW = { width: 800, height: 500 }
const LOWEST_ZOOM = 0.5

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

/**
 * Turns a small picture so that it is wide rather than high, like most screens
 * and all texts. Then moves its nodes apart until the labels of the edges fit
 * between them.
 */
export function makeRoomForEdgeLabels(
  points: readonly Point[],
  nodes: readonly LabeledNode[],
  links: readonly LabeledLink[],
  canTurn: boolean
): Point[] {
  const places = (canTurn ? turnWide(points) : points).map(({ x, y }) => ({
    x,
    y
  }))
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

  for (let turn = 0; turn < TURNS; turn++) {
    const zoom = usualZoom(places)
    for (const item of items) item.parts = partsOf(item, places, zoom)
    let isOpen = true
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const push = pushApart(items[i]!.parts, items[j]!.parts, GAP / zoom)
        if (!push) continue
        isOpen = false
        const x = (push.x * PUSH) / 2
        const y = (push.y * PUSH) / 2
        shift(places, items[i]!, -x, -y)
        shift(places, items[j]!, x, y)
      }
    if (isOpen) break
  }
  return places
}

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
  gap: number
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
  return Math.abs(x) < Math.abs(y) ? { x, y: 0 } : { x: 0, y }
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

function usualZoom(points: readonly Point[]): number {
  const extent = (values: number[]) => Math.max(...values) - Math.min(...values)
  return Math.max(
    LOWEST_ZOOM,
    Math.min(
      1,
      USUAL_VIEW.width / extent(points.map(({ x }) => x)),
      USUAL_VIEW.height / extent(points.map(({ y }) => y))
    )
  )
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
