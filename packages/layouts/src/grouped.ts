import {
  getSourceNodeSize,
  type GraphEdge,
  type GraphNode
} from '@graphspotlight/core'

import { createLayoutAbortError } from './abort-error.js'
import { createGroupTree, type GroupBranch } from './hierarchical-groups.js'
import { applyMeasuredNoOverlap } from './no-overlap.js'
import type {
  GraphLayout,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutNodePosition,
  LayoutPadding,
  LayoutResult,
  LayoutRunContext,
  LayoutSize
} from './types.js'
import { runLayout } from './types.js'
import { boundsFromGeometryBoxes, freezeLayoutResult } from './utils.js'

export interface GroupedLayoutOptions<NodeData = unknown, EdgeData = unknown> {
  /**
   * Arranges the groups and the nodes that are in none. It sees each open group
   * as one large node.
   */
  readonly layout: GraphLayout<NodeData, EdgeData>
  /** Arranges the nodes inside a group. Defaults to `layout`. */
  readonly inside?: GraphLayout<NodeData, EdgeData>
}

const NO_ROOM: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }
const DEFAULT_SIZE: LayoutSize = { width: 40, height: 40 }

/** An arranged group. Its places are relative to the middle of its box. */
interface ArrangedGroup {
  readonly size: LayoutSize
  readonly places: readonly LayoutNodePosition[]
}

/**
 * Keeps open groups together in any layout. It arranges every group on its own,
 * from the inside out, and then places its box like a single node. Without open
 * groups, `layout` arranges the whole graph as usual.
 *
 * It returns positions only. Routes of the layouts are left out, and so are the
 * areas of layouts with `getRegions()`.
 */
export function createGroupedLayout<NodeData = unknown, EdgeData = unknown>(
  options: GroupedLayoutOptions<NodeData, EdgeData>
): GraphLayout<NodeData, EdgeData> {
  const { layout, inside = layout } = options
  const parts = [layout, inside]
  const keys = parts.map(({ configurationKey }) => configurationKey)
  return {
    name: 'grouped',
    capabilities: Object.freeze({
      abortSignal: true,
      nodeGeometry: 'optional',
      groups: true,
      ...(parts.some(({ capabilities }) => capabilities?.labelRoom) && {
        labelRoom: true
      }),
      measuresNodes: true
    }),
    ...(keys.every((key) => key !== undefined) && {
      configurationKey: JSON.stringify(
        parts.map(({ name }, index) => [name, keys[index]])
      )
    }),
    async run(input, context = {}) {
      const geometry = context.geometry ?? defaultGeometry(input)
      const tree = createGroupTree(context.groups, input.nodes) ?? {
        id: '',
        padding: NO_ROOM,
        groups: [],
        nodeKeys: input.nodes.map(({ key }) => key)
      }
      const { places } = await arrange(tree, true)
      const sizes = new Map(geometry.nodes.map((node) => [node.key, node]))
      return freezeLayoutResult(
        places,
        boundsFromGeometryBoxes(
          places.map(({ key, position }) => {
            const { size, padding } = sizes.get(key)!
            return { key, position, size, padding }
          })
        ),
        context.geometry?.provenance
      )

      async function arrange(
        branch: GroupBranch,
        isOutermost: boolean
      ): Promise<ArrangedGroup> {
        const groups = new Map<string, ArrangedGroup>()
        /** The node of this level that stands for each node. */
        const owners = new Map(branch.nodeKeys.map((key) => [key, key]))
        for (const child of branch.groups) {
          const group = await arrange(child, false)
          const key = groupKey(child.id)
          groups.set(key, group)
          for (const place of group.places) owners.set(place.key, key)
        }
        const level = levelInput(input, owners, groups)
        const levelGeometry = {
          ...geometry,
          nodes: [
            ...geometry.nodes.filter(({ key }) => owners.get(key) === key),
            ...[...groups].map(([key, { size }]): LayoutNodeGeometry => ({
              id: key,
              key,
              size,
              padding: NO_ROOM
            }))
          ],
          labels: []
        }
        const chosen = isOutermost ? layout : inside
        const result = await runLevel(chosen, level, levelGeometry, owners)
        const separated =
          groups.size === 0
            ? result
            : applyMeasuredNoOverlap(level, result, levelGeometry).result
        const found = new Map(
          separated.positions.map(({ key, position }) => [key, position])
        )
        const placed = level.nodes.map((node) => {
          const position = found.get(node.key) ?? node.position
          if (!position)
            throw new Error(
              `Layout ${JSON.stringify(chosen.name)} returned no position for ${JSON.stringify(node.id)}.`
            )
          return { node, position }
        })
        const places = placed.flatMap(({ node, position }) => {
          const group = groups.get(node.key)
          if (!group) return [{ id: node.id, key: node.key, position }]
          return group.places.map(({ id, key, position: { x, y } }) => ({
            id,
            key,
            position: { x: position.x + x, y: position.y + y }
          }))
        })
        if (isOutermost) return { size: DEFAULT_SIZE, places }
        return boxAround(places, geometry, branch.padding)
      }

      async function runLevel(
        chosen: GraphLayout<NodeData, EdgeData>,
        level: LayoutInput<NodeData, EdgeData>,
        levelGeometry: LayoutGeometrySnapshot,
        owners: ReadonlyMap<string, string>
      ): Promise<LayoutResult> {
        const { signal, closedGroups, labelSizes } = context
        const { capabilities } = chosen
        const isShown = (key: string) => owners.get(key) === key
        const shownEdges = new Set(level.edges.map(({ key }) => key))
        const levelContext: LayoutRunContext = {
          ...((capabilities?.nodeGeometry ?? 'ignored') !== 'ignored' && {
            geometry: levelGeometry
          }),
          ...(capabilities?.labelRoom &&
            labelSizes && {
              labelSizes: labelSizes.filter(({ ownerType, ownerKey }) =>
                ownerType === 'node'
                  ? isShown(ownerKey)
                  : shownEdges.has(ownerKey)
              )
            }),
          ...(closedGroups && {
            closedGroups: closedGroups
              .filter(({ nodeKey }) => isShown(nodeKey))
              .map((group) => ({ ...group, parentId: undefined }))
          }),
          output: { edgeRoutes: 'ignore', labelPlacements: 'ignore' },
          ...(signal && capabilities?.abortSignal && { signal })
        }
        const result = await runLayout(chosen, level, levelContext)
        if (signal?.aborted)
          throw createLayoutAbortError('Layout was cancelled.', 'cancelled')
        return result
      }
    }
  }
}

