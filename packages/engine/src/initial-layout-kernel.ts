import {
  createForceLayout,
  createInitialLayout,
  type GraphLayout,
  type LayoutInput,
  type LayoutNodePosition,
  type LayoutResult
} from '@graphspotlight/layouts'
import type { GraphViewGroupSnapshot } from './grouped-view.js'

// Room around a node for its body and the label below it.
const NODE_ROOM = { x: 44, y: 44 }
// Room around the members of a group for its box, its name and a gap. The box
// grows with every level of groups inside it.
const GROUP_ROOM = { x: 52, y: 56 }
const LEVEL_ROOM = 26
const MAX_PASSES = 60
// Comparing all pairs would block the page for larger graphs.
const MAX_UNITS = 400

// Loaded on demand, so graphs that bring their own positions or layout do not
// ship the force simulation.
export function createFirstLayout<NodeData, EdgeData>(
  groups: readonly GraphViewGroupSnapshot[] = []
): GraphLayout<NodeData, EdgeData> {
  const open = groups.filter(
    (group) => !group.collapsed && group.visibleNodeKeys.length > 0
  )
  if (open.length === 0) return createInitialLayout<NodeData, EdgeData>()
  const force = createForceLayout<NodeData, EdgeData>({ spacing: 'labels' })
  return {
    name: force.name,
    run: (input) => arrangeGroups(force.run(withHubs(input, open)), open)
  }
}

const hubKey = (id: string) => `\0group:${id}`

/** Pulls the members of a group together through an extra node in its middle. */
function withHubs<N, E>(
  input: LayoutInput<N, E>,
  groups: readonly GraphViewGroupSnapshot[]
): LayoutInput<N, E> {
  const [node] = input.nodes
  if (!node) return input
  const known = new Set(input.nodes.map(({ key }) => key))
  const nodes = [...input.nodes]
  const edges = [...input.edges]
  for (const { id, visibleNodeKeys } of groups) {
    const key = hubKey(id)
    nodes.push({ ...node, id: key, key, position: null })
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

interface Unit {
  /** Levels of groups inside, 0 for a single node. */
  readonly levels: number
  readonly members: LayoutNodePosition[]
  left: number
  right: number
  top: number
  bottom: number
}

/** Drops the extra nodes and moves whole groups until none overlaps another. */
function arrangeGroups(
  result: LayoutResult,
  groups: readonly GraphViewGroupSnapshot[]
): LayoutResult {
  const hubs = new Set(groups.map(({ id }) => hubKey(id)))
  const positions = new Map(
    result.positions.flatMap((item) =>
      hubs.has(item.key)
        ? []
        : [[item.key, { ...item, position: { ...item.position } }] as const]
    )
  )
  const taken = new Set<string>()
  const unit = (
    members: LayoutNodePosition[],
    room: { x: number; y: number },
    levels = 0
  ): Unit => {
    const xs = members.map(({ position }) => position.x)
    const ys = members.map(({ position }) => position.y)
    return {
      levels,
      members,
      left: Math.min(...xs) - room.x,
      right: Math.max(...xs) + room.x,
      top: Math.min(...ys) - room.y,
      bottom: Math.max(...ys) + room.y
    }
  }
  const single = (key: string): Unit[] => {
    const item = positions.get(key)
    if (!item || taken.has(key)) return []
    taken.add(key)
    return [unit([item], NODE_ROOM)]
  }
  const openIds = new Set(groups.map(({ id }) => id))
  const inside = (parent: string | undefined): Unit[] =>
    groups
      .filter(({ parentId }) =>
        parent === undefined
          ? parentId === undefined || !openIds.has(parentId)
          : parentId === parent
      )
      .flatMap((group) => {
        const units = [
          ...inside(group.id),
          ...group.visibleNodeKeys.flatMap(single)
        ]
        separate(units)
        const members = units.flatMap((item) => item.members)
        if (members.length === 0) return []
        const levels = 1 + Math.max(...units.map((item) => item.levels))
        const extra = LEVEL_ROOM * (levels - 1)
        const room = { x: GROUP_ROOM.x + extra, y: GROUP_ROOM.y + extra }
        return [unit(members, room, levels)]
      })
  const units = inside(undefined)
  separate([...units, ...[...positions.keys()].flatMap(single)])

  const placed = [...positions.values()]
  const xs = placed.map(({ position }) => position.x)
  const ys = placed.map(({ position }) => position.y)
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys)
  return {
    ...result,
    positions: placed,
    bounds: placed.length
      ? { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY }
      : null
  }
}

function separate(units: readonly Unit[]): void {
  if (units.length > MAX_UNITS) return
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let moved = false
    for (let i = 0; i < units.length; i += 1)
      for (let j = i + 1; j < units.length; j += 1) {
        const a = units[i]!,
          b = units[j]!
        // Only groups are kept apart. The simulation already spaced the nodes.
        if (a.levels === 0 && b.levels === 0) continue
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (x <= 0.5 || y <= 0.5) continue
        moved = true
        const forward =
          x < y
            ? a.left + a.right <= b.left + b.right
            : a.top + a.bottom <= b.top + b.bottom
        const share = a.members.length / (a.members.length + b.members.length)
        const push = (forward ? 1 : -1) * Math.min(x, y)
        shift(a, x < y, -push * (1 - share))
        shift(b, x < y, push * share)
      }
    if (!moved) return
  }
}

function shift(unit: Unit, horizontal: boolean, by: number): void {
  if (horizontal) {
    unit.left += by
    unit.right += by
  } else {
    unit.top += by
    unit.bottom += by
  }
  for (const { position } of unit.members)
    (position as { x: number; y: number })[horizontal ? 'x' : 'y'] += by
}
