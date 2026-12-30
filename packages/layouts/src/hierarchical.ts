import type { GraphId, Point } from '@graphspotlight/core'
import { graphlib } from '@dagrejs/dagre'

import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutLabelGeometry,
  LayoutNodePosition,
  LayoutPadding,
  LayoutRunContext,
  LayoutResult,
  LayoutSize
} from './types.js'
import {
  boundsFromGeometryBoxes,
  boundsFromPoints,
  freezeLayoutResult,
  freezePoint,
  validateFiniteNumber,
  validatePoint
} from './utils.js'
import { MAX_LABELED_NODES } from './edge-label-room.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import {
  arrangeTurnedGroups,
  findEdgeGroups,
  findTurnedGroups,
  type BoxDetails,
  type GroupDirections
} from './hierarchical-directions.js'
import { findEdgesToTurn } from './hierarchical-circles.js'
import { withDiagonals } from './hierarchical-diagonals.js'
import {
  createGroupTree,
  separateGroups,
  type GroupBranch
} from './hierarchical-groups.js'
import { layoutLayers } from './hierarchical-layers.js'
import {
  createLeafBlocks,
  enterBlock,
  foldGroups,
  foldLeaves,
  foldPrevious
} from './hierarchical-leaves.js'
import { guessPlaces, orderRanks } from './hierarchical-order.js'
import {
  routeOrthogonalEdges,
  type OrthogonalRoutes
} from './hierarchical-orthogonal.js'
import { groupFrames } from './hierarchical-groups.js'
import { packParts } from './hierarchical-packing.js'
import {
  placeAroundPins,
  planPins,
  type PinnedPlace,
  type PinPlacement
} from './hierarchical-pins.js'
import {
  arrangeHeld,
  findPins,
  moveToPins,
  moveWithPins,
  type ArrangedPart,
  type Part,
  type PinnedNodes,
  type PinnedPart
} from './hierarchical-held.js'
import {
  edgesLeadingBack,
  placeLikeBefore,
  readPreviousPicture,
  type PreviousPicture
} from './hierarchical-previous.js'
import { rankInTurns, rankNodes } from './hierarchical-ranks.js'
import {
  routeRankedEdges,
  type RankedBox,
  type RankedEdge
} from './hierarchical-routes.js'
import { wrapRows } from './hierarchical-rows.js'
import {
  directEdges,
  normalizeRules,
  resolveRules,
  type HierarchicalRuleOptions,
  type NodeRules
} from './hierarchical-rules.js'
import {
  groupEdges,
  normalizeSharedLines,
  type LineGroups,
  type SharedLines
} from './shared-lines.js'
import { isDue, runAtOnce, runInSlices, type Work } from './slices.js'

export const DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION = 'TB'
export const DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING = 80
export const DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING = 50
export const DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING = 20

/** Free space between two node names, and between an edge label and a node. */
const NAME_GAP = 12
const EDGE_LABEL_GAP = 12
/** Between a node and the name below it. */
const NAME_DISTANCE = 9
/** How far from a node its edges may have to run before labels fit. */
const MAX_FAN_SHARE = 0.5
/** How many times as wide as its label a fan has to be at the other end. */
const FAN_SPREAD = 2.2
/** One very long text must not stretch the whole picture. */
const MAX_LABEL_WIDTH = 320

/** How much more an edge of the main path counts than another one. */
const MAIN_PATH_WEIGHT = 8

const NO_PADDING: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

/** Half the default node size, for routes in a graph that was not measured. */
const UNMEASURED_NODE_RADIUS = 16

export type HierarchicalLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'

const DIRECTIONS: readonly string[] = ['TB', 'BT', 'LR', 'RL']

/**
 * `'direct'` draws a straight line where no node is in the way. `'orthogonal'`
 * draws right angles only, and edges from or to one node share a line.
 * `'octilinear'` does the same, with lines at 45 degrees instead of corners.
 */
export type HierarchicalLayoutEdgeRouting =
  'direct' | 'orthogonal' | 'octilinear'

export interface HierarchicalLayoutOptions {
  readonly direction?: HierarchicalLayoutDirection
  /**
   * A direction of its own for each open group that you name by its ID. Groups
   * without one follow the group around them, or `direction`. The rules below
   * then apply to the layers inside such a group on their own.
   */
  readonly groupDirections?: Readonly<
    Record<string, HierarchicalLayoutDirection>
  >
  readonly rankSpacing?: number
  readonly nodeSpacing?: number
  readonly edgeSpacing?: number
  /** Default `'direct'`, and `'orthogonal'` with `sharedLines`. */
  readonly edgeRouting?: HierarchicalLayoutEdgeRouting
  /**
   * Leads edges along one line as early as possible where they end at the same
   * node (`'target'`), or as long as possible where they start (`'source'`).
   * Lists of edges give a node several lines, for example one per kind of edge.
   * Each edge still has a part of its own. Of parallel edges, only the first one
   * joins the line. Needs right angles.
   */
  readonly sharedLines?: SharedLines
  /**
   * Arranges parts of the graph that no edge connects in rows, so that the
   * picture fits a screen. `false` places all of them side by side. Default
   * `true`. Has no effect in a graph with open groups.
   */
  readonly packComponents?: boolean
  /**
   * Arranges changed data like the picture before: nodes of a rank keep their
   * order, cycles their direction and separate parts their place, even when
   * another picture has fewer crossings. New nodes go next to their neighbors.
   * An engine run knows the picture before. Pass `previousPositions` to your own
   * calls of `run()`. Default `false`, so that the same graph always gets the
   * same picture. `center` then only applies to the first one.
   */
  readonly keepOrder?: boolean
  /**
   * Nodes that go into the first layer. Other nodes can be there as well. An
   * edge that leads to one of them runs backward.
   */
  readonly firstLayer?: readonly GraphId[]
  /** Nodes that go into the last layer. Their own edges run backward. */
  readonly lastLayer?: readonly GraphId[]
  /**
   * Lists of nodes that share a layer. An edge between two of them runs inside
   * the layer.
   */
  readonly sameLayer?: readonly (readonly GraphId[])[]
  /**
   * Lists of nodes that keep this order wherever they share a layer, from left
   * to right or from top to bottom. Wins over `keepOrder` and over fewer
   * crossings. With open groups, a group stays together even so.
   */
  readonly nodeOrder?: readonly (readonly GraphId[])[]
  /**
   * Nodes whose centers go on one straight line, for example the usual way
   * through a process. The rest of the graph makes room for them.
   */
  readonly mainPath?: readonly GraphId[]
  /**
   * When a node has more leaves than this, they form a block of several rows
   * with up to this many leaves each. A leaf has one edge. Leaves with an edge
   * label and leaves that a rule names stay outside. Off by default.
   */
  readonly maxLeavesPerLayer?: number
  /**
   * A graph with more layers than this continues in the next row, or in the
   * next column with `TB` and `BT`. Has no effect in a graph with open groups.
   * Off by default.
   */
  readonly maxLayersPerRow?: number
  readonly center?: Point
}