const groupKey = (id: string) =>
  JSON.stringify(['graphora', 'layout-group', id])

/** The graph of one level: its own nodes, and one node for every group in it. */
function levelInput<NodeData, EdgeData>(
  input: LayoutInput<NodeData, EdgeData>,
  owners: ReadonlyMap<string, string>,
  groups: ReadonlyMap<string, ArrangedGroup>
): LayoutInput<NodeData, EdgeData> {
  const own = input.nodes.filter(({ key }) => owners.get(key) === key)
  const nodes: GraphNode<NodeData>[] = [...own, ...groups.keys()].map(
    (node, index) =>
      typeof node === 'string'
        ? {
            id: node,
            key: node,
            attributes: {},
            position: null,
            needsLayout: true,
            index
          }
        : { ...(node as GraphNode<NodeData>), index }
  )
  const ids = new Map(nodes.map(({ key, id }) => [key, id]))
  const edges: GraphEdge<EdgeData>[] = []
  const links = new Set<string>()
  for (const edge of input.edges as readonly GraphEdge<EdgeData>[]) {
    const sourceKey = owners.get(edge.sourceKey)
    const targetKey = owners.get(edge.targetKey)
    if (sourceKey === undefined || targetKey === undefined) continue
    if (sourceKey !== edge.sourceKey || targetKey !== edge.targetKey) {
      // Many edges to one group count once, so it is not pulled harder.
      const link = JSON.stringify([sourceKey, targetKey])
      if (sourceKey === targetKey || links.has(link)) continue
      links.add(link)
    }
    edges.push({
      ...edge,
      source: ids.get(sourceKey)!,
      target: ids.get(targetKey)!,
      sourceKey,
      targetKey,
      index: edges.length
    })
  }
  return { ...input, nodes, edges, bounds: null } as LayoutInput<
    NodeData,
    EdgeData
  >
}

function boxAround(
  places: readonly LayoutNodePosition[],
  geometry: LayoutGeometrySnapshot,
  padding: LayoutPadding
): ArrangedGroup {
  const sizes = new Map(geometry.nodes.map(({ key, size }) => [key, size]))
  const bounds = boundsFromGeometryBoxes(
    places.map(({ key, position }) => ({
      key,
      position,
      size: sizes.get(key)!,
      padding: NO_ROOM
    }))
  )!
  const left = bounds.minX - padding.left
  const right = bounds.maxX + padding.right
  const top = bounds.minY - padding.top
  const bottom = bounds.maxY + padding.bottom
  return {
    size: { width: right - left, height: bottom - top },
    places: places.map(({ id, key, position }) => ({
      id,
      key,
      position: {
        x: position.x - (left + right) / 2,
        y: position.y - (top + bottom) / 2
      }
    }))
  }
}

/** Sizes for a run without an engine. */
function defaultGeometry(input: LayoutInput): LayoutGeometrySnapshot {
  return {
    units: 'world',
    provenance: {
      graphVersion: input.version,
      ...(input.view && { view: input.view }),
      styleRevision: 0,
      metricsRevision: 0
    },
    nodes: input.nodes.map((node) => ({
      id: node.id,
      key: node.key,
      size: getSourceNodeSize(node.attributes) ?? DEFAULT_SIZE,
      padding: NO_ROOM
    })),
    labels: []
  }
}
