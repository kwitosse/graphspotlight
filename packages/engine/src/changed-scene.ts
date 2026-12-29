import type {
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  Point,
  RawNode
} from '@graphspotlight/core'
import type {
  GraphLayerBounds,
  NodeBadge,
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot,
  ResolvedEdgeStyle,
  ResolvedLabelStyle,
  ResolvedNodeStyle,
  ResolvedTheme
} from '@graphspotlight/renderer'
import {
  freezeRenderSnapshot,
  interpolateOpaqueColor,
  parseOpaqueColor,
  prepareEdge,
  prepareLabel,
  prepareNode,
  prepareRecords,
  recordChanges,
  recordPlaces,
  renderColorScheme,
  replaceRecords,
  resolveEdgeStyle,
  resolveNodeStyle,
  rgbPaint
} from '@graphspotlight/renderer/internal'

import type { EngineState, SceneDecoration } from './engine-state.js'
import type {
  ChangeTools,
  GraphChangeKind,
  GraphChangesVersion
} from './graph-changes.js'
import type { EvaluatedStyles } from './style-rules.js'
import type { ChangedItem } from './version-comparison.js'
import type { GraphViewSnapshot } from './view.js'

/** What the picture shows of a comparison. */
export interface ShownChanges<N, E> {
  readonly changes: readonly ChangedItem<N, E>[]
  /** The earlier version. */
  readonly before: Pick<GraphSnapshot<N, E>, 'nodes' | 'edges'>
  readonly version: GraphChangesVersion
  readonly fades: boolean
  /** The `id` of the change that a person looks at. */
  readonly current: string | null
}

/** Where a change is in the picture. */
export interface ChangePlace {
  /** Null while a filter hides it. */
  readonly points: readonly Point[] | null
  /** The node or edge that shows it. */
  readonly visibleKey?: string
  /** It is inside this closed group. */
  readonly groupKey?: string
}

/** Readable as a line and as the ground of a sign on both backgrounds. */
export const CHANGE_COLORS: Readonly<
  Record<'light' | 'dark', Readonly<Record<GraphChangeKind, string>>>
> = {
  light: { added: '#15803d', removed: '#b91c1c', changed: '#b45309' },
  dark: { added: '#4ade80', removed: '#f87171', changed: '#fbbf24' }
}
/** They tell the kinds apart without a color. */
export const CHANGE_SIGNS: Readonly<Record<GraphChangeKind, string>> = {
  added: '+',
  removed: '−',
  changed: '≠'
}

/** IDs of drawn edges that the graph no longer has. No app has such IDs. */
const EXTRA_EDGE = '\0before '
const CORNERS = [
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left'
] as const
/** How much of the background is in the color of a removed node. */
const PALE = 0.72
const PALE_OPACITY = 0.55
const DASH = Object.freeze([6, 4])

interface Mark {
  readonly kind: GraphChangeKind
  /** How many changes a closed group stands for. */
  readonly count?: number
  /** What it was before, for the picture of that version. */
  readonly before?: GraphNode | GraphEdge
}

interface ExtraEdge<N, E> {
  readonly item: ChangedItem<N, E>
  readonly edge: GraphEdge<E>
  readonly sourceKey: string
  readonly targetKey: string
}

/** Which records a view needs. */
interface Plan<N, E> {
  readonly nodes: ReadonlyMap<string, Mark>
  readonly edges: ReadonlyMap<string, Mark>
  readonly extraNodes: ReadonlyMap<string, ChangedItem<N, E>>
  readonly extraEdges: ReadonlyMap<string, ExtraEdge<N, E>>
  /** Unchanged nodes at a changed edge. They stay clear with it. */
  readonly ends: ReadonlySet<string>
  /** Changes inside closed groups, with the key of the group. */
  readonly inGroups: ReadonlyMap<string, string>
}

const recordOf = <N, E>(item: NonNullable<ChangedItem<N, E>['before']>) =>
  item.type === 'node' ? item.node : item.edge