export interface ResolvedHierarchicalLayoutOptions {
  readonly firstLayer: readonly GraphId[]
  readonly lastLayer: readonly GraphId[]
  readonly sameLayer: readonly (readonly GraphId[])[]
  readonly nodeOrder: readonly (readonly GraphId[])[]
  readonly mainPath: readonly GraphId[]
  readonly maxLeavesPerLayer?: number
  readonly maxLayersPerRow?: number
  readonly direction: HierarchicalLayoutDirection
  readonly groupDirections?: Readonly<
    Record<string, HierarchicalLayoutDirection>
  >
  readonly rankSpacing: number
  readonly nodeSpacing: number
  readonly edgeSpacing: number
  readonly edgeRouting: HierarchicalLayoutEdgeRouting
  readonly sharedLines?: SharedLines
  readonly packComponents: boolean
  readonly keepOrder: boolean
  readonly center: Point
}

export class HierarchicalLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'hierarchical'
  readonly capabilities

  readonly options: ResolvedHierarchicalLayoutOptions

  constructor(options: HierarchicalLayoutOptions = {}) {
    this.options = normalizeHierarchicalLayoutOptions(options)
    this.capabilities = Object.freeze({
      abortSignal: true,
      nodeGeometry: 'optional' as const,
      measuresNodes: true,
      edgeRoutes: true,
      edgeRoutesByDefault: true,
      groups: true,
      labelRoom: true,
      labelPlacements: false,
      previousPositions: this.options.keepOrder
    })
  }

  get configurationKey(): string {
    return JSON.stringify(this.options)
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    return runAtOnce(this.around(snapshot, context))
  }

  /**
   * Returns the same result as `run`, and lets the page react to input and draw
   * in between. The engine uses it.
   */
  async runInSlices(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    // A class or an app that replaced `run` wants that one.
    if (this.run !== HierarchicalLayout.prototype.run)
      return this.run(snapshot, context)
    return runInSlices(
      this.around(snapshot, context),
      context?.signal,
      'The hierarchical layout was cancelled.'
    )
  }

  /** Arranges the graph around the pinned nodes, if there are any. */
  private *around(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Work<LayoutResult> {
    const usual = yield* this.work(snapshot, context)
    const pins = findPins(snapshot, context?.fixedNodes ?? [])
    if (pins.size === 0) return usual
    // The picture as it is may already fit, at least at another place.
    const moved = moveToPins(usual, pins)
    // The engine moves open groups to their pinned nodes.
    if (moved || context?.groups?.length) return moved ?? usual
    const { maxLayersPerRow } = this.options
    const layout =
      maxLayersPerRow === undefined
        ? this
        : new HierarchicalLayout({
            ...this.options,
            maxLayersPerRow: undefined
          })
    const guide =
      layout === this ? usual : yield* layout.work(snapshot, context)
    return yield* layout.place(snapshot, context, undefined, {
      places: pins,
      guide: readPreviousPicture(
        guide.positions,
        snapshot.nodes,
        this.options.direction
      )!
    })
  }

  private *work(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Work<LayoutResult> {
    const { direction, groupDirections, keepOrder, center } = this.options
    const edgeGroups = findEdgeGroups(context?.groups, snapshot.edges)
    const turned = findTurnedGroups(
      context?.groups,
      snapshot.nodes,
      direction,
      groupDirections,
      edgeGroups
    )
    if (context === undefined || turned.length === 0)
      return yield* this.place(snapshot, context)
    // As in every graph with open groups, nothing is packed or wrapped.
    const options: HierarchicalLayoutOptions = {
      ...this.options,
      packComponents: false,
      maxLayersPerRow: undefined,
      center: { x: 0, y: 0 }
    }
    return yield* arrangeTurnedGroups(snapshot, context, turned, edgeGroups, {
      direction,
      center,
      follows:
        keepOrder &&
        readPreviousPicture(
          context.previousPositions,
          snapshot.nodes,
          direction
        ) !== undefined,
      defaultSize: 2 * UNMEASURED_NODE_RADIUS,
      inside: (input, inner, direction) =>
        new HierarchicalLayout({ ...options, direction }).work(input, inner),
      around: (input, outer, details) =>
        new HierarchicalLayout(options).place(input, outer, details)
    })
  }

  /** Arranges the graph in one direction. */
  private *place(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext,
    details?: BoxDetails,
    pinned?: PinnedNodes
  ): Work<LayoutResult> {
    const geometrySnapshot =
      context?.geometry === undefined
        ? undefined
        : freezeLayoutGeometrySnapshot(context.geometry)
    const geometry = resolveNodeGeometry(snapshot, geometrySnapshot)
    if (context?.output?.labelPlacements === 'required') {
      throw new Error(
        'Hierarchical layout does not support required label placements.'
      )
    }
    const routeRequest = context?.output?.edgeRoutes ?? 'ignore'

    if (snapshot.nodes.length === 0) {
      const result = freezeLayoutResult([], null, geometrySnapshot?.provenance)
      return routeRequest === 'ignore' ? result : withRoutes(result, [])
    }

    if (isDue()) yield
    const groups = createGroupTree(context?.groups, snapshot.nodes)
    const labels = labelRoom(context?.labelSizes)
    const horizontal =
      this.options.direction === 'LR' || this.options.direction === 'RL'
    // Dagre places nodes that nobody measured as points. Boxes around them need
    // a size that is close to the drawn one.
    const pointSize = groups === undefined ? 1 : 2 * UNMEASURED_NODE_RADIUS
    const spreadsFans =
      !horizontal && snapshot.nodes.length <= MAX_LABELED_NODES
    const fanRoom = spreadsFans
      ? roomInFans(snapshot.edges, labels.edges)
      : new Map<string, number>()
    const boxes = new Map<string, NodeBox>()
    for (const { key } of snapshot.nodes) {
      const measured = geometry.get(key)
      const { width, height } = measured?.size ?? { width: 0, height: 0 }
      const padding = measured?.padding ?? NO_PADDING
      // The gap to the next node already has room for a part of a long name.
      const name =
        (Math.max(labels.names.get(key) ?? 0, fanRoom.get(key) ?? 0) +
          NAME_GAP -
          (horizontal ? this.options.rankSpacing : this.options.nodeSpacing)) /
        2
      const left = Math.max(width / 2 + padding.left, name)
      const right = Math.max(width / 2 + padding.right, name)
      const isPoint = geometrySnapshot === undefined
      boxes.set(key, {
        body: { width, height },
        padding,
        width: Math.max(
          isPoint ? pointSize : width + padding.left + padding.right,
          name > 0 ? left + right : 0
        ),
        height: isPoint ? pointSize : height + padding.top + padding.bottom,
        aside: name > 0 ? left - right : padding.left - padding.right,
        down: padding.top - padding.bottom
      })
    }

    if (isDue()) yield
    const previous = this.options.keepOrder
      ? readPreviousPicture(
          context?.previousPositions,
          snapshot.nodes,
          this.options.direction
        )
      : undefined

    const rules = resolveRules(this.options, snapshot.nodes)
    const lines = groupEdges(snapshot.edges, this.options.sharedLines)

    // Edges only connect nodes of one part, so each part gets its own picture.
    const parts =
      groups === undefined && this.options.packComponents
        ? connectedParts(snapshot, rules?.together)
        : [snapshot]
    const arrange = (part: Part, pins?: PinnedPart) =>
      this.arrange(
        part,
        boxes,
        labels.edges,
        spreadsFans ? labels.nameHeights : undefined,
        groups,
        previous,
        rules,
        lines,
        geometrySnapshot === undefined,
        routeRequest !== 'ignore',
        details,
        pins
      )
    const isHeld = ({ nodes }: Part) =>
      pinned !== undefined && nodes.some(({ key }) => pinned.places.has(key))
    const arranged: ArrangedPart[] = []
    for (const part of parts) {
      if (isDue()) yield
      if (!isHeld(part)) arranged.push((yield* arrange(part))!)
    }
    if (isDue()) yield
    const partGap = (this.options.nodeSpacing + this.options.rankSpacing) / 2
    if (pinned !== undefined) {
      const held = yield* arrangeHeld(
        parts.filter(isHeld),
        { ...pinned, labels },
        arrange,
        partGap / 4,
        horizontal ? 'y' : 'x'
      )
      arranged.push(...held)
      placeLikeBefore(arranged, previous ?? moveWithPins(pinned), partGap, held)
    } else if (previous !== undefined)
      placeLikeBefore(arranged, previous, partGap)
    else if (arranged.length > 1) packParts(arranged, partGap)
    const centers = new Map<string, Point>()
    const routes = new Map<string, readonly Point[]>()
    for (const part of arranged) {
      const { x, y } = part.moved
      for (const [key, center] of part.centers)
        centers.set(
          key,
          x === 0 && y === 0 ? center : { x: center.x + x, y: center.y + y }
        )
      for (const [key, points] of part.routes)
        routes.set(
          key,
          points.map((point) => ({ x: point.x + x, y: point.y + y }))
        )
    }

    const boundsOf = (place: (key: string) => Point) =>
      geometrySnapshot === undefined
        ? boundsFromPoints(snapshot.nodes.map(({ key }) => place(key)))
        : boundsFromGeometryBoxes(
            snapshot.nodes.map(({ key }) => ({
              position: place(key),
              size: boxes.get(key)!.body,
              padding: boxes.get(key)!.padding
            }))
          )
    const dagreBounds = boundsOf((key) => centers.get(key)!)

    if (dagreBounds === null) {
      return freezeLayoutResult([], null)
    }

    // A picture that follows another one stays where that one was.
    const isPlaced = previous !== undefined || pinned !== undefined
    const offsetX = !isPlaced
      ? this.options.center.x - (dagreBounds.minX + dagreBounds.maxX) / 2
      : 0
    const offsetY = !isPlaced
      ? this.options.center.y - (dagreBounds.minY + dagreBounds.maxY) / 2
      : 0
    const positions = snapshot.nodes.map(({ id, key }): LayoutNodePosition => {
      const { x, y } = centers.get(key)!
      return { id, key, position: { x: x + offsetX, y: y + offsetY } }
    })
    const placed = new Map(
      positions.map(({ key, position }) => [key, position])
    )

    const result = freezeLayoutResult(
      positions,
      boundsOf((key) => placed.get(key)!),
      geometrySnapshot?.provenance
    )
    if (routeRequest === 'ignore') return result
    // The engine compares both ends with the exact positions of this result.
    const ends = new Map(
      result.positions.map((item) => [item.key, item.position])
    )
    return withRoutes(
      result,
      snapshot.edges.flatMap((edge): LayoutEdgeRoute[] => {
        const points = routes.get(edge.key)
        if (points === undefined) return []
        return [
          Object.freeze({
            id: edge.id,
            key: edge.key,
            kind: 'polyline' as const,
            points: Object.freeze([
              ends.get(edge.sourceKey)!,
              ...points
                .slice(1, -1)
                .map(({ x, y }) =>
                  freezePoint({ x: x + offsetX, y: y + offsetY })
                ),
              ends.get(edge.targetKey)!
            ])
          })
        ]
      })
    )
  }

  /** Places connected nodes with Dagre and routes the edges between them. */
  private *arrange(
    part: Part,
    nodeBoxes: ReadonlyMap<string, NodeBox>,
    labels: ReadonlyMap<string, LayoutSize>,
    /** Only for a small graph from top to bottom or back. */
    nameHeights: ReadonlyMap<string, number> | undefined,
    allGroups: GroupBranch | undefined,
    allPrevious: PreviousPicture | undefined,
    rules: NodeRules | undefined,
    lines: ReadonlyMap<string, LineGroups>,
    isUnmeasured: boolean,
    wantsRoutes: boolean,
    details: BoxDetails | undefined,
    pinned: PinnedPart | undefined
  ): Work<ArrangedPart | undefined> {
    const { direction, rankSpacing, nodeSpacing, edgeSpacing } = this.options
    const { maxLeavesPerLayer, maxLayersPerRow } = this.options
    const horizontal = direction === 'LR' || direction === 'RL'
    const forward = direction === 'LR' || direction === 'TB' ? 1 : -1

    const pins = pinned?.places
    const bound = new Set([
      ...(rules?.together.flat() ?? []),
      ...(pins?.keys() ?? [])
    ])
    const blocks =
      maxLeavesPerLayer === undefined
        ? []
        : createLeafBlocks(part.nodes, part.edges, nodeBoxes, {
            perLayer: maxLeavesPerLayer,
            horizontal,
            forward,
            nodeSpacing,
            groups: allGroups,
            previous: allPrevious,
            isBound: (key) => bound.has(key),
            hasLabel: (key) => labels.has(key)
          })
    const hasBlocks = blocks.length > 0
    const { nodes, edges } = hasBlocks
      ? foldLeaves(part.nodes, part.edges, blocks)
      : part
    const groups =
      hasBlocks && allGroups ? foldGroups(allGroups, blocks) : allGroups
    const previous =
      hasBlocks && allPrevious ? foldPrevious(allPrevious, blocks) : allPrevious
    const boxes = hasBlocks
      ? new Map([
          ...nodeBoxes,
          ...blocks.map(({ key, width, height }): [string, NodeBox] => {
            const body = { width, height }
            return [
              key,
              { body, padding: NO_PADDING, ...body, aside: 0, down: 0 }
            ]
          })
        ])
      : nodeBoxes
    // By the keys that Dagre knows, for the nodes of this part only.
    const nodeOf = new Map(nodes.map(({ key }) => [dagreKey(key), key]))
    const inPart = (key: string | undefined) =>
      key !== undefined && nodeOf.has(dagreKey(key)) ? dagreKey(key) : undefined
    const setsLayer = (key: string) => {
      if (rules === undefined) return false
      const layer = rules.layerOf(key)
      return layer !== key || layer === rules.first || layer === rules.last
    }
    const rankRules = rules && {
      isNode: (key: string) => nodeOf.has(key),
      layerOf: (key: string) => dagreKey(rules.layerOf(nodeOf.get(key)!)),
      first: inPart(rules.first),
      last: inPart(rules.last)
    }
    // The places in rows do not tell which way a cycle ran.
    const guide =
      hasBlocks && pinned ? foldPrevious(pinned.guide, blocks) : pinned?.guide
    // The usual layers come back with the usual cycles.
    const cycles =
      (pinned?.keepsLayers ? undefined : guide) ??
      (maxLayersPerRow === undefined || groups !== undefined
        ? previous
        : undefined)
    const directed = rules && directEdges(nodes, edges, rules, cycles)
    const circles =
      groups && !rules && !pinned
        ? yield* findEdgesToTurn(groups, edges, cycles?.along)
        : undefined
    let leadsBack: ReadonlySet<(typeof edges)[number]> | undefined =
      directed?.back
    if (circles || cycles)
      leadsBack ??= new Set([
        ...(circles?.turned ?? []),
        ...(cycles
          ? edgesLeadingBack(
              nodes,
              edges.filter((edge) => !circles?.settled.has(edge)),
              cycles
            )
          : [])
      ])
    let level = directed?.level
    const mainSteps = new Set(
      rules?.mainPath.slice(1).flatMap((targetKey, index) => {
        const sourceKey = rules.mainPath[index]
        return [
          directedPair({ sourceKey, targetKey }),
          directedPair({ sourceKey: targetKey, targetKey: sourceKey })
        ]
      })
    )
    /** The middle of the box around a node, by its place in the layers. */
    const pinPlaces = new Map<string, PinnedPlace>()
    for (const { key } of pins ? nodes : []) {
      const pin = pins!.get(key)
      if (pin === undefined) continue
      const { aside, down } = boxes.get(key)!
      const x = pin.x - aside / 2
      const y = pin.y - down / 2
      pinPlaces.set(key, {
        along: (horizontal ? x : y) * forward,
        across: horizontal ? y : x
      })
    }
    /** Room for the names below the nodes, and a little more. */
    let leastGap = rankSpacing / 4
    if (pinned && !horizontal)
      leastGap += nodes.reduce(
        (most, { key }) =>
          Math.max(most, pinned.labels.nameHeights.get(key) ?? 0),
        0
      )
    const plan =
      pinned && !pinned.keepsLayers
        ? yield* planPins({
            keys: nodes.map(({ key }) => key),
            pins: pinPlaces,
            lengthOf: (key) => {
              const { body, padding, width, height } = boxes.get(key)!
              return horizontal
                ? Math.max(
                    width,
                    body.width + padding.left + padding.right,
                    (pinned.labels.names.get(key) ?? 0) + NAME_GAP
                  )
                : height
            },
            labelLength: edges.reduce((most, { key }) => {
              const size = labels.get(key)
              return size
                ? Math.max(most, horizontal ? size.width : size.height)
                : most
            }, 0),
            leastGap,
            layerGap: rankSpacing,
            isCareful: pinned.isCareful ?? false,
            edges,
            weightOf: (edge) =>
              mainSteps.has(directedPair(edge)) ? MAIN_PATH_WEIGHT : 1,
            layerOf: rules?.layerOf ?? ((key) => key),
            first: rules?.first,
            last: rules?.last,
            back: leadsBack ?? new Set<(typeof edges)[number]>()
          })
        : undefined
    if (plan) {
      leadsBack = plan.back
      level = plan.level
    }
    const isLevel = (edge: (typeof edges)[number]) => level?.has(edge) ?? false
    const graph = new graphlib.Graph({
      multigraph: true
    })
    graph.setGraph({
      rankdir: direction,
      // Dagre also takes a function here, which its types leave out.
      ranker: ((ranked: graphlib.Graph) =>
        rankNodes(ranked, rankRules)) as unknown as string,
      ranksep: rankSpacing,
      nodesep: nodeSpacing,
      edgesep: edgeSpacing
    })
    if (isDue()) yield
    for (const { key } of nodes) {
      const { width, height } = boxes.get(key)!
      const room = details?.rooms.get(key)
      graph.setNode(dagreKey(key), { width, height, ...(room && { room }) })
    }

    // Dagre can leave parallel edge routing nodes unpositioned, so project each
    // directed pair as one edge with the combined weight of its original
    // unit-weight edges. Routes of parallel edges are spread apart afterwards.
    const dagreEdges = new Map<
      string,
      {
        weight: number
        width?: number
        height?: number
        labelpos?: 'c'
        points?: readonly Point[]
      }
    >()
    const fans = countLabeledEdges(edges, labels)
    if (isDue()) yield
    /**
     * How much the gap between two rows has to grow for a label that must stay
     * clear of the name below the upper node. Edges that meet at a node only
     * have room side by side at some distance from it.
     */
    const roomBesideNames = (
      edge: (typeof edges)[number],
      { width, height }: LayoutSize
    ): number => {
      if (!nameHeights) return 0
      const ends = [edge.sourceKey, edge.targetKey]
      if (leadsBack?.has(edge)) ends.reverse()
      if (forward === -1) ends.reverse()
      const [upper, lower] = ends.map((key) => boxes.get(key)!)
      const name = nameHeights.get(ends[0]) ?? 0
      const above = upper.height / 2 + name + (height + EDGE_LABEL_GAP) / 2
      const below = lower.height / 2 + (height + EDGE_LABEL_GAP) / 2
      const shareOf = (hub: string, other: NodeBox) =>
        (fans.get(hub) ?? 0) < 2
          ? 0
          : Math.min(
              MAX_FAN_SHARE,
              (width + EDGE_LABEL_GAP / 2) / (other.width + nodeSpacing)
            )
      const distance = Math.max(
        above + below,
        below / (1 - shareOf(ends[0], lower)),
        above / (1 - shareOf(ends[1], upper))
      )
      return distance - rankSpacing - (upper.height + lower.height) / 2
    }
    for (const edge of edges) {
      if (isDue()) yield
      // Dagre only knows edges between two layers.
      if (isLevel(edge)) continue
      const pair = directedPair(edge)
      let label = dagreEdges.get(pair)
      if (label === undefined) {
        label = { weight: mainSteps.has(pair) ? MAIN_PATH_WEIGHT : 1 }
        dagreEdges.set(pair, label)
        const ends = [dagreKey(edge.sourceKey), dagreKey(edge.targetKey)]
        if (leadsBack?.has(edge)) ends.reverse()
        graph.setEdge(ends[0], ends[1], label, dagreKey(edge.key))
      } else {
        label.weight++
      }
      const size = labels.get(edge.key)
      if (size === undefined || edge.sourceKey === edge.targetKey) continue
      // The gap between two ranks already has room for a part of the label.
      const free = rankSpacing - 2 * EDGE_LABEL_GAP
      label.labelpos = 'c'
      label.width = Math.max(
        label.width ?? 0,
        horizontal ? size.width - free : size.width
      )
      label.height = Math.max(
        label.height ?? 0,
        horizontal ? size.height : size.height - free,
        roomBesideNames(edge, size)
      )
    }

    if (isDue()) yield
    const inputIndexes = new Map(
      nodes.map(({ key }, index) => [dagreKey(key), index])
    )
    const inputIndex = (key: string) => inputIndexes.get(key)
    const wished =
      guide &&
      wishNear(
        nodes,
        edges,
        guide,
        pinPlaces,
        boxes,
        horizontal ? 'down' : 'aside'
      )
    const previousPlaces =
      (plan && wished) ??
      (previous &&
        new Map(nodes.map(({ key }) => [dagreKey(key), previous.across(key)])))
    const previousPlace =
      previousPlaces && ((key: string) => previousPlaces.get(key))
    const orderRules = (rules || level?.size) && {
      order: (rules?.order ?? [])
        .map((list) => list.flatMap((key) => inPart(key) ?? []))
        .filter((list) => list.length > 1),
      level: edges
        .filter(isLevel)
        .map(
          ({ sourceKey, targetKey }) =>
            [dagreKey(sourceKey), dagreKey(targetKey)] as const
        )
    }
    let placement: PinPlacement | undefined
    if (nodes.length > 1)
      yield* layoutLayers(graph, {
        *rank(ranked) {
          if (plan)
            for (const key of ranked.nodes())
              ranked.node(key).rank = plan.rankOf.get(nodeOf.get(key)!) ?? 0
          else yield* rankInTurns(ranked, rankRules)
        },
        order: (ranked, tree, groupSearch) =>
          orderRanks(
            ranked,
            inputIndex,
            previousPlace,
            orderRules || undefined,
            plan && ((key) => pinPlaces.has(nodeOf.get(key)!)),
            tree,
            groupSearch
          ),
        place:
          wished &&
          function* (layers, ways) {
            placement = yield* placeAroundPins(layers, ways, {
              pins: new Map(
                [...pinPlaces].map(([key, pin]) => [dagreKey(key), pin])
              ),
              layers: plan?.layers,
              leastGap,
              isCareful: pinned!.isCareful ?? false,
              wished: (key) => wished.get(key)!,
              layerGap: rankSpacing,
              nodeGap: nodeSpacing,
              edgeGap: edgeSpacing,
              pullsStraight: mainSteps.size > 0
            })
          },
        groups: groups && {
          tree: groups,
          apart: nodes.every(({ key }) => !setsLayer(key)),
          nodeKey: (key) => nodeOf.get(key)!,
          previousPlace,
          order: orderRules ? orderRules.order : undefined
        }
      })
    else {
      const only = graph.node(dagreKey(nodes[0].key))
      only.x = only.width / 2
      only.y = only.height / 2
    }

    if (wished && nodes.length > 1 && placement === undefined) return undefined
    if (isDue()) yield
    const mainPath =
      rules?.mainPath.filter((key) => inPart(key) !== undefined) ?? []
    const isMoved = mainPath.length > 1 && !pinned
    if (isMoved)
      separateGroups(
        groups ?? {
          id: '',
          padding: NO_PADDING,
          groups: [],
          nodeKeys: nodes.map(({ key }) => key)
        },
        new Map(nodes.map(({ key }) => [key, graph.node(dagreKey(key))])),
        edges,
        {
          horizontal,
          rankSpacing,
          nodeSpacing,
          keepRanks: groups === undefined,
          order: rules?.order.map((list) =>
            list.filter((key) => inPart(key) !== undefined)
          ),
          path:
            mainPath.length > 1
              ? {
                  keys: mainPath,
                  offset: (key) =>
                    boxes.get(key)![horizontal ? 'down' : 'aside'] / 2,
                  room: edgeSpacing / 2
                }
              : undefined
        }
      )

    const centers = new Map(
      nodes.map(({ key }) => {
        const position = graph.node(dagreKey(key))
        if (
          !position ||
          !Number.isFinite(position.x) ||
          !Number.isFinite(position.y)
        ) {
          throw new Error(`Hierarchical layout did not position node ${key}.`)
        }
        const { aside, down } = boxes.get(key)!
        return [
          key,
          pins?.get(key) ?? {
            x: position.x + aside / 2,
            y: position.y + down / 2
          }
        ] as const
      })
    )

    if (isDue()) yield
    const diameter =
      2 * Math.min(UNMEASURED_NODE_RADIUS, nodeSpacing / 3, rankSpacing / 5)
    const unmeasured = { width: diameter, height: diameter }
    const blockKeys = new Set(blocks.map(({ key }) => key))
    const rankedBoxes = nodes.map(({ key }): RankedBox => {
      const { x, y, width, height } = graph.node(dagreKey(key))
      const isPoint = isUnmeasured && !blockKeys.has(key)
      return {
        key,
        box: { x, y },
        boxSize: isPoint ? unmeasured : { width, height },
        center: centers.get(key)!,
        bodySize: isPoint ? unmeasured : boxes.get(key)!.body,
        isGroup: details?.rooms.has(key) ?? false
      }
    })
    const wrap =
      maxLayersPerRow !== undefined && groups === undefined && nodes.length > 1
    let routes: ReadonlyMap<string, readonly Point[]> = new Map()
    if (wantsRoutes || wrap) {
      const pointsOf = (edge: (typeof edges)[number]) => {
        if (isLevel(edge)) return []
        const points = dagreEdges.get(directedPair(edge))?.points
        return points && leadsBack?.has(edge) ? [...points].reverse() : points
      }
      const acrossOf = (key: string, port: number | undefined) =>
        port === undefined
          ? undefined
          : centers.get(key)![horizontal ? 'y' : 'x'] + port
      const rankedEdges = edges.map((edge): RankedEdge => {
        const { key, sourceKey, targetKey } = edge
        const ports = details?.ports.get(key)
        return {
          key,
          sourceKey,
          targetKey,
          points: pointsOf(edge),
          isMain: mainSteps.has(directedPair(edge)),
          ...lines.get(key),
          sourcePort: acrossOf(sourceKey, ports?.source),
          targetPort: acrossOf(targetKey, ports?.target)
        }
      })
      for (const { key, outward, channels } of blocks) {
        // One edge to each channel instead of the one that Dagre knows.
        const at = rankedEdges.findIndex((edge) => edge.key === key)
        const across = centers.get(key)![horizontal ? 'y' : 'x']
        rankedEdges.splice(
          at,
          1,
          ...[...new Set(channels.values())].map((channel): RankedEdge => ({
            ...rankedEdges[at],
            key: channelKey(key, channel),
            [outward ? 'targetPort' : 'sourcePort']: across + channel
          }))
        )
      }
      const isOrthogonal = this.options.edgeRouting !== 'direct'
      const routeOptions = {
        horizontal,
        rankSpacing,
        edgeSpacing,
        moved: isMoved,
        fixed: pinned !== undefined,
        frames: groups && groupFrames(groups, rankedBoxes, details?.rooms)
      }
      const route = function* (
        ranked: readonly RankedBox[],
        between: readonly RankedEdge[],
        moved = isMoved
      ): Work<OrthogonalRoutes> {
        const options = { ...routeOptions, moved }
        if (isOrthogonal)
          return yield* routeOrthogonalEdges(ranked, between, options)
        const routes = yield* routeRankedEdges(ranked, between, options)
        return { routes, shift: () => 0 }
      }
      if (isDue()) yield
      const rows = wrap
        ? yield* wrapRows(
            rankedBoxes,
            rankedEdges,
            (ranked, between) => route(ranked, between, true),
            {
              horizontal,
              forward,
              maxLayers: maxLayersPerRow,
              rankSpacing,
              nodeSpacing,
              edgeSpacing
            }
          )
        : undefined
      if (rows !== undefined) {
        routes = rows.routes
        for (const [key, { x, y }] of centers) {
          const by = rows.moved(key)
          centers.set(key, { x: x + by.x, y: y + by.y })
        }
      } else if (wantsRoutes) {
        const routed = yield* route(rankedBoxes, rankedEdges)
        routes = routed.routes
        for (const [key, { x, y }] of centers) {
          const shift = routed.shift(key)
          centers.set(
            key,
            horizontal ? { x: x + shift, y } : { x, y: y + shift }
          )
        }
      }
      if (this.options.edgeRouting === 'octilinear')
        routes = yield* withDiagonals(
          routes,
          rankedEdges,
          rankedBoxes.map(({ key, bodySize }) => ({
            key,
            center: centers.get(key)!,
            size: bodySize
          })),
          edgeSpacing,
          // The nodes can have moved apart to make room for the lines.
          groups &&
            groupFrames(
              groups,
              rankedBoxes.map(({ key, box, boxSize, center }) => {
                const { x, y } = centers.get(key)!
                return {
                  key,
                  box: { x: box.x + x - center.x, y: box.y + y - center.y },
                  boxSize
                }
              }),
              details?.rooms
            )
        )
      // Edges arrive at the top, where a renderer draws its own loops.
      if (!horizontal)
        routes = new Map([
          ...routeLoopsBeside(
            edges,
            new Map(
              rankedBoxes.map(({ key, bodySize }) => [
                key,
                { center: centers.get(key)!, size: bodySize }
              ])
            ),
            nodeSpacing
          ),
          ...routes
        ])
    }

    if (isDue()) yield
    if (hasBlocks) {
      const allRoutes = new Map(routes)
      for (const block of blocks) {
        const { key, parentKey, outward, leafKeys, edgeKeys } = block
        const center = centers.get(key)!
        const parent = centers.get(parentKey)!
        leafKeys.forEach((leafKey, index) => {
          const { aside, down } = boxes.get(leafKey)!
          const place = block.places.get(leafKey)!
          const leaf = {
            x: center.x + place.x + aside / 2,
            y: center.y + place.y + down / 2
          }
          centers.set(leafKey, leaf)
          const channel = block.channels.get(leafKey)!
          const found = routes.get(channelKey(key, channel))
          const points = enterBlock(
            found === undefined
              ? [parent, center]
              : outward
                ? found
                : [...found].reverse(),
            { center, width: block.width, height: block.height },
            channel,
            leaf,
            { horizontal, rankSpacing }
          )
          allRoutes.set(edgeKeys[index], outward ? points : points.reverse())
        })
        for (const channel of block.channels.values())
          allRoutes.delete(channelKey(key, channel))
      }
      for (const { key } of blocks) centers.delete(key)
      routes = allRoutes
    }

    let left = Infinity
    let top = Infinity
    let right = -Infinity
    let bottom = -Infinity
    const include = ({ x, y }: Point, width = 0, height = 0) => {
      left = Math.min(left, x - width / 2)
      right = Math.max(right, x + width / 2)
      top = Math.min(top, y - height / 2)
      bottom = Math.max(bottom, y + height / 2)
    }
    for (const [key, { x, y }] of centers) {
      const { aside, down, width, height } = boxes.get(key)!
      include({ x: x - aside / 2, y: y - down / 2 }, width, height)
    }
    for (const points of routes.values())
      for (const point of points) include(point)
    return {
      centers,
      routes,
      box: { x: left, y: top, width: right - left, height: bottom - top },
      moved: { x: 0, y: 0 },
      ...(placement && { placement })
    }
  }
}

/** The room of a node and where the center of its body lies in it. */
interface NodeBox {
  readonly body: LayoutSize
  readonly padding: LayoutPadding
  readonly width: number
  readonly height: number
  readonly aside: number
  readonly down: number
}

/**
 * Where every node would like to be across the layers: as far from where it was
 * without pins as the pinned nodes near it.
 */
function wishNear(
  nodes: readonly { readonly key: string }[],
  edges: readonly { readonly sourceKey: string; readonly targetKey: string }[],
  guide: PreviousPicture,
  pins: ReadonlyMap<string, PinnedPlace>,
  boxes: ReadonlyMap<string, NodeBox>,
  side: 'aside' | 'down'
): ReadonlyMap<string, number> {
  const moved = guessPlaces(
    {
      nodes: () => nodes.map(({ key }) => key),
      edges: () =>
        edges.map(({ sourceKey, targetKey }) => ({
          v: sourceKey,
          w: targetKey
        }))
    } as unknown as graphlib.Graph,
    (key) => {
      const pin = pins.get(key)
      return pin && pin.across + boxes.get(key)![side] / 2 - guide.across(key)!
    }
  )
  return new Map(
    nodes.map(({ key }) => [
      dagreKey(key),
      guide.across(key)! - boxes.get(key)![side] / 2 + (moved.get(key) ?? 0)
    ])
  )
}

function channelKey(blockKey: string, channel: number): string {
  return `${blockKey}${channel}`
}

/**
 * Splits a graph into parts without an edge between them, in input order. Nodes
 * in one of the lists stay together as well.
 */
function connectedParts(
  { nodes, edges }: Part,
  together: readonly (readonly string[])[] = []
): Part[] {
  const partOf = new Map<string, number>()
  const near = new Map(nodes.map(({ key }) => [key, [] as string[]]))
  for (const { sourceKey, targetKey } of edges) {
    near.get(sourceKey)!.push(targetKey)
    near.get(targetKey)!.push(sourceKey)
  }
  for (const list of together)
    list.slice(1).forEach((key, index) => {
      near.get(list[index])!.push(key)
      near.get(key)!.push(list[index])
    })
  let count = 0
  for (const { key: first } of nodes) {
    if (partOf.has(first)) continue
    const open = [first]
    partOf.set(first, count)
    while (open.length > 0)
      for (const key of near.get(open.pop()!)!)
        if (!partOf.has(key)) {
          partOf.set(key, count)
          open.push(key)
        }
    count++
  }
  if (count < 2) return [{ nodes, edges }]
  const parts = Array.from({ length: count }, () => ({
    nodes: [] as Part['nodes'][number][],
    edges: [] as Part['edges'][number][]
  }))
  for (const node of nodes) parts[partOf.get(node.key)!].nodes.push(node)
  for (const edge of edges) parts[partOf.get(edge.sourceKey)!].edges.push(edge)
  return parts
}

/** For every node, how many of its edges have a label. */
function countLabeledEdges(
  edges: readonly Pick<
    Part['edges'][number],
    'key' | 'sourceKey' | 'targetKey'
  >[],
  labels: ReadonlyMap<string, LayoutSize>
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  if (labels.size === 0) return counts
  for (const { key, sourceKey, targetKey } of edges)
    if (labels.has(key))
      for (const end of [sourceKey, targetKey])
        counts.set(end, (counts.get(end) ?? 0) + 1)
  return counts
}

/**
 * Edges that meet at a node spread out from there. For their labels to lie side
 * by side about halfway, the nodes at the other ends need more room.
 */
function roomInFans(
  edges: LayoutInput['edges'],
  labels: ReadonlyMap<string, LayoutSize>
): ReadonlyMap<string, number> {
  const fans = countLabeledEdges(edges, labels)
  const room = new Map<string, number>()
  for (const { key, sourceKey, targetKey } of edges) {
    const width = (labels.get(key)?.width ?? 0) * FAN_SPREAD
    for (const [hub, end] of [
      [sourceKey, targetKey],
      [targetKey, sourceKey]
    ])
      if (fans.get(hub)! > 1) room.set(end, Math.max(width, room.get(end) ?? 0))
  }
  return room
}

/** Sizes of node names and edge labels, by the key of their owner. */
function labelRoom(sizes: readonly LayoutLabelGeometry[] = []): {
  readonly names: ReadonlyMap<string, number>
  /** With the distance to the node. */
  readonly nameHeights: ReadonlyMap<string, number>
  readonly edges: ReadonlyMap<string, LayoutSize>
} {
  const names = new Map<string, number>()
  const nameHeights = new Map<string, number>()
  const edges = new Map<string, LayoutSize>()
  for (const { ownerType, ownerKey, size, padding } of sizes) {
    const width = Math.min(
      MAX_LABEL_WIDTH,
      size.width + padding.left + padding.right
    )
    const height = size.height + padding.top + padding.bottom
    if (ownerType === 'node') {
      names.set(ownerKey, Math.max(width, names.get(ownerKey) ?? 0))
      nameHeights.set(
        ownerKey,
        Math.max(height + NAME_DISTANCE, nameHeights.get(ownerKey) ?? 0)
      )
    } else {
      const before = edges.get(ownerKey) ?? { width: 0, height: 0 }
      edges.set(ownerKey, {
        width: Math.max(width, before.width),
        height: Math.max(height, before.height)
      })
    }
  }
  return { names, nameHeights, edges }
}

/** World units from a node to its loop, and from one loop to the next. */
const LOOP_REACH = 24
const LOOP_SPACING = 10
/** Half the opening of the outermost loop, at most. */
const LOOP_HALF_HEIGHT = 16

/** Loops beside their node: the first one right, the second one left. */
function routeLoopsBeside(
  edges: readonly {
    readonly key: string
    readonly sourceKey: string
    readonly targetKey: string
  }[],
  nodes: ReadonlyMap<
    string,
    { readonly center: Point; readonly size: { width: number; height: number } }
  >,
  nodeSpacing: number
): Map<string, readonly Point[]> {
  const loops = new Map<string, string[]>()
  for (const { key, sourceKey, targetKey } of edges)
    if (sourceKey === targetKey) {
      const keys = loops.get(sourceKey)
      if (keys) keys.push(key)
      else loops.set(sourceKey, [key])
    }
  const routes = new Map<string, readonly Point[]>()
  for (const [nodeKey, keys] of loops) {
    const { center, size } = nodes.get(nodeKey)!
    const half = Math.min(LOOP_HALF_HEIGHT, size.height * 0.3)
    if (!(half > 0)) continue
    keys.forEach((key, index) => {
      const side = index % 2 === 0 ? 1 : -1
      const count = Math.ceil((keys.length - (index % 2)) / 2)
      const place = Math.floor(index / 2) + 1
      // The outermost loop stays clear of the next node.
      const outer = Math.min(
        LOOP_REACH + LOOP_SPACING * (count - 1),
        nodeSpacing * 0.7
      )
      const spacing = Math.min(LOOP_SPACING, outer / count)
      const x =
        center.x + side * (size.width / 2 + outer - spacing * (count - place))
      const y = (half * place) / count
      routes.set(key, [
        center,
        { x: center.x, y: center.y - y },
        { x, y: center.y - y },
        { x, y: center.y + y },
        { x: center.x, y: center.y + y },
        center
      ])
    })
  }
  return routes
}

function withRoutes(
  result: LayoutResult,
  routes: readonly LayoutEdgeRoute[]
): LayoutResult {
  return Object.freeze({
    ...result,
    edgeRoutes: Object.freeze({
      mode: 'replace' as const,
      items: Object.freeze(routes)
    })
  })
}

function directedPair(edge: {
  readonly sourceKey: string
  readonly targetKey: string
}): string {
  return JSON.stringify([edge.sourceKey, edge.targetKey])
}

/**
 * Dagre stores nodes in plain objects, where a key such as "constructor" or
 * "__proto__" reaches the object prototype. Only integer keys stay as they
 * are: they are safe, and objects list them in numeric order.
 */
function dagreKey(key: string): string {
  return /^(?:0|[1-9]\d*)$/.test(key) ? key : `n:${key}`
}

function resolveNodeGeometry<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  geometry: LayoutGeometrySnapshot | undefined
): Map<string, LayoutGeometrySnapshot['nodes'][number]> {
  if (geometry === undefined) return new Map()
  if (geometry.units !== 'world') {
    throw new Error('Hierarchical layout geometry units must be "world".')
  }
  if (geometry.provenance.graphVersion !== snapshot.version) {
    throw new Error(
      'Hierarchical layout geometry graph version does not match the layout input.'
    )
  }
  const snapshotNodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const resolved = new Map<string, LayoutGeometrySnapshot['nodes'][number]>()
  for (const node of geometry.nodes) {
    const source = snapshotNodes.get(node.key)
    if (source === undefined || source.id !== node.id) {
      throw new Error(
        `Hierarchical layout geometry references unknown node ${JSON.stringify(node.id)}.`
      )
    }
    if (resolved.has(node.key)) {
      throw new Error(
        `Hierarchical layout geometry contains duplicate node key ${JSON.stringify(node.key)}.`
      )
    }
    resolved.set(node.key, node)
  }
  return resolved
}

