import type { GraphId, Point } from '@graphspotlight/core'
import type {
  GraphLayout,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { compactTreeCenters } from './tree-contours.js'
import {
  STRUCTURAL_CLEARANCE,
  compareKeys,
  finishStructural,
  normalizeStructuralOptions,
  prepareStructuralGraph,
  structuralGap,
  structuralPoint,
  type StructuralArc,
  type StructuralLayoutOptions,
  type StructuralOptions
} from './structural.js'

export type TreeLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'
export type TreeTraversal = 'outgoing' | 'incoming' | 'undirected'
export interface TreeLayoutOptions extends StructuralLayoutOptions {
  readonly mode?: 'strict' | 'spanning'
  readonly traversal?: TreeTraversal
  readonly rootIds?: readonly GraphId[]
  readonly direction?: TreeLayoutDirection
  readonly levelGap?: number
  /** Pack measured sibling contours by rank in strict forests. Defaults to whole-subtree intervals. */
  readonly subtreePacking?: 'interval' | 'compact'
}
export interface TreeComponentDiagnostic {
  readonly nodeKeys: readonly string[]
  readonly rootKeys: readonly string[]
  readonly levels: readonly {
    readonly depth: number
    readonly nodeKeys: readonly string[]
  }[]
}
export interface TreeLayoutDiagnostics {
  readonly mode: 'strict' | 'spanning'
  readonly traversal: TreeTraversal
  readonly direction: TreeLayoutDirection
  readonly rootKeys: readonly string[]
  readonly treeEdgeKeys: readonly string[]
  readonly referenceEdgeKeys: readonly string[]
  readonly components: readonly TreeComponentDiagnostic[]
  readonly fixedNodeKeys: readonly string[]
  readonly pointNodeKeys: readonly string[]
}
function span(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 2_000_000_000)
    throw new RangeError('Tree interval exceeds finite representable geometry.')
  return value
}

