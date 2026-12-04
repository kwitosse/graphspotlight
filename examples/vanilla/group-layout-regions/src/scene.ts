import {
  getSourceNodeSize,
  snapshotToRawGraph,
  type GraphBounds,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngine,
  type GraphViewGroup,
  type LocalGroupLayoutPolicy
} from '@graphspotlight/engine'
import {
  createForceLayout,
  createHierarchicalLayout,
  type GraphLayout,
  type LayoutNodePosition
} from '@graphspotlight/layouts'
import fixture from './fixture.json'

export type LayoutMode = 'force' | 'hierarchical'
export type Box = LocalGroupLayoutPolicy['bounds']
const memberId = (group: string, index: number) => `${group}-${index + 1}`
const lanes = fixture.lanes
const directMembers = lanes.map((lane) =>
  lane.nodes.map((_, index) => memberId(lane.id, index))
)

const interleaved = lanes[0].nodes.flatMap((_, rank) =>
  lanes.map(({ id }) => memberId(id, rank))
)
export const graph: RawGraph = {
  nodes: lanes.flatMap((lane) =>
    lane.nodes.map((label, index) => ({
      id: memberId(lane.id, index),
      label,
      attributes: { 'graphora:nodeSize': fixture.card }
    }))
  ),
  edges: [
    ...directMembers.flatMap((members) =>
      members
        .slice(1)
        .map((target, index) => ({ source: members[index], target }))
    ),
    ...interleaved
      .slice(1)
      .map((target, index) => ({ source: interleaved[index], target }))
  ].map((edge, index) => ({ ...edge, id: `link-${index + 1}`, directed: true }))
}

export function groupScene(nested: boolean) {
  const groups: GraphViewGroup[] = lanes.map(({ id, label }, index) => ({
    id,
    label,
    nodeIds:
      nested && index === 0
        ? directMembers[index].slice(0, 2)
        : directMembers[index]
  }))
  if (nested)
    groups.push({
      id: 'routing-relays',
      parentId: 'routing',
      label: 'Routing relays',
      nodeIds: directMembers[0].slice(2)
    })
  const regions: LocalGroupLayoutPolicy[] = lanes.map(({ id }, index) => {
    const minX = -565 + index * 385
    return {
      groupId: id,
      bounds: { minX, maxX: minX + 360, minY: -230, maxY: 230 }
    }
  })
  if (nested)
    regions.push({
      groupId: 'routing-relays',
      bounds: { minX: -527, maxX: -243, minY: 0, maxY: 190 }
    })
  return {
    groups,
    regions,
    framePadding: (id: string) => (nested && id === 'routing' ? 40 : 32)
  }
}

export function contains(parent: Box, child: Box): boolean {
  const tolerance = 1e-6
  return (
    child.minX >= parent.minX - tolerance &&
    child.maxX <= parent.maxX + tolerance &&
    child.minY >= parent.minY - tolerance &&
    child.maxY <= parent.maxY + tolerance
  )
}

export function overlap(a: Box, b: Box): boolean {
  return (
    Math.min(a.maxX, b.maxX) > Math.max(a.minX, b.minX) &&
    Math.min(a.maxY, b.maxY) > Math.max(a.minY, b.minY)
  )
}

export type GroupScene = ReturnType<typeof groupScene>

function validateRegions(scenario: GroupScene) {
  const groups = new Map(scenario.groups.map((group) => [group.id, group]))
  const boundsByGroup = new Map<string, Box>()
  if (
    groups.size !== scenario.groups.length ||
    scenario.groups.some(({ id }) => id.trim() === '')
  )
    throw new Error('Group IDs must be unique and nonempty.')
  for (const { groupId, bounds } of scenario.regions) {
    const { minX, minY, maxX, maxY } = bounds
    if (
      !groups.has(groupId) ||
      boundsByGroup.has(groupId) ||
      ![minX, minY, maxX, maxY].every(Number.isFinite) ||
      !Number.isFinite(maxX - minX) ||
      !Number.isFinite(maxY - minY) ||
      minX >= maxX ||
      minY >= maxY
    )
      throw new Error(`Invalid or duplicate region for ${groupId}.`)
    boundsByGroup.set(groupId, bounds)
  }
  const memberships = new Set<string>()
  const siblings = new Map<string | undefined, Box[]>()
  for (const { id, parentId, nodeIds } of scenario.groups) {
    const bounds = boundsByGroup.get(id)
    if (!bounds) throw new Error(`Missing region for ${id}.`)
    if (parentId !== undefined) {
      const parent = boundsByGroup.get(parentId)
      if (!parent) throw new Error(`Unknown parent for ${id}.`)
      if (
        bounds.minX < parent.minX ||
        bounds.maxX > parent.maxX ||
        bounds.minY < parent.minY ||
        bounds.maxY > parent.maxY
      )
        throw new Error(`Region ${id} extends outside its parent.`)
    }
    const ancestors = new Set([id])
    for (let ancestor = parentId; ancestor !== undefined;) {
      if (ancestors.has(ancestor))
        throw new Error(`Invalid parent chain for ${id}.`)
      ancestors.add(ancestor)
      ancestor = groups.get(ancestor)?.parentId
    }
    for (const member of nodeIds ?? []) {
      if (memberships.has(String(member)))
        throw new Error(`Node ${member} has multiple direct groups.`)
      memberships.add(String(member))
    }
    const peers = siblings.get(parentId) ?? []
    if (peers.some((peer) => overlap(peer, bounds)))
      throw new Error(`Sibling regions overlap at ${id}.`)
    peers.push(bounds)
    siblings.set(parentId, peers)
  }
  return boundsByGroup
}