/** Draws the differences between two versions into the picture of the graph. */
export function createChangedScene<N, E>(
  state: EngineState<N, E>,
  tools: ChangeTools
) {
  const { engine } = state
  let shown: ShownChanges<N, E> | null = null
  /** The nodes and edges that only the earlier version has. */
  let gone: Pick<GraphSnapshot<N, E>, 'nodes' | 'edges'> = {
    nodes: [],
    edges: []
  }
  let removedNodes = new Map<string, ChangedItem<N, E>>()
  let removedEdges: readonly (readonly [string, ChangedItem<N, E>])[] = []
  /** Nodes that are in both versions, next to each removed one. */
  let keptNeighbors = new Map<string, readonly string[]>()
  /** Where the removed nodes stand. */
  let places: ReadonlyMap<string, Point> = new Map()
  /** Where nodes were when the graph lost them. */
  const lastPlaces = new Map<string, Point>()
  let lastNodes: readonly GraphNode<N>[] = engine.snapshot().nodes

  let plan: Plan<N, E> | null = null
  let plannedFor: readonly unknown[] = []
  let styles: EvaluatedStyles | null = null
  let styledFor: unknown
  let lists = createLists<N, E>()
  let paintedFor: readonly unknown[] = []

  /** Remembers the places of nodes before they go away. */
  function remember(): void {
    const { nodes } = engine.snapshot()
    if (nodes === lastNodes) return
    const left = new Set(nodes.map(({ key }) => key))
    for (const { key, position } of lastNodes)
      if (!left.has(key) && position) lastPlaces.set(key, position)
    lastNodes = nodes
  }

  function set(next: ShownChanges<N, E> | null): void {
    const isNew = next?.changes !== shown?.changes
    shown = next
    if (isNew) {
      readRemoved()
      place()
    }
    plan = null
    paintedFor = []
    state.decoration = next && next.version !== 'after' ? decoration : null
  }

  function readRemoved(): void {
    const changes = shown?.changes ?? []
    removedNodes = new Map()
    const edges: (readonly [string, ChangedItem<N, E>])[] = []
    for (const item of changes) {
      const { before, kind, fields } = item
      if (!before) continue
      const { key } = recordOf(before)
      if (before.type === 'node') {
        if (kind === 'removed') removedNodes.set(key, item)
      } else if (
        kind === 'removed' ||
        fields.some(
          ({ name, isOwn }) => isOwn && (name === 'source' || name === 'target')
        )
      )
        edges.push([EXTRA_EDGE + key, item])
    }
    removedEdges = edges
    const neighbors = new Map<string, string[]>()
    for (const { sourceKey, targetKey } of shown?.before.edges ?? [])
      for (const [own, other] of [
        [sourceKey, targetKey],
        [targetKey, sourceKey]
      ] as const)
        if (removedNodes.has(own) && !removedNodes.has(other)) {
          const list = neighbors.get(own)
          if (list) list.push(other)
          else neighbors.set(own, [other])
        }
    keptNeighbors = neighbors
    const beforeOf = <Type extends 'node' | 'edge'>(
      items: Iterable<ChangedItem<N, E>>,
      type: Type
    ) =>
      [...items].flatMap(({ before }) =>
        before?.type === type ? [recordOf(before)] : []
      )
    gone = {
      nodes: beforeOf(removedNodes.values(), 'node') as GraphNode<N>[],
      edges: beforeOf(
        edges.map(([, item]) => item),
        'edge'
      ).map((edge) => ({
        ...(edge as GraphEdge<E>),
        key: EXTRA_EDGE + edge.key
      }))
    }
    styles = null
  }

  /**
   * Finds the places of the removed nodes: where they were, or next to their
   * neighbors when the graph is arranged in another way now.
   */
  function place(): void {
    places = new Map()
    plan = null
    if (!shown || gone.nodes.length === 0) return
    const { nodes, edges } = engine.snapshot()
    if (nodes.some(({ position }) => !position)) return
    const now = new Map(nodes.map(({ key, position }) => [key, position!]))
    let same = 0
    let moved = 0
    for (const { key, position } of shown.before.nodes) {
      const next = position && now.get(key)
      if (!next) continue
      if (Math.hypot(next.x - position.x, next.y - position.y) < 1) same++
      else moved++
    }
    const sizes = new Map(
      engine.getNodeSizes().map((size) => [String(size.id), size])
    )
    const radius = state.theme.node.radius
    // Many nodes can be gone, so each looks only at what is near.
    let reach = 2 * radius
    for (const { width, height } of sizes.values())
      reach = Math.max(reach, width / 2 + radius, height / 2 + radius)
    const cellOf = (x: number, y: number) =>
      `${Math.floor(x / reach)} ${Math.floor(y / reach)}`
    const cells = new Map<string, GraphNode<N>[]>()
    for (const node of nodes) {
      const cell = cellOf(node.position!.x, node.position!.y)
      const list = cells.get(cell)
      if (list) list.push(node)
      else cells.set(cell, [node])
    }
    const isFree = ({ x, y }: Point) =>
      [-1, 0, 1].every((column) =>
        [-1, 0, 1].every((row) =>
          (cells.get(cellOf(x + column * reach, y + row * reach)) ?? []).every(
            ({ key, position }) => {
              const { width = 2 * radius, height = 2 * radius } =
                sizes.get(key) ?? {}
              return (
                Math.abs(position!.x - x) >= width / 2 + radius ||
                Math.abs(position!.y - y) >= height / 2 + radius
              )
            }
          )
        )
      )
    const placed = (node: GraphNode<N>): RawNode => {
      const old =
        lastPlaces.get(node.key) ?? (same >= moved ? node.position : null)
      const { id, label, attributes } = node
      return {
        id,
        ...(label !== undefined && { label }),
        attributes: { ...attributes },
        ...(old && isFree(old) && { position: { ...old } })
      }
    }
    // A node can be back already, while the comparison still waits.
    const missing = gone.nodes.filter(({ key }) => !now.has(key))
    const memory = tools.createGraphPositionMemory()
    memory.capture(engine.snapshot(), engine.getNodeSizes())
    const { grouping } = engine.getViewConfiguration()
    const view = engine.getViewState()
    const result = memory.prepare(
      {
        nodes: [
          ...nodes.map(({ id, position }) => ({ id, position: position! })),
          ...missing.map(placed)
        ],
        edges: [
          ...edges,
          ...gone.edges.filter(({ sourceKey, targetKey }) =>
            [sourceKey, targetKey].every(
              (key) => now.has(key) || removedNodes.has(key)
            )
          )
        ].map(({ source, target, directed }) => ({ source, target, directed }))
      },
      grouping && view.status === 'current'
        ? { groups: grouping, view: view.snapshot }
        : {}
    )
    places = new Map(
      result.nodes
        .slice(nodes.length)
        .flatMap(({ id, position }) =>
          position ? [[String(id), position] as const] : []
        )
    )
  }

  /** What the filters leave of the earlier version. */
  function sift(): { nodes: ReadonlySet<string>; edges: ReadonlySet<string> } {
    const all = {
      nodes: new Set<string>(gone.nodes.map(({ key }) => key)),
      edges: new Set<string>(gone.edges.map(({ key }) => key))
    }
    const filters = state.viewRuntime.getItemFilters()
    if (filters.length === 0) return all
    const source = engine.snapshot()
    let nodes: readonly GraphNode<N>[] = [...source.nodes, ...gone.nodes]
    let edges: readonly GraphEdge<E>[] = [...source.edges, ...gone.edges]
    try {
      for (const filter of filters) {
        const context = { sourceVersion: source.version, nodes, edges }
        if (filter.kind === 'edge-filter')
          edges = edges.filter((edge) => filter.predicate(edge, context))
        else {
          nodes = nodes.filter((node) => filter.predicate(node, context))
          const left = new Set<string>(nodes.map(({ key }) => key))
          edges = edges.filter(
            ({ sourceKey, targetKey }) =>
              left.has(sourceKey) && left.has(targetKey)
          )
        }
      }
    } catch {
      // The view itself reports a filter that fails.
      return all
    }
    return {
      nodes: new Set(
        nodes.flatMap(({ key }) => (removedNodes.has(key) ? key : []))
      ),
      edges: new Set(
        edges.flatMap(({ key }) => (key.startsWith(EXTRA_EDGE) ? key : []))
      )
    }
  }

  function createPlan(view: GraphViewSnapshot<N, E>): Plan<N, E> {
    const { changes, version } = shown!
    const nodeOf = new Map<string, string>()
    const edgeOf = new Map<string, string>()
    const groups = new Set<string>()
    for (const item of view.provenance.nodes) {
      if (item.kind === 'group') groups.add(item.visibleKey)
      for (const key of item.sourceNodeKeys) nodeOf.set(key, item.visibleKey)
      for (const key of item.sourceEdgeKeys) edgeOf.set(key, item.visibleKey)
    }
    const merged = new Map<string, readonly string[]>()
    for (const { kind, visibleKey, sourceEdgeKeys } of view.provenance.edges) {
      if (kind !== 'source') merged.set(visibleKey, sourceEdgeKeys)
      for (const key of sourceEdgeKeys) edgeOf.set(key, visibleKey)
    }
    const nodes = new Map<string, Mark>()
    const edges = new Map<string, Mark>()
    const ends = new Set<string>()
    const inGroups = new Map<string, string>()
    const countIn = (group: string, item: ChangedItem<N, E>) => {
      inGroups.set(item.id, group)
      nodes.set(group, {
        kind: 'changed',
        count: (nodes.get(group)?.count ?? 0) + 1
      })
    }
    const left = sift()

    const closed = (
      engine.getViewConfiguration().grouping?.groups ?? []
    ).filter(({ id }) => groups.has(tools.groupViewNodeId(id)))
    const closedAround = new Map(
      closed.flatMap(({ nodeIds = [], id }) =>
        nodeIds.map((node) => [String(node), tools.groupViewNodeId(id)])
      )
    )
    /** The node of the picture for each node of the earlier version. */
    const extraNodes = new Map<string, ChangedItem<N, E>>()
    for (const [key, item] of removedNodes) {
      // It can be back already, while the comparison still waits.
      if (!left.nodes.has(key) || nodeOf.has(key)) continue
      const around = (keptNeighbors.get(key) ?? []).map((other) =>
        nodeOf.get(other)
      )
      const seen = new Set(around.filter((other) => other !== undefined))
      // Nothing leads to it while everything around it is hidden.
      if (around.length > 0 && seen.size === 0) continue
      const [only] = seen
      const group =
        closedAround.get(key) ??
        (seen.size === 1 && groups.has(only!) ? only : undefined)
      if (group) {
        nodeOf.set(key, group)
        countIn(group, item)
      } else if (places.has(key)) {
        nodeOf.set(key, key)
        extraNodes.set(key, item)
      }
    }
    const extraEdges = new Map<string, ExtraEdge<N, E>>()
    for (const [key, item] of removedEdges) {
      const { edge } = item.before as { edge: GraphEdge<E> }
      const sourceKey = nodeOf.get(edge.sourceKey)
      const targetKey = nodeOf.get(edge.targetKey)
      if (!left.edges.has(key) || !sourceKey || !targetKey) continue
      if (item.kind === 'removed' && edgeOf.has(edge.key)) continue
      if (sourceKey === targetKey && groups.has(sourceKey)) {
        if (item.kind === 'removed') countIn(sourceKey, item)
        continue
      }
      extraEdges.set(key, { item, edge, sourceKey, targetKey })
      ends.add(sourceKey).add(targetKey)
    }

    const kinds = new Map<string, Set<GraphChangeKind>>()
    for (const item of changes) {
      const { after, before, kind } = item
      if (!after) continue
      const { key } = recordOf(after)
      const visible = (after.type === 'node' ? nodeOf : edgeOf).get(key)
      if (visible === undefined) continue
      if (groups.has(visible)) countIn(visible, item)
      else if (after.type === 'node')
        nodes.set(visible, {
          kind,
          ...(before && { before: recordOf(before) })
        })
      else {
        ends.add(nodeOf.get(after.edge.sourceKey) ?? '')
        ends.add(nodeOf.get(after.edge.targetKey) ?? '')
        const all = merged.get(visible)
        if (!all)
          edges.set(visible, {
            kind,
            ...(before && { before: recordOf(before) })
          })
        else {
          // An edge that stands for others is only new when all of them are.
          const own = kinds.get(visible) ?? new Set()
          kinds.set(visible, own.add(kind))
          const count = (edges.get(visible)?.count ?? 0) + 1
          edges.set(visible, {
            kind: own.size === 1 && count === all.length ? kind : 'changed',
            count
          })
        }
      }
    }
    // Before, there was nothing to point out.
    if (version === 'before')
      for (const marks of [nodes, edges])
        for (const [key, { before }] of marks) if (!before) marks.delete(key)
    return { nodes, edges, extraNodes, extraEdges, ends, inGroups }
  }

  function getPlan(view: GraphViewSnapshot<N, E>): Plan<N, E> {
    // A node that moves leaves these as they are.
    const { nodes, edges } = view.provenance
    const now = [
      nodes,
      edges,
      places,
      engine.getViewConfiguration().grouping,
      ...state.viewRuntime.getItemFilters()
    ]
    if (
      !plan ||
      now.length !== plannedFor.length ||
      now.some((value, index) => value !== plannedFor[index])
    ) {
      plan = createPlan(view)
      plannedFor = now
      paintedFor = []
    }
    return plan
  }

  function getStyles(): EvaluatedStyles {
    if (!styles || styledFor !== state.styleRules) {
      const changed = (shown?.changes ?? []).flatMap(({ kind, before }) =>
        kind === 'changed' && before ? [before] : []
      )
      // The rules of the app, for the items as they were.
      styles = tools.evaluateStyleRules<N, E>(
        {
          version: 0,
          bounds: null,
          nodes: [
            ...gone.nodes,
            ...changed.flatMap((item) =>
              item.type === 'node' ? item.node : []
            )
          ],
          edges: [
            ...gone.edges,
            ...changed.flatMap((item) =>
              item.type === 'edge' ? item.edge : []
            )
          ]
        },
        state.styleRules,
        () => {}
      )
      styledFor = state.styleRules
    }
    return styles
  }

  function apply(
    scene: RenderSnapshot<N, E>,
    view: GraphViewSnapshot<N, E>
  ): RenderSnapshot<N, E> {
    if (!shown) return scene
    const { nodes, edges, extraNodes, extraEdges, ends } = getPlan(view)
    const { theme, interaction } = scene
    const isBoth = shown.version === 'both'
    // Someone who points at a node wants to see its neighbors, not the changes.
    const fades =
      isBoth &&
      shown.fades &&
      interaction.highlightedNodeIds.length === 0 &&
      interaction.highlightedEdgeIds.length === 0
    const now = [state.theme, fades, state.interactionStyles, getStyles()]
    if (
      paintedFor.length === 0 ||
      now.some((value, index) => value !== paintedFor[index])
    ) {
      lists = createLists()
      paintedFor = now
    }
    const { dimmed, selection } = state.interactionStyles
    const colors = CHANGE_COLORS[renderColorScheme(theme)]
    const active = new Set(
      [
        interaction.selectedNodeIds,
        interaction.hoveredNodeId ?? [],
        interaction.focusedNodeId ?? [],
        interaction.draggingNodeId ?? []
      ]
        .flat()
        .map(String)
    )
    const activeEdges = new Set(
      [
        interaction.selectedEdgeIds,
        interaction.hoveredEdgeId ?? [],
        interaction.focusedEdgeId ?? []
      ]
        .flat()
        .map(String)
    )
    const old = getStyles()
    const isFaded = (type: 'node' | 'edge', key: string) =>
      fades &&
      (type === 'node'
        ? !nodes.has(key) && !ends.has(key) && !active.has(key)
        : !edges.has(key) && !activeEdges.has(key))

    const markNode = (node: RenderNode<N>): RenderNode<N> => {
      const mark = nodes.get(node.key)
      if (isBoth && mark) {
        const color = colors[mark.kind]
        const text = `${CHANGE_SIGNS[mark.kind]}${mark.count ?? ''}`
        return {
          ...node,
          style: {
            ...node.style,
            // The color of a selection says more at that moment.
            ...(!active.has(node.key) && {
              stroke: color,
              strokeWidth: Math.max(2.5, node.style.strokeWidth)
            }),
            badges: withSign(node.style.badges, text, color)
          }
        }
      }
      if (!isBoth && mark?.before) {
        const before = mark.before as GraphNode<N>
        const { label, data, attributes } = before
        const style = active.has(node.key)
          ? node.style
          : resolveNodeStyle({
              id: node.id,
              theme,
              baseStyle: old.nodes.get(before.key)?.node,
              attributes
            })
        // A node that had no label loses its new one.
        return {
          ...without(node, 'label'),
          ...(label !== undefined && { label }),
          data,
          attributes,
          style
        }
      }
      return isFaded('node', node.key)
        ? { ...node, style: fade(node.style, dimmed.node?.opacity) }
        : node
    }
    const markEdge = (edge: RenderEdge<E>): RenderEdge<E> => {
      const mark = edges.get(edge.key)
      if (isBoth && mark)
        return activeEdges.has(edge.key)
          ? edge
          : {
              ...edge,
              style: {
                ...edge.style,
                stroke: colors[mark.kind],
                strokeWidth: edge.style.strokeWidth + 1,
                opacity: Math.max(0.9, edge.style.opacity)
              }
            }
      if (!isBoth && mark?.before) {
        const { label, data, attributes, directed } =
          mark.before as GraphEdge<E>
        const isMoved = extraEdges.has(EXTRA_EDGE + mark.before.key)
        const style = resolveEdgeStyle({
          id: edge.id,
          theme,
          baseStyle: old.edges.get(mark.before.key)?.edge,
          attributes,
          edgeCount: scene.edges.length
        })
        return {
          ...without(edge, 'label'),
          ...(label !== undefined && { label }),
          data,
          attributes,
          directed,
          // The old one is drawn between its own nodes.
          style: isMoved ? { ...style, visible: false } : style
        }
      }
      return isFaded('edge', edge.key)
        ? { ...edge, style: fade(edge.style, dimmed.edge?.opacity) }
        : edge
    }

    const extraNode = (item: ChangedItem<N, E>): RenderNode<N> => {
      const { node } = item.before as { node: GraphNode<N> }
      const known = lists.extra.get(node.key) as RenderNode<N> | undefined
      if (known) return known
      const plain = resolveNodeStyle({
        id: node.id,
        theme,
        baseStyle: old.nodes.get(node.key)?.node,
        attributes: node.attributes
      })
      const size = tools.ownNodeSize(state, node, old)
      const style = !isBoth
        ? plain
        : {
            ...paleNode(plain, theme),
            stroke: colors.removed,
            strokeWidth: Math.max(2, plain.strokeWidth),
            badges: withSign(
              plain.badges,
              CHANGE_SIGNS.removed,
              colors.removed
            ),
            ...(item.id === shown!.current && selection.node)
          }
      const record = prepareNode<N>({
        id: node.id,
        key: node.key,
        position: places.get(node.key)!,
        radius: size ? Math.max(size.width, size.height) / 2 : style.radius,
        ...(size && { boundary: 'rectangle' as const }),
        size: size ?? { width: style.radius * 2, height: style.radius * 2 },
        ...(node.label !== undefined && { label: node.label }),
        ...(node.data !== undefined && { data: node.data }),
        attributes: node.attributes,
        needsLayout: false,
        style
      })
      lists.extra.set(node.key, record)
      return record
    }

    const ghosts = [...extraNodes.values()].map(extraNode)
    const ghostOf = new Map(ghosts.map((node) => [node.key as string, node]))
    const changes = recordChanges(scene.nodes)
    const nodeAt = (key: string): RenderNode<N> | undefined => {
      const ghost = ghostOf.get(key)
      if (ghost) return ghost
      const place = recordPlaces(changes).get(key)
      return place === undefined
        ? undefined
        : (changes.changed.get(place) ?? changes.base[place])
    }
    const extraEdge = (
      key: string,
      { edge, item, sourceKey, targetKey }: ExtraEdge<N, E>
    ): RenderEdge<E> | null => {
      const source = nodeAt(sourceKey)
      const target = nodeAt(targetKey)
      if (!source || !target) return null
      const known = lists.extra.get(key) as RenderEdge<E> | undefined
      if (
        known?.sourcePoint === source.position &&
        known.targetPoint === target.position
      )
        return known
      const plain = resolveEdgeStyle({
        id: edge.id,
        theme,
        baseStyle: old.edges.get(key)?.edge,
        attributes: edge.attributes,
        edgeCount: scene.edges.length
      })
      const style = !isBoth
        ? plain
        : {
            ...plain,
            stroke: colors.removed,
            strokeWidth: plain.strokeWidth + 0.5,
            strokeDash: DASH,
            opacity: Math.max(0.8, plain.opacity),
            ...(item.id === shown!.current && item.kind === 'removed'
              ? { haloWidth: 3, strokeWidth: plain.strokeWidth + 1.5 }
              : {})
          }
      const record = prepareEdge<E>({
        id: key,
        key,
        sourceId: source.id,
        targetId: target.id,
        sourceKey: source.key,
        targetKey: target.key,
        sourcePoint: source.position,
        targetPoint: target.position,
        ...(edge.label !== undefined && { label: edge.label }),
        ...(edge.data !== undefined && { data: edge.data }),
        attributes: edge.attributes,
        directed: edge.directed,
        style
      } as RenderEdge<E>)
      lists.extra.set(key, record)
      return record
    }
    const lines = [...extraEdges].flatMap(
      ([key, extra]) => extraEdge(key, extra) ?? []
    )

    const paleLabel = (style: ResolvedLabelStyle) =>
      isBoth ? lists.dim(style, dimmed.label) : style
    const labelOf = (
      item: RenderNode<N> | RenderEdge<E>
    ): RenderLabel | undefined => {
      const input = [
        theme,
        NO_INTERACTION,
        state.interactionStyles,
        old
      ] as const
      const label =
        'position' in item
          ? tools.createNodeLabel(item, ...input)
          : tools.createEdgeLabel(item, ...input)
      return label && { ...label, style: paleLabel(label.style) }
    }
    const extraLabels = [...ghosts, ...lines].flatMap((item) => {
      const known = lists.labels.get(item)
      if (known) return known
      const label = labelOf(item)
      const own = label ? [prepareLabel(label)] : []
      lists.labels.set(item, own)
      return own
    })
    const markLabel = (label: RenderLabel): RenderLabel => {
      const { ownerType, ownerKey } = label
      const mark = (ownerType === 'node' ? nodes : edges).get(ownerKey)
      if (!isBoth && mark?.before && String(label.id).startsWith(ownerType)) {
        const { label: text } = mark.before
        if (text === undefined || text === label.text) return label
        // Styled parts have the text of today.
        return { ...label, text, style: without(label.style, 'parts') }
      }
      return isFaded(ownerType, ownerKey)
        ? { ...label, style: lists.dim(label.style, dimmed.label) }
        : label
    }

    return freezeRenderSnapshot<N, E>({
      ...scene,
      nodes: lists.nodes(scene.nodes, ghosts, (node) =>
        prepareNode(markNode(node))
      ),
      edges: lists.edges(scene.edges, lines, (edge) =>
        prepareEdge(markEdge(edge))
      ),
      labels: lists.texts(scene.labels, extraLabels, (label) =>
        prepareLabel(markLabel(label))
      )
    })
  }

  const decoration: SceneDecoration<N, E> = {
    apply,
    isExtra: (type, key) =>
      type === 'node'
        ? plan?.extraNodes.has(key) === true
        : key.startsWith(EXTRA_EDGE)
  }

  return {
    set,
    remember,
    place,
    /** Where the removed nodes are, so that fits show them. */
    bounds(): readonly GraphLayerBounds[] {
      return [...(plan?.extraNodes.keys() ?? [])].flatMap((key) => {
        const center = places.get(key)
        if (!center) return []
        const { width, height } = (
          lists.extra.get(key) as RenderNode<N> | undefined
        )?.size ?? { width: 0, height: 0 }
        return {
          x: center.x - width / 2,
          y: center.y - height / 2,
          width,
          height,
          // Room for the name.
          margin: { bottom: 24 }
        }
      })
    },
    /** Edges that need a sign: no node at their ends has one. */
    signOf(edge: RenderEdge<E>): GraphChangeKind | null {
      if (shown?.version !== 'both' || !plan) return null
      const { nodes, edges, extraNodes, extraEdges } = plan
      const kind =
        edges.get(edge.key)?.kind ??
        (extraEdges.has(edge.key) ? 'removed' : null)
      const isAlone = [edge.sourceKey, edge.targetKey].every(
        (key) => !extraNodes.has(key) && nodes.get(key)?.kind !== 'added'
      )
      return isAlone ? kind : null
    },
    /** The change at a drawn item that the graph does not have. */
    findExtra(type: 'node' | 'edge', key: string): string | null {
      const item =
        type === 'node'
          ? plan?.extraNodes.get(key)
          : plan?.extraEdges.get(key)?.item
      return item?.id ?? null
    },
    findPlace(item: ChangedItem<N, E>): ChangePlace {
      const view = engine.getViewState()
      if (view.status !== 'current') return { points: null }
      const { extraNodes, extraEdges, inGroups } = getPlan(view.snapshot)
      const at = (key: string): Point | undefined =>
        places.get(extraNodes.has(key) ? key : '') ??
        view.snapshot.nodes.find((node) => node.key === key)?.position ??
        undefined
      const toPlace = (keys: readonly string[], visibleKey?: string) => {
        const points = keys.map(at)
        return points.every((point) => point !== undefined)
          ? { points, ...(visibleKey !== undefined && { visibleKey }) }
          : { points: null }
      }
      const group = inGroups.get(item.id)
      if (group !== undefined)
        return { ...toPlace([group], group), groupKey: group }
      const record = (item.after ?? item.before)!
      if (record.type === 'node')
        return item.after || extraNodes.has(record.node.key)
          ? toPlace([record.node.key], item.after && record.node.key)
          : { points: null }
      const extra = extraEdges.get(EXTRA_EDGE + record.edge.key)
      if (!item.after)
        return extra
          ? toPlace([extra.sourceKey, extra.targetKey])
          : { points: null }
      const { provenance, edges } = view.snapshot
      const visibleKey = provenance.edges.find(({ sourceEdgeKeys }) =>
        (sourceEdgeKeys as readonly string[]).includes(record.edge.key)
      )?.visibleKey
      const edge = edges.find(({ key }) => key === visibleKey)
      return edge
        ? toPlace([edge.sourceKey, edge.targetKey], edge.key)
        : { points: null }
    }
  }
}

