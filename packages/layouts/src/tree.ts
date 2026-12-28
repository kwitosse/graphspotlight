import {
  compareSiblings,
  normalizeSiblingOrder,
  type SiblingOrder
} from './sibling-order.js'
import type { GraphId, Point } from '@graphspotlight/core'
import {
  normalizeHierarchyOptions,
  resolveHierarchy,
  type ResolvedHierarchyOptions,
  type TreeTraversal
} from './hierarchy.js'
import type {
  GraphLayout,
  LayoutCapabilities,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutNodeGeometry,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { compactTreeCenters, span } from './tree-contours.js'
import {
  hasBlockedTreeEdge,
  placeStack,
  routeTreeEdges,
  stackLeaves,
  type LeafStack,
  type TreeElbow
} from './tree-stacks.js'
import {
  STRUCTURAL_CLEARANCE,
  compareKeys,
  finishStructural,
  normalizeStructuralOptions,
  prepareStructuralGraph,
  structuralGap,
  structuralPoint,
  type StructuralLayoutOptions,
  type StructuralOptions
} from './structural.js'

const NAME_GAP = 12
/** One very long name must not stretch the whole tree. */
const MAX_NAME_WIDTH = 320

export type TreeLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'
export type { TreeTraversal }
export interface TreeLayoutOptions extends StructuralLayoutOptions {
  readonly mode?: 'strict' | 'spanning'
  readonly traversal?: TreeTraversal
  readonly rootIds?: readonly GraphId[]
  readonly direction?: TreeLayoutDirection
  readonly levelGap?: number
  /**
   * `'id'` (default) sorts nodes with the same parent by ID, and `p6` stands
   * before `p10`. `'data'` takes the order of `nodes` in the graph.
   */
  readonly siblingOrder?: SiblingOrder
  /** Pack measured sibling contours by rank in strict forests. Defaults to whole-subtree intervals. */
  readonly subtreePacking?: 'interval' | 'compact'
  /**
   * Where the childless nodes of a parent go when there are at least two of
   * them. `'row'` (default) places them next to each other. `'stacked'` places
   * them below each other, as in an organization chart, and draws right-angled
   * edges. Cannot be combined with compact subtree packing.
   */
  readonly leafPlacement?: 'row' | 'stacked'
  /** A longer stack continues in the next column. Default 10. */
  readonly maxLeavesPerColumn?: number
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
/** Iterative measured subtree intervals; reference edges stay in the source graph. */
export class TreeLayout<N = unknown, E = unknown> implements GraphLayout<N, E> {
  readonly name = 'tree'
  readonly capabilities: LayoutCapabilities
  private readonly common: StructuralOptions
  private readonly hierarchy: ResolvedHierarchyOptions
  private readonly direction: TreeLayoutDirection
  private readonly levelGap: number
  private readonly siblingOrder: SiblingOrder
  private readonly subtreePacking: NonNullable<
    TreeLayoutOptions['subtreePacking']
  >
  private readonly leafPlacement: NonNullable<
    TreeLayoutOptions['leafPlacement']
  >
  private readonly maxLeavesPerColumn: number
  private diagnostics: TreeLayoutDiagnostics | null = null
  constructor(options: TreeLayoutOptions = {}) {
    this.common = normalizeStructuralOptions(options)
    this.hierarchy = normalizeHierarchyOptions(options)
    this.direction = options.direction ?? 'TB'
    this.levelGap = structuralGap(options.levelGap ?? 64, 'Tree level gap')
    this.siblingOrder = normalizeSiblingOrder(options.siblingOrder)
    this.subtreePacking = options.subtreePacking ?? 'interval'
    if (this.subtreePacking !== 'interval' && this.subtreePacking !== 'compact')
      throw new TypeError(
        'Tree subtreePacking must be "interval" or "compact".'
      )
    if (this.subtreePacking === 'compact' && this.hierarchy.mode !== 'strict')
      throw new TypeError('Compact subtree packing requires strict tree mode.')
    if (!['TB', 'BT', 'LR', 'RL'].includes(this.direction))
      throw new TypeError('Invalid tree mode, traversal or direction.')
    this.leafPlacement = options.leafPlacement ?? 'row'
    if (this.leafPlacement !== 'row' && this.leafPlacement !== 'stacked')
      throw new TypeError('Tree leafPlacement must be "row" or "stacked".')
    if (this.leafPlacement === 'stacked' && this.subtreePacking === 'compact')
      throw new TypeError(
        'Stacked leaves cannot be combined with compact subtree packing.'
      )
    this.maxLeavesPerColumn = options.maxLeavesPerColumn ?? 10
    if (
      !Number.isSafeInteger(this.maxLeavesPerColumn) ||
      this.maxLeavesPerColumn < 1
    )
      throw new RangeError(
        'Tree maxLeavesPerColumn must be a positive safe integer.'
      )
    this.capabilities = Object.freeze({
      nodeGeometry: 'optional',
      measuresNodes: true,
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      labelRoom: true,
      labelPlacements: false
    })
  }
  get configurationKey(): string {
    return JSON.stringify([
      this.common,
      this.hierarchy.mode,
      this.hierarchy.traversal,
      this.hierarchy.rootIds,
      this.direction,
      this.levelGap,
      this.siblingOrder,
      this.subtreePacking,
      this.leafPlacement,
      this.maxLeavesPerColumn
    ])
  }

  getDiagnostics(): TreeLayoutDiagnostics | null {
    return this.diagnostics
  }
  /** Keeps names apart. The gap to the next node has room for a part of them. */
  private reservedWidth(
    context: LayoutRunContext | undefined
  ): ((key: string) => number) | undefined {
    const smallest = this.subtreePacking === 'compact' ? 1 : 0
    const gap =
      this.direction === 'LR' || this.direction === 'RL'
        ? this.levelGap
        : this.common.nodeGap
    const names = new Map<string, number>()
    for (const { ownerType, ownerKey, size } of context?.labelSizes ?? [])
      if (ownerType === 'node')
        names.set(
          ownerKey,
          Math.min(MAX_NAME_WIDTH, size.width) + NAME_GAP - gap
        )
    if (names.size === 0 && smallest === 0) return undefined
    return (key) => Math.max(smallest, names.get(key) ?? 0)
  }
  run(snapshot: LayoutInput<N, E>, context?: LayoutRunContext): LayoutResult {
    this.diagnostics = null
    const compact = this.subtreePacking === 'compact'
    const stacked = this.leafPlacement === 'stacked'
    const routeRequest = context?.output?.edgeRoutes ?? 'ignore'
    const graph = prepareStructuralGraph(
      snapshot,
      routeRequest === 'required'
        ? {
            ...context,
            output: { ...context?.output, edgeRoutes: 'if-supported' }
          }
        : context,
      this.common,
      this.reservedWidth(context)
    )
    const {
      roots,
      queue,
      depth,
      children,
      treeEdges,
      references,
      componentOf
    } = resolveHierarchy(
      snapshot,
      graph,
      this.hierarchy,
      compareSiblings(snapshot, this.siblingOrder)
    )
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
    // What stands side by side below a parent: subtrees, and one leaf stack.
    const rows = new Map<string, readonly (string | LeafStack)[]>(children)
    const belowFirst = new Set<string>()
    if (stacked)
      for (const [key, descendants] of children) {
        const leaves = descendants.filter(
          (child) => children.get(child)!.length === 0
        )
        if (leaves.length < 2) continue
        const stack = stackLeaves(leaves, {
          crossSpan,
          gap,
          maxRows: this.maxLeavesPerColumn
        })
        for (const column of stack.columns)
          for (const leaf of column.keys.slice(1)) belowFirst.add(leaf)
        const grouped = new Set(leaves.slice(1))
        rows.set(
          key,
          descendants
            .filter((child) => !grouped.has(child))
            .map((child) => (child === leaves[0] ? stack : child))
        )
      }
    const widths = new Map<string, number>(),
      childWidths = new Map<string, number>(),
      rowWidth = (item: string | LeafStack) =>
        typeof item === 'string' ? widths.get(item)! : item.width
    const compactCenters = compact
      ? compactTreeCenters(queue, roots, children, crossSpan, gap)
      : null
    if (!compactCenters) {
      for (let index = queue.length - 1; index >= 0; index--) {
        const key = queue[index],
          descendants = rows.get(key)!
        let total = 0
        for (const child of descendants) total = span(total + rowWidth(child))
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
      elbows = new Map<string, TreeElbow>(),
      components: TreeComponentDiagnostic[] = []
    const turned = (cross: number, primary: number): Point => ({
      x: horizontal ? (this.direction === 'RL' ? -primary : primary) : cross,
      y: horizontal ? cross : this.direction === 'BT' ? -primary : primary
    })
    const world = (cross: number, primary: number, key: string): Point => {
      const g = graph.byKey.get(key)!.geometry
      const { x, y } = turned(cross, primary)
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
        // The rest of a stack may reach past the next ranks: nothing is below it.
        if (!belowFirst.has(key))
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
      const anchored = (p: Point) =>
        structuralPoint(
          this.common.origin.x + p.x - anchor.x,
          this.common.origin.y + p.y - anchor.y
        )
      const place = (
        key: string,
        cross: number,
        primary = rank.get(depth.get(key)!)!
      ) => positions.set(key, anchored(world(cross, primary, key)))
      const busBelow = (d: number) =>
        rank.get(d)! + maxPrimary.get(d)! / 2 + this.levelGap / 2
      if (compactCenters) {
        for (const key of component) {
          place(key, compactCenters.get(key)!)
          const d = depth.get(key)!
          if (d > 0)
            elbows.set(key, {
              bus: anchored(turned(0, busBelow(d - 1))),
              line: null
            })
        }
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
          const d = depth.get(key)!
          const bus = busBelow(d)
          for (const child of rows.get(key)!) {
            if (typeof child === 'string') {
              pending.push({ key: child, left: childLeft })
              elbows.set(child, {
                bus: anchored(turned(0, bus)),
                line: null
              })
            } else {
              placeStack(child, childLeft, rank.get(d + 1)!, {
                crossSpan,
                primarySpan,
                gap,
                place
              })
              for (const { line, keys } of child.columns) {
                const elbow = {
                  bus: anchored(turned(0, bus)),
                  line: anchored(turned(childLeft + line, 0))
                }
                for (const leaf of keys) elbows.set(leaf, elbow)
              }
            }
            childLeft += rowWidth(child) + gap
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
      mode: this.hierarchy.mode,
      traversal: this.hierarchy.traversal,
      direction: this.direction,
      rootKeys: Object.freeze(roots),
      treeEdgeKeys: Object.freeze([...treeEdges].sort(compareKeys)),
      referenceEdgeKeys: Object.freeze(references),
      components: Object.freeze(components),
      fixedNodeKeys: finished.fixedNodeKeys,
      pointNodeKeys: graph.pointNodeKeys
    })
    if (routeRequest === 'ignore') return finished.result
    const placed = new Map(
      finished.result.positions.map(({ key, position }) => [key, position])
    )
    // A pinned node is not part of the result.
    const center = (key: string) =>
      placed.get(key) ?? graph.byKey.get(key)!.source.position!
    // One look for the whole picture: right angles, or straight lines.
    if (
      !stacked &&
      !hasBlockedTreeEdge({
        levels: components.flatMap(({ levels }) =>
          levels.map(({ nodeKeys }) => nodeKeys)
        ),
        parentOf: new Map(
          [...children].flatMap(([parent, keys]) =>
            keys.map((key) => [key, parent] as const)
          )
        ),
        sizes: new Map(
          context?.geometry?.nodes.map(({ key, size }) => [key, size])
        ),
        horizontal,
        center
      })
    )
      return withTreeRoutes(finished.result, [])
    return withTreeRoutes(
      finished.result,
      routeTreeEdges(snapshot, {
        treeEdges,
        depth,
        horizontal,
        elbows,
        center,
        shift: (key) =>
          finished.translations.get(graph.components[componentOf.get(key)!][0])!
      })
    )
  }
}

function withTreeRoutes(
  result: LayoutResult,
  items: readonly LayoutEdgeRoute[]
): LayoutResult {
  return Object.freeze({
    ...result,
    edgeRoutes: Object.freeze({ mode: 'replace' as const, items })
  })
}

/**
 * Creates a layout for trees and forests. `mode: 'strict'` rejects graphs that
 * are not trees, `'spanning'` arranges them along a spanning tree. For wide
 * trees such as organization charts, `leafPlacement: 'stacked'` places the
 * childless nodes of a parent below each other.
 */
export function createTreeLayout<N = unknown, E = unknown>(
  options: TreeLayoutOptions = {}
): TreeLayout<N, E> {
  return new TreeLayout<N, E>(options)
}