/** The existing expanded view supplies geometry until the candidate has passed. */
export async function applyGroupScene(
  engine: GraphEngine,
  mode: LayoutMode,
  scenario: GroupScene,
  useRegions: boolean
) {
  const layout = makeLayout(mode, scenario, useRegions)
  const grouping = { groups: scenario.groups }
  const source = engine.snapshot()
  const nodeKeys = new Set(source.nodes.map(({ key }) => key))
  for (const group of grouping.groups) {
    for (const id of group.nodeIds ?? []) {
      if (typeof id === 'number' && !Number.isFinite(id))
        throw new Error(`Invalid group member ID in ${group.id}.`)
      if (!nodeKeys.has(String(id)))
        throw new Error(`Unknown group member ${id} in ${group.id}.`)
    }
  }

  // The example owns a flat source graph and an expanded group-only view.
  // Reuse the Engine's grouping rules in a disposable store before starting
  // work on the live engine, including the source-identity collision check.
  const probe = createGraphEngine({ graph: snapshotToRawGraph(source) })
  try {
    const preview = probe.setViewGroups(grouping)
    if (!preview.ok) throw preview.error
  } finally {
    probe.destroy()
  }

  const result = await engine.startLayout(layout, {
    measureNodes: {},
    fitToView: { padding: 65 }
  }).finished
  const view = engine.setViewGroups(grouping)
  if (!view.ok) throw view.error
  return result
}

function envelope(boxes: readonly Box[]): GraphBounds {
  const minX = Math.min(...boxes.map((box) => box.minX))
  const minY = Math.min(...boxes.map((box) => box.minY))
  const maxX = Math.max(...boxes.map((box) => box.maxX))
  const maxY = Math.max(...boxes.map((box) => box.maxY))
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

export function frameBody(node: {
  position: { x: number; y: number }
  size: { width: number; height: number }
}): Box {
  const {
    position: { x, y },
    size: { width, height }
  } = node
  return {
    minX: x - width / 2,
    maxX: x + width / 2,
    minY: y - height / 2,
    maxY: y + height / 2
  }
}

export function makeLayout(
  mode: LayoutMode,
  scenario: ReturnType<typeof groupScene>,
  useRegions: boolean
): GraphLayout {
  const regions = validateRegions(scenario)
  const layout =
    mode === 'force'
      ? createForceLayout({
          iterations: 190,
          seed: 17,
          collisionRadius: 46,
          linkDistance: 92
        })
      : createHierarchicalLayout({
          direction: 'TB',
          rankSpacing: 37,
          nodeSpacing: 35
        })
  return {
    name: useRegions ? mode + '-in-group-regions' : mode + '-whole-graph',
    capabilities: {
      nodeGeometry: useRegions
        ? 'optional'
        : (layout.capabilities?.nodeGeometry ?? 'ignored')
    },
    run(snapshot, context) {
      // Both modes start from the same fixture whenever the user compares them.
      const seeded = {
        ...snapshot,
        nodes: snapshot.nodes.map((node) => ({ ...node, position: null }))
      }
      if (!useRegions) return layout.run(seeded, context)
      const sizes = new Map(
        context?.geometry?.nodes.map((node) => [node.key, node.size])
      )
      const positions: LayoutNodePosition[] = []
      for (const group of scenario.groups) {
        const region = regions.get(group.id)!
        const ids = new Set(group.nodeIds?.map(String))
        const nodes = seeded.nodes.filter((node) => ids.has(node.key))
        const edges = seeded.edges.filter(
          (edge) => ids.has(edge.sourceKey) && ids.has(edge.targetKey)
        )
        const geometry = context?.geometry
        const local = layout.run(
          { ...seeded, nodes, edges },
          geometry && {
            geometry: {
              ...geometry,
              nodes: geometry.nodes.filter((node) => ids.has(node.key)),
              labels: []
            }
          }
        )
        const bodies = local.positions.map((item) => {
          const node = nodes.find((candidate) => candidate.key === item.key)!
          const size = sizes.get(node.key) ?? getSourceNodeSize(node.attributes)
          if (!size) throw new Error(`Missing geometry for ${node.id}.`)
          return frameBody({ position: item.position, size })
        })
        const box = envelope(bodies)
        const padding = scenario.framePadding(group.id)
        const slot = {
          minX: region.minX + padding,
          maxX: region.maxX - padding,
          minY: region.minY + padding,
          maxY: region.maxY - padding
        }
        if (
          scenario.groups.some((candidate) => candidate.parentId === group.id)
        )
          slot.maxY = -45 // Reserve the lower part of this fixture's Routing region for its nested group.
        const x = (slot.minX + slot.maxX - box.minX - box.maxX) / 2
        const y = (slot.minY + slot.maxY - box.minY - box.maxY) / 2
        if (
          !bodies.every((body) =>
            contains(slot, {
              minX: body.minX + x,
              minY: body.minY + y,
              maxX: body.maxX + x,
              maxY: body.maxY + y
            })
          )
        )
          throw new Error(`The layout exceeds the region for ${group.label}.`)
        positions.push(
          ...local.positions.map((node) => ({
            ...node,
            position: { x: node.position.x + x, y: node.position.y + y }
          }))
        )
      }
      if (positions.length !== snapshot.nodes.length)
        throw new Error('Every fixture member needs a region.')
      return {
        positions,
        bounds: envelope(scenario.regions.map(({ bounds }) => bounds)),
        ...(context?.geometry
          ? { provenance: context.geometry.provenance }
          : {})
      }
    }
  }
}