const NO_INTERACTION = Object.freeze({
  hoveredNodeId: null,
  hoveredEdgeId: null,
  selectedNodeIds: Object.freeze([]),
  selectedEdgeIds: Object.freeze([]),
  focusedNodeId: null,
  focusedEdgeId: null,
  highlightedNodeIds: Object.freeze([]),
  highlightedEdgeIds: Object.freeze([]),
  draggingNodeId: null
})

function without<T extends object, Key extends keyof T>(
  record: T,
  key: Key
): Omit<T, Key> {
  const copy = { ...record }
  delete copy[key]
  return copy
}

/** The sign goes to a corner that the app does not use. */
function withSign(
  badges: readonly NodeBadge[] = [],
  text: string,
  color: string
): readonly NodeBadge[] {
  const used = new Set(
    badges.map(({ position = 'top-right' }): string => position)
  )
  const position = CORNERS.find((corner) => !used.has(corner)) ?? 'top-right'
  return [...badges, { text, color, position }]
}

/** Mixes the background into the color, so that lines behind do not shine through. */
function paleNode(
  style: ResolvedNodeStyle,
  theme: ResolvedTheme
): ResolvedNodeStyle {
  const { fill, icon, image } = style
  const [color, ground] = [fill, theme.backgroundColor].map(parseOpaqueColor)
  return !color || !ground || icon || image
    ? { ...style, opacity: style.opacity * PALE_OPACITY }
    : { ...style, fill: rgbPaint(interpolateOpaqueColor(color, ground, PALE)) }
}