/**
 * Creates a layered layout for directed graphs, such as dependencies and
 * processes. An edge that would pass behind another node gets bend points and
 * goes through the gaps between the nodes. Set `output: { edgeRoutes:
 * 'ignore' }` for a run to draw straight lines. Open groups get room for their
 * boxes, which contain only their own nodes.
 *
 * Siblings keep the order of the input unless another order has fewer
 * crossings. Unconnected parts of the graph are packed in rows. An engine run
 * also keeps room for node names and edge labels.
 */
export function createHierarchicalLayout<
  NodeData = unknown,
  EdgeData = unknown
>(
  options: HierarchicalLayoutOptions = {}
): HierarchicalLayout<NodeData, EdgeData> {
  return new HierarchicalLayout<NodeData, EdgeData>(options)
}

function normalizeHierarchicalLayoutOptions(
  options: HierarchicalLayoutOptions
): ResolvedHierarchicalLayoutOptions {
  const direction = options.direction ?? DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION
  const rankSpacing =
    options.rankSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING
  const nodeSpacing =
    options.nodeSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING
  const edgeSpacing =
    options.edgeSpacing ?? DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING
  const center = options.center ?? { x: 0, y: 0 }

  if (!DIRECTIONS.includes(direction)) {
    throw new TypeError(
      'Hierarchical layout direction must be one of TB, BT, LR, or RL.'
    )
  }

  const groupDirections = normalizeGroupDirections(options.groupDirections)
  const sharedLines = normalizeSharedLines(
    options.sharedLines,
    'Hierarchical layout'
  )
  const edgeRouting =
    options.edgeRouting ?? (sharedLines ? 'orthogonal' : 'direct')
  if (!['direct', 'orthogonal', 'octilinear'].includes(edgeRouting)) {
    throw new TypeError(
      'Hierarchical layout edgeRouting must be "direct", "orthogonal" or "octilinear".'
    )
  }
  if (sharedLines && edgeRouting === 'direct')
    throw new TypeError(
      'Hierarchical layout sharedLines needs edgeRouting "orthogonal" or "octilinear".'
    )
  const packComponents = options.packComponents ?? true
  if (typeof packComponents !== 'boolean') {
    throw new TypeError('Hierarchical layout packComponents must be a boolean.')
  }
  const keepOrder = options.keepOrder ?? false
  if (typeof keepOrder !== 'boolean') {
    throw new TypeError('Hierarchical layout keepOrder must be a boolean.')
  }

  const { maxLeavesPerLayer, maxLayersPerRow } = options
  const rules: HierarchicalRuleOptions = normalizeRules(options)

  validateCount(maxLeavesPerLayer, 1, 'maxLeavesPerLayer')
  validateCount(maxLayersPerRow, 2, 'maxLayersPerRow')
  validatePositiveSpacing(rankSpacing, 'rank spacing')
  validatePositiveSpacing(nodeSpacing, 'node spacing')
  validatePositiveSpacing(edgeSpacing, 'edge spacing')
  validatePoint(center, 'Hierarchical layout center')

  return Object.freeze({
    direction,
    ...(groupDirections && { groupDirections }),
    rankSpacing,
    nodeSpacing,
    edgeSpacing,
    edgeRouting,
    ...(sharedLines && { sharedLines }),
    packComponents,
    keepOrder,
    ...rules,
    ...(maxLeavesPerLayer !== undefined && { maxLeavesPerLayer }),
    ...(maxLayersPerRow !== undefined && { maxLayersPerRow }),
    center: Object.freeze({ x: center.x, y: center.y })
  })
}

/** Sorted, so that the same directions always give the same configuration. */
function normalizeGroupDirections(
  directions: GroupDirections | undefined
): GroupDirections | undefined {
  if (directions === undefined) return undefined
  if (typeof directions !== 'object' || directions === null)
    throw new TypeError(
      'Hierarchical layout groupDirections must be an object with group IDs as keys.'
    )
  const entries = Object.entries(directions)
  for (const [id, direction] of entries)
    if (!DIRECTIONS.includes(direction))
      throw new TypeError(
        `Hierarchical layout direction of group ${JSON.stringify(id)} must be one of TB, BT, LR, or RL.`
      )
  if (entries.length === 0) return undefined
  return Object.freeze(
    Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)))
  )
}

function validateCount(
  value: number | undefined,
  least: number,
  name: string
): void {
  if (value !== undefined && !(Number.isInteger(value) && value >= least))
    throw new RangeError(
      `Hierarchical layout ${name} must be a whole number of at least ${least}.`
    )
}

function validatePositiveSpacing(value: number, name: string): void {
  validateFiniteNumber(value, `Hierarchical layout ${name}`)

  if (value <= 0) {
    throw new RangeError(`Hierarchical layout ${name} must be greater than 0.`)
  }
}