/** Iterative measured subtree intervals; reference edges stay in the source graph. */
export class TreeLayout<N = unknown, E = unknown> implements GraphLayout<N, E> {
  readonly name = 'tree'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'optional' as const,
    edgeRoutes: false,
    labelPlacements: false
  })
  private readonly common: StructuralOptions
  private readonly mode: 'strict' | 'spanning'
  private readonly traversal: TreeTraversal
  private readonly rootIds: readonly GraphId[]
  private readonly direction: TreeLayoutDirection
  private readonly levelGap: number
  private readonly subtreePacking: NonNullable<
    TreeLayoutOptions['subtreePacking']
  >
  private diagnostics: TreeLayoutDiagnostics | null = null
  constructor(options: TreeLayoutOptions = {}) {
    this.common = normalizeStructuralOptions(options)
    this.mode = options.mode ?? 'strict'
    this.traversal = options.traversal ?? 'outgoing'
    this.direction = options.direction ?? 'TB'
    this.levelGap = structuralGap(options.levelGap ?? 64, 'Tree level gap')
    this.subtreePacking = options.subtreePacking ?? 'interval'
    if (this.subtreePacking !== 'interval' && this.subtreePacking !== 'compact')
      throw new TypeError(
        'Tree subtreePacking must be "interval" or "compact".'
      )
    if (this.subtreePacking === 'compact' && this.mode !== 'strict')
      throw new TypeError('Compact subtree packing requires strict tree mode.')
    const roots = options.rootIds ?? []
    if (
      !['strict', 'spanning'].includes(this.mode) ||
      !['outgoing', 'incoming', 'undirected'].includes(this.traversal) ||
      !['TB', 'BT', 'LR', 'RL'].includes(this.direction)
    )
      throw new TypeError('Invalid tree mode, traversal or direction.')
    if (
      !Array.isArray(roots) ||
      roots.length > 20000 ||
      roots.some(
        (id) =>
          (typeof id !== 'string' && typeof id !== 'number') ||
          (typeof id === 'number' && !Number.isFinite(id))
      )
    )
      throw new TypeError(
        'Tree root IDs must be a bounded array of finite numbers or strings.'
      )
    this.rootIds = Object.freeze([
      ...new Map(roots.map((id) => [String(id), id])).values()
    ])
  }
  get configurationKey(): string {
    return JSON.stringify([
      this.common,
      this.mode,
      this.traversal,
      this.rootIds,
      this.direction,
      this.levelGap,
      this.subtreePacking
    ])
  }

  getDiagnostics(): TreeLayoutDiagnostics | null {
    return this.diagnostics
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    const compact = this.subtreePacking === 'compact'
    const graph = prepareStructuralGraph(
      snapshot,
      context,
      this.common,
      compact ? 1 : undefined
    )
    const keyById = new Map(
      graph.nodes.map((node) => [String(node.source.id), node.source.key])
    )
    const explicit = this.rootIds.map((id) => {
      const key = keyById.get(String(id))
      if (key === undefined)
        throw new Error(`Tree root ${String(id)} is not in the active graph.`)
      return key
    })
    const adjacency = new Map(
        graph.nodes.map((node) => [node.source.key, [] as StructuralArc[]])
      ),
      parents = new Map(graph.nodes.map((node) => [node.source.key, 0]))
    const componentOf = new Map<string, number>()
    graph.components.forEach((component, index) => {
      for (const key of component) componentOf.set(key, index)
    })
    for (const edge of [...snapshot.edges].sort((a, b) =>
      compareKeys(a.key, b.key)
    )) {
      if (this.traversal !== 'undirected' && !edge.directed)
        throw new Error(
          'Directed tree traversal rejects undirected or mixed edges; choose undirected traversal explicitly.'
        )
      if (this.mode === 'strict' && edge.sourceKey === edge.targetKey)
        throw new Error(`Strict tree rejects self-loop ${edge.key}.`)
      const source =
          this.traversal === 'incoming' ? edge.targetKey : edge.sourceKey,
        target = this.traversal === 'incoming' ? edge.sourceKey : edge.targetKey
      adjacency.get(source)!.push({ nodeKey: target, edgeKey: edge.key })
      parents.set(target, parents.get(target)! + 1)
      if (this.traversal === 'undirected' && source !== target)
        adjacency.get(target)!.push({ nodeKey: source, edgeKey: edge.key })
      if (
        this.mode === 'strict' &&
        this.traversal !== 'undirected' &&
        parents.get(target)! > 1
      )
        throw new Error(
          `Strict tree rejects multiple parents or parallel structural edges at ${target} (${edge.key}).`
        )
    }
    for (const arcs of adjacency.values())
      arcs.sort(
        (a, b) =>
          compareKeys(a.nodeKey, b.nodeKey) || compareKeys(a.edgeKey, b.edgeKey)
      )
    if (this.mode === 'strict' && this.traversal !== 'undirected')
      for (const key of explicit)
        if (parents.get(key)! > 0)
          throw new Error(`Strict directed root ${key} has an existing parent.`)
    const seen = new Set<string>(),
      roots: string[] = [],
      queue: string[] = [],
      depth = new Map<string, number>(),
      children = new Map(
        graph.nodes.map((node) => [node.source.key, [] as string[]])
      ),
      treeEdges = new Set<string>()
    const addRoot = (key: string) => {
      if (seen.has(key)) return
      seen.add(key)
      roots.push(key)
      queue.push(key)
      depth.set(key, 0)
    }
    if (this.mode === 'strict' && this.traversal === 'undirected') {
      const specified = new Map<number, string>()
      for (const key of explicit) {
        const component = componentOf.get(key)!
        if (specified.has(component))
          throw new Error(
            'Strict undirected forest accepts at most one explicit root per component.'
          )
        specified.set(component, key)
        addRoot(key)
      }
      graph.components.forEach((component, index) => {
        if (!specified.has(index)) addRoot(component[0])
      })
    } else {
      for (const key of explicit) addRoot(key)
      if (this.traversal !== 'undirected')
        for (const node of graph.nodes)
          if (parents.get(node.source.key) === 0) addRoot(node.source.key)
    }
    let cursor = 0
    const traverse = () => {
      while (cursor < queue.length) {
        const key = queue[cursor++]
        for (const arc of adjacency.get(key)!) {
          if (!seen.has(arc.nodeKey)) {
            seen.add(arc.nodeKey)
            queue.push(arc.nodeKey)
            depth.set(arc.nodeKey, depth.get(key)! + 1)
            children.get(key)!.push(arc.nodeKey)
            treeEdges.add(arc.edgeKey)
          } else if (
            this.mode === 'strict' &&
            this.traversal === 'undirected' &&
            !treeEdges.has(arc.edgeKey)
          )
            throw new Error(
              `Strict undirected tree rejects cycle or parallel edge ${arc.edgeKey}.`
            )
        }
      }
    }
    traverse()
    if (this.mode === 'strict' && seen.size !== graph.nodes.length)
      throw new Error(
        'Strict directed tree rejects a cycle with no valid root.'
      )
    if (this.mode === 'spanning')
      for (const node of graph.nodes)
        if (!seen.has(node.source.key)) {
          addRoot(node.source.key)
          traverse()
        }
    const references = snapshot.edges
      .map((edge) => edge.key)
      .filter((key) => !treeEdges.has(key))
      .sort(compareKeys)
    if (this.mode === 'strict' && references.length)
      throw new Error('Strict tree contains non-tree structural edges.')
    const horizontal = this.direction === 'LR' || this.direction === 'RL',
      gap = this.common.nodeGap + STRUCTURAL_CLEARANCE
    const widthOf = (g: LayoutNodeGeometry) =>
      graph.reservedWidths?.get(g.key) ??
      g.size.width + g.padding.left + g.padding.right
    const crossSpan = (key: string) => {
      const g = graph.byKey.get(key)!.geometry
      return horizontal
        ? g.size.height + g.padding.top + g.padding.bottom
        : widthOf(g)
    }
    const primarySpan = (key: string) => {
      const g = graph.byKey.get(key)!.geometry
      return horizontal
        ? widthOf(g)
        : g.size.height + g.padding.top + g.padding.bottom
    }
    const widths = new Map<string, number>(),
      childWidths = new Map<string, number>()
    const compactCenters = compact
      ? compactTreeCenters(queue, roots, children, crossSpan, gap)
      : null
    if (!compactCenters) {
      for (let index = queue.length - 1; index >= 0; index--) {
        const key = queue[index],
          descendants = children.get(key)!
        let total = 0
        for (const child of descendants)
          total = span(total + widths.get(child)!)
        if (descendants.length > 1)
          total = span(total + (descendants.length - 1) * gap)
        childWidths.set(key, total)
        widths.set(key, span(Math.max(crossSpan(key), total)))
      }
    }
    const rootsByComponent = new Map<number, string[]>()
    for (const root of roots) {
      const index = componentOf.get(root)!,
        group = rootsByComponent.get(index) ?? []
      group.push(root)
      rootsByComponent.set(index, group)
    }
    const positions = new Map<string, Point>(),
      components: TreeComponentDiagnostic[] = []
    const world = (cross: number, primary: number, key: string): Point => {
      const g = graph.byKey.get(key)!.geometry
      const x = horizontal
          ? this.direction === 'RL'
            ? -primary
            : primary
          : cross,
        y = horizontal ? cross : this.direction === 'BT' ? -primary : primary
      return {
        x: x + (g.padding.left - g.padding.right) / 2,
        y: y + (g.padding.top - g.padding.bottom) / 2
      }
    }
    graph.components.forEach((component, componentIndex) => {
      const componentRoots = rootsByComponent.get(componentIndex)!,
        levels = new Map<number, string[]>(),
        maxPrimary = new Map<number, number>()
      for (const key of component) {
        const d = depth.get(key)!,
          level = levels.get(d) ?? []
        level.push(key)
        levels.set(d, level)
        maxPrimary.set(d, Math.max(maxPrimary.get(d) ?? 0, primarySpan(key)))
      }
      const rank = new Map<number, number>()
      let previousDepth: number | undefined,
        previous = 0
      for (const d of [...levels.keys()].sort((a, b) => a - b)) {
        const center =
          previousDepth === undefined
            ? 0
            : span(
                previous +
                  maxPrimary.get(previousDepth)! / 2 +
                  maxPrimary.get(d)! / 2 +
                  this.levelGap +
                  STRUCTURAL_CLEARANCE
              )
        rank.set(d, center)
        previous = center
        previousDepth = d
      }
      const root = componentRoots[0]
      const anchor = world(compactCenters ? 0 : widths.get(root)! / 2, 0, root)
      const place = (key: string, cross: number) => {
        const p = world(cross, rank.get(depth.get(key)!)!, key)
        positions.set(
          key,
          structuralPoint(
            this.common.origin.x + p.x - anchor.x,
            this.common.origin.y + p.y - anchor.y
          )
        )
      }
      if (compactCenters) {
        for (const key of component) place(key, compactCenters.get(key)!)
      } else {
        const pending: Array<{ key: string; left: number }> = []
        let left = 0
        for (const [index, rootKey] of componentRoots.entries()) {
          pending.push({ key: rootKey, left })
          left = span(
            left +
              widths.get(rootKey)! +
              (index + 1 < componentRoots.length ? gap : 0)
          )
        }
        for (let index = 0; index < pending.length; index++) {
          const { key, left: subtreeLeft } = pending[index],
            width = widths.get(key)!
          place(key, subtreeLeft + width / 2)
          let childLeft = subtreeLeft + (width - childWidths.get(key)!) / 2
          for (const child of children.get(key)!) {
            pending.push({ key: child, left: childLeft })
            childLeft += widths.get(child)! + gap
          }
        }
      }
      components.push(
        Object.freeze({
          nodeKeys: Object.freeze([...component]),
          rootKeys: Object.freeze([...componentRoots]),
          levels: Object.freeze(
            [...levels]
              .sort(([a], [b]) => a - b)
              .map(([d, keys]) =>
                Object.freeze({ depth: d, nodeKeys: Object.freeze(keys) })
              )
          )
        })
      )
    })
    const finished = finishStructural(graph, positions, roots[0])
    this.diagnostics = Object.freeze({
      mode: this.mode,
      traversal: this.traversal,
      direction: this.direction,
      rootKeys: Object.freeze(roots),
      treeEdgeKeys: Object.freeze([...treeEdges].sort(compareKeys)),
      referenceEdgeKeys: Object.freeze(references),
      components: Object.freeze(components),
      fixedNodeKeys: finished.fixedNodeKeys,
      pointNodeKeys: graph.pointNodeKeys
    })
    return finished.result
  }
}

/**
 * Creates a layout for trees and forests. `mode: 'strict'` rejects graphs that
 * are not trees, `'spanning'` arranges them along a spanning tree.
 */
export function createTreeLayout<N = unknown, E = unknown>(
  options: TreeLayoutOptions = {}
): TreeLayout<N, E> {
  return new TreeLayout<N, E>(options)
}