const faded = new WeakMap<object, { of: number; style: object }>()
/** The same object for the same style, because the renderer compares them. */
function fade<Style extends ResolvedNodeStyle | ResolvedEdgeStyle>(
  style: Style,
  opacity = 0.3
): Style {
  const known = faded.get(style)
  if (known?.of === opacity) return known.style as Style
  const next: Style = { ...style, opacity: style.opacity * opacity }
  Object.freeze(next)
  faded.set(style, { of: opacity, style: next })
  return next
}

type Paint<T> = (
  records: readonly T[],
  head: readonly T[],
  paint: (record: T) => T
) => readonly T[]

/** The painted records of the last picture. Only what differs is made again. */
function createLists<N, E>() {
  function createList<T extends object>(): Paint<T> {
    let base: readonly T[] | undefined
    let list: readonly T[] = []
    let count = 0
    const painted = new WeakMap<T, T>()
    return (records, head, paint) => {
      const paintOnce = (record: T) => {
        const known = painted.get(record)
        if (known) return known
        const next = paint(record)
        painted.set(record, next)
        return next
      }
      const { base: nextBase, changed, raised } = recordChanges(records)
      if (raised.length > 0) {
        const all = [...head, ...records.map(paintOnce)]
        prepareRecords(all)
        return all
      }
      if (base !== nextBase || count !== head.length) {
        // The items of the graph lie on top.
        const all = [...head, ...nextBase.map(paintOnce)]
        prepareRecords(all)
        base = nextBase
        list = all
        count = head.length
      }
      const replaced = new Map<number, T>()
      head.forEach((record, place) => {
        if (list[place] !== record) replaced.set(place, record)
      })
      for (const [place, record] of changed)
        replaced.set(place + count, paintOnce(record))
      return replaceRecords(list, replaced)
    }
  }
  const dims = new WeakMap<object, ResolvedLabelStyle>()
  return {
    nodes: createList<RenderNode<N>>(),
    edges: createList<RenderEdge<E>>(),
    texts: createList<RenderLabel>(),
    /** Records of items that the graph does not have. */
    extra: new Map<string, object>(),
    labels: new WeakMap<object, readonly RenderLabel[]>(),
    dim(
      style: ResolvedLabelStyle,
      dimmed: Partial<ResolvedLabelStyle> | undefined
    ): ResolvedLabelStyle {
      let next = dims.get(style)
      if (!next)
        dims.set(style, (next = Object.freeze({ ...style, ...dimmed })))
      return next
    }
  }
}
