import { createGraphStore } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createInitialLayout,
  createRadialLayout
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import LayoutWorker from '@graphspotlight/layouts/force-worker?worker&inline'
import type { Boxes } from './boxes'
import type { EdgeData, GraphData, NodeData, Options } from './model'

type Layout = GraphLayout<NodeData, EdgeData>
export type Engine = GraphEngine<NodeData, EdgeData>

// Beyond this, the picture shows the structure and not each name.
export const LARGE_NODES = 250

/** Arranges larger graphs in a worker where the notebook allows one. */
function createForce(count: number): Layout {
  if (count <= LARGE_NODES) return createInitialLayout<NodeData, EdgeData>()
  const options = {
    linkDistance: 50,
    chargeStrength: -150,
    collisionRadius: 20,
    // Fewer steps for many nodes, so that the first picture comes sooner.
    iterations:
      count > 3000
        ? Math.max(60, Math.round(480_000 / count))
        : count > 600
          ? 160
          : 240
  }
  return {
    name: 'force',
    async run(input, context) {
      const layout = createBrowserWorkerForceLayout<NodeData, EdgeData>({
        ...options,
        workerFactory: () => new LayoutWorker({ name: 'graphspotlight-layout' })
      })
      try {
        return await layout.run(input, context)
      } catch (error) {
        if (context?.signal?.aborted) throw error
        return createForceLayout<NodeData, EdgeData>(options).run(
          input,
          context
        )
      } finally {
        layout.dispose()
      }
    }
  }
}

export function createLayout(
  { nodes, edges }: GraphData,
  { layout, direction, hasSizes }: Options,
  boxes?: Boxes
): Layout {
  const extra = hasSizes ? 34 : 0
  switch (layout) {
    case 'force':
      return createForce(nodes.length)
    case 'layers': {
      const across = direction === 'LR' || direction === 'RL'
      if (boxes) {
        const { width, height } = boxes
        const texts = edges.some(({ label }) => label)
        return createHierarchicalLayout({
          direction,
          rankSpacing: across
            ? width + (texts ? 96 : 56)
            : height + (texts ? 50 : 36),
          nodeSpacing: across ? height + 22 : width + 26
        })
      }
      return createHierarchicalLayout({
        direction,
        rankSpacing: across ? 160 : 90,
        nodeSpacing: (across ? 64 : 105) + extra
      })
    }
    case 'circle':
      return createCircularLayout({
        radius: Math.max(110, (nodes.length * (60 + extra)) / (2 * Math.PI))
      })
    case 'rings':
      return createRings(nodes, edges, 60 + extra)
    case 'grid':
      return createGridLayout({
        columns: Math.max(1, Math.ceil(Math.sqrt(nodes.length))),
        cellWidth: 140,
        cellHeight: 90 + extra
      })
  }
}

/**
 * The rings sort their nodes by ID. Naming the nodes in the order of a walk
 * from the center puts children next to each other and close to their parent.
 */
function createRings(
  nodes: GraphData['nodes'],
  edges: GraphData['edges'],
  nodeGap: number
): Layout {
  const neighbors = new Map<string, string[]>(nodes.map(({ id }) => [id, []]))
  for (const { source, target } of edges) {
    neighbors.get(source)!.push(target)
    neighbors.get(target)!.push(source)
  }
  const names = new Map<string, string>()
  const walk: string[] = []
  const visit = (id: string | undefined) => {
    if (id === undefined || names.has(id)) return
    names.set(id, String(walk.length).padStart(8, '0'))
    walk.push(id)
  }
  let next = 0
  for (const start of [center(nodes, edges), ...nodes.map(({ id }) => id)]) {
    visit(start)
    for (; next < walk.length; next += 1)
      neighbors.get(walk[next]!)!.forEach(visit)
  }
  return {
    name: 'rings',
    run() {
      const renamed = createGraphStore({
        nodes: walk.map((id) => ({ id: names.get(id)! })),
        edges: edges.map(({ id, source, target }) => ({
          id,
          source: names.get(source)!,
          target: names.get(target)!
        }))
      }).snapshot()
      const result = createRadialLayout({
        ringGap: 120,
        nodeGap,
        ...(walk.length > 0 ? { rootId: names.get(walk[0]!)! } : {})
      }).run(renamed)
      return {
        ...result,
        positions: result.positions.map((entry) => {
          const id = walk[Number(entry.key)]!
          return { ...entry, id, key: id }
        })
      }
    }
  }
}

/** The only root of a tree, otherwise the node with the most connections. */
function center(
  nodes: GraphData['nodes'],
  edges: GraphData['edges']
): string | undefined {
  const counts = new Map<string, number>()
  const targets = new Set<string>()
  for (const { source, target, directed } of edges) {
    counts.set(source, (counts.get(source) ?? 0) + 1)
    counts.set(target, (counts.get(target) ?? 0) + 1)
    if (directed) targets.add(target)
    else targets.add(source).add(target)
  }
  const roots = nodes.filter(({ id }) => counts.has(id) && !targets.has(id))
  if (roots.length === 1) return roots[0]!.id
  let best = nodes[0]?.id
  for (const { id } of nodes)
    if ((counts.get(id) ?? 0) > (counts.get(best!) ?? 0)) best = id
  return best
}
