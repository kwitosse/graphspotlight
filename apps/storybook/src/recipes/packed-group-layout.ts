import type { GraphId, GraphNode } from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'

const gap = 0.08
const minimumItemRadius = 0.08
const emptyGroupRadius = 0.16
const groupPadding = 0.22

interface Leaf {
  readonly kind: 'node'
  readonly id: GraphId
  readonly label: string
  readonly radius: number
  readonly weight: number
  readonly minimumSize: boolean
}

interface Group {
  readonly kind: 'group'
  readonly id: string
  readonly label: string
  readonly radius: number
  readonly memberCount: number
  readonly layout: PackedGroupLayout
}

type Item = Group | Leaf
export type PackedCircle = Item & { readonly x: number; readonly y: number }
export interface PackedGroupLayout {
  readonly circles: readonly PackedCircle[]
  readonly radius: number
  readonly memberCount: number
}

const directions = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4
  return { x: Math.cos(angle), y: Math.sin(angle) }
})

function pack(items: Item[]): PackedGroupLayout {
  items.sort((a, b) => {
    const ak = a.kind + ':' + a.id
    const bk = b.kind + ':' + b.id
    return b.radius - a.radius || (ak < bk ? -1 : ak > bk ? 1 : 0)
  })
  const placed: PackedCircle[] = []
  let right = -Infinity
  let left = Infinity
  let top = Infinity
  let bottom = -Infinity
  let memberCount = 0
  for (const item of items) {
    const { radius } = item
    // Beyond the right edge is always free, even if no closer sample fits.
    let x = placed.length ? right + radius + gap : 0
    let y = 0
    let distance = x * x
    for (const anchor of placed) {
      const offset = radius + anchor.radius + gap
      for (const direction of directions) {
        const cx = anchor.x + direction.x * offset
        const cy = anchor.y + direction.y * offset
        const candidateDistance = cx * cx + cy * cy
        if (candidateDistance >= distance) continue
        const overlaps = placed.some((other) => {
          const minimum = radius + other.radius + gap / 2
          return (cx - other.x) ** 2 + (cy - other.y) ** 2 < minimum ** 2
        })
        if (overlaps) continue
        x = cx
        y = cy
        distance = candidateDistance
      }
    }
    placed.push({ ...item, x, y })
    right = Math.max(right, x + radius)
    left = Math.min(left, x - radius)
    top = Math.min(top, y - radius)
    bottom = Math.max(bottom, y + radius)
    memberCount += item.kind === 'node' ? 1 : item.memberCount
  }
  if (!placed.length)
    return { circles: [], radius: emptyGroupRadius, memberCount: 0 }
  const centerX = (left + right) / 2
  const centerY = (top + bottom) / 2
  const circles = placed.map(({ x, y, ...item }) => ({
    ...item,
    x: x - centerX,
    y: y - centerY
  }))
  const radius = circles.reduce(
    (extent, { x, y, radius }) => Math.max(extent, Math.hypot(x, y) + radius),
    0
  )
  return { circles, radius: radius + groupPadding, memberCount }
}

/**
 * Pack the same validated forest passed to the Engine. Ignore missing source
 * nodes and retain the original ID of each leaf.
 * Coordinates are local to each parent. Intended for small group inventories.
 */
export function packGroupInventory<N>(
  nodes: readonly GraphNode<N>[],
  groups: readonly GraphViewGroup[],
  weight: (node: GraphNode<N>) => number = () => 1,
  sizeByWeight = true
): PackedGroupLayout {
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  const children = new Map<string | undefined, GraphViewGroup[]>()
  const weights = new Map<string, number>()
  let largest = 0
  for (const group of groups) {
    const siblings = children.get(group.parentId) ?? []
    siblings.push(group)
    children.set(group.parentId, siblings)
    for (const id of group.nodeIds ?? []) {
      const node = byKey.get(String(id))
      if (!node) continue
      const value = weight(node)
      const units = Number.isFinite(value) && value > 0 ? value : 1
      weights.set(node.key, units)
      largest = Math.max(largest, units)
    }
  }
  const maxRoot = Math.sqrt(largest)
  function groupItem(group: GraphViewGroup): Group {
    const items: Item[] = (children.get(group.id) ?? []).map(groupItem)
    for (const id of group.nodeIds ?? []) {
      const node = byKey.get(String(id))
      if (!node) continue
      const units = weights.get(node.key)!
      const radius = sizeByWeight ? Math.sqrt(units) / maxRoot : 1
      items.push({
        kind: 'node',
        id: node.id,
        label: node.label ?? String(node.id),
        weight: units,
        minimumSize: radius < minimumItemRadius,
        radius: Math.max(radius, minimumItemRadius)
      })
    }
    const layout = pack(items)
    return {
      kind: 'group',
      id: group.id,
      label: group.label ?? group.id,
      radius: layout.radius,
      memberCount: layout.memberCount,
      layout
    }
  }
  return pack((children.get(undefined) ?? []).map(groupItem))
}

/** Fit an overview or drilled group in CSS pixels, keeping one scale for every circle. */
export function frameGroupInventory(
  layout: PackedGroupLayout,
  width: number,
  height: number
) {
  const scale = Math.max(0, Math.min(width, height) / 2 - 8) / layout.radius
  return {
    scale,
    project(circle: PackedCircle, x = width / 2, y = height / 2) {
      return {
        x: x + scale * circle.x,
        y: y + scale * circle.y,
        radius: scale * circle.radius
      }
    }
  }
}
