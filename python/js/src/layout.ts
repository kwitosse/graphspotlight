import { createGraphStore } from '@graphspotlight/core'
import type {
  FlowLayout,
  GraphLayout,
  LaneTableLayout,
  RegionLayout
} from '@graphspotlight/layouts'
import {
  createArcLayout,
  createAutoLayout,
  createBalloonLayout,
  createChordLayout,
  createCirclePackLayout,
  createCircularLayout,
  createClusterLayout,
  createColumnsLayout,
  createConcentricLayout,
  createDendrogramLayout,
  createFamilyTreeLayout,
  createFishboneLayout,
  createForceAtlasLayout,
  createGridLayout,
  createHierarchicalLayout,
  createHiveLayout,
  createHoneycombLayout,
  createIndentedLayout,
  createInitialLayout,
  createLaneTable,
  createLaneTableLayout,
  createLineageLayout,
  createMindMapLayout,
  createOrganicLayout,
  createOrgChartLayout,
  createOrthogonalLayout,
  createRadialLayout,
  createSankeyLayout,
  createScatterLayout,
  createSnakeLayout,
  createSpiralLayout,
  createStressLayout,
  createSwimlaneLayout,
  createTimelineLayout,
  createTreeLayout,
  createTreemapLayout
} from '@graphspotlight/layouts'
import type { EdgeData, GraphData, NodeData, Options, Values } from './model'

export interface Size {
  readonly width: number
  readonly height: number
}
type Layout = GraphLayout<NodeData, EdgeData>
/** The layouts can report areas or bands that belong to their picture. */
export type Arrangement = Layout &
  Partial<
    Pick<RegionLayout, 'getRegions'> &
      Pick<LaneTableLayout, 'getGeometry'> &
      Pick<FlowLayout, 'getFlows' | 'getArcs'> & {
        /** How large the last run wants to have the circle of each node. */
        getRadii(): ReadonlyMap<string, number>
      }
  >

// Beyond this, the picture shows the structure and not each name.
export const LARGE_NODES = 250

/** The layouts that take their options as they are. Python checks them. */
const CREATE = {
  arc: createArcLayout,
  balloon: createBalloonLayout,
  chord: createChordLayout,
  clusters: createClusterLayout,
  columns: createColumnsLayout,
  dendrogram: createDendrogramLayout,
  family_tree: createFamilyTreeLayout,
  fishbone: createFishboneLayout,
  force_atlas: createForceAtlasLayout,
  hive: createHiveLayout,
  honeycomb: createHoneycombLayout,
  lineage: createLineageLayout,
  mind_map: createMindMapLayout,
  org_chart: createOrgChartLayout,
  organic: createOrganicLayout,
  orthogonal: createOrthogonalLayout,
  sankey: createSankeyLayout,
  scatter: createScatterLayout,
  snake: createSnakeLayout,
  spiral: createSpiralLayout,
  stress: createStressLayout,
  swimlanes: createSwimlaneLayout,
  timeline: createTimelineLayout,
  treemap: createTreemapLayout
} as unknown as Readonly<Record<string, (options: Values) => Arrangement>>

export type LayoutName =
  | 'force'
  | 'auto'
  | 'layers'
  | 'tree'
  | 'circle'
  | 'circle_pack'
  | 'rings'
  | 'concentric'
  | 'grid'
  | 'table'
  | (string & {})

/** Whether each place has a meaning, so that a drag would make it wrong. */
export const hasFixedPlaces = ({ layout }: Options): boolean =>
  /^(columns|swimlanes|table|timeline|clusters|treemap|scatter)$/.test(layout)

/** Whether nodes need room for their real size. The first five have their own. */
export const needsSizes = ({ layout }: Options): boolean =>
  !/^(force|layers|circle|rings|grid)$/.test(layout)

export function createLayout(
  graph: GraphData,
  options: Options,
  /** The size that all nodes have, when they are cards or boxes. */
  size: Size | null,
  viewSize?: Size
): Arrangement {
  const { nodes, edges } = graph
  const { layout, direction, hasSizes, layoutFields } = options
  const read = (names: readonly string[] = []) =>
    Object.fromEntries(
      names.map((name) => [
        name,
        ({ data }: { data?: NodeData | EdgeData }) => data?.layout?.[name]
      ])
    )
  const given: Values = {
    ...options.layoutOptions,
    ...read(layoutFields?.[0]),
    ...read(layoutFields?.[1])
  }
  const extra = hasSizes ? 34 : 0
  switch (layout) {
    case 'force':
      return createInitialLayout({
        ...given,
        ...(viewSize && { viewSize })
      })
    case 'auto':
      return createAutoLayout({ ...(viewSize && { viewSize }) })
    case 'layers': {
      // The engine knows the sizes of the nodes, so these are the gaps between.
      const across = direction === 'LR' || direction === 'RL'
      const texts = edges.some(({ label }) => label)
      // The box of a group and its name need room between two rows.
      const grouped = options.groups?.length ? 36 : 0
      return createHierarchicalLayout({
        direction,
        ...(size
          ? {
              rankSpacing: across ? (texts ? 96 : 56) : texts ? 50 : 36,
              nodeSpacing: (across ? 22 : 26) + grouped
            }
          : {
              rankSpacing: across ? 130 : 62,
              nodeSpacing: (across ? 68 : 77) + grouped
            }),
        ...given
      })
    }
    case 'tree':
      // Data often has a second parent somewhere, which is no reason to fail.
      return createTreeLayout({
        mode: 'spanning',
        siblingOrder: 'data',
        ...given
      })
    case 'circle':
      return createCircularLayout({
        radius: Math.max(110, (nodes.length * (60 + extra)) / (2 * Math.PI))
      })
    case 'rings':
      return createRings(
        nodes,
        edges,
        {
          nodeGap: size ? size.width : 60 + extra,
          ringGap: size ? size.height + 80 : 120
        },
        given.rootId as string | undefined
      )
    case 'concentric':
      return createLevels(given)
    case 'grid':
      return createGridLayout({
        columns: Math.max(1, Math.ceil(Math.sqrt(nodes.length))),
        cellWidth: 140,
        cellHeight: 90 + extra,
        ...given
      })
    case 'circle_pack':
      return createPack(given, layoutFields?.[0])
    case 'table':
      return createLaneTableLayout({ table: createLaneTable(), ...given })
    case 'indented':
      return withNamesBeside(
        createIndentedLayout<NodeData, EdgeData>({ nodeGap: 20, ...given })
      )
    case 'stress':
    case 'force_atlas':
      return turned(CREATE[layout]!(given), viewSize)
    default:
      return CREATE[layout]!(given)
  }
}

/** A ring for every single value would leave most rings almost empty. */
function createLevels(given: Values): Arrangement {
  const metric = given.metric as (node: { data?: NodeData }) => number
  let level = (value: number) => value
  const layout = createConcentricLayout<NodeData, EdgeData>({
    nodeGap: 10,
    ringGap: 30,
    ...given,
    metric: (node) => level(metric(node))
  })
  return {
    name: layout.name,
    capabilities: layout.capabilities,
    run(input, context) {
      const values = input.nodes.map(metric)
      const [low, high] = [Math.min(...values), Math.max(...values)]
      const step = (high - low) / MAX_RINGS
      level =
        new Set(values).size > MAX_RINGS
          ? (value) => Math.min(MAX_RINGS - 1, Math.floor((value - low) / step))
          : (value) => value
      return layout.run(input, context)
    }
  }
}
const MAX_RINGS = 5

const withNamesBeside = (layout: Arrangement): Arrangement => ({
  name: layout.name,
  ...(layout.capabilities && { capabilities: layout.capabilities }),
  async run(input, context) {
    const result = await layout.run(input, context)
    const positions = result.positions.map((entry) => ({
      ...entry,
      outward: 0
    }))
    return { ...result, positions }
  }
})

/** Room for the names around the nodes. */
export function nameRoom({ layout }: Options, isLarge: boolean) {
  if (isLarge || layout === 'concentric') return 6
  if (layout === 'indented') return { top: 5, right: 110, bottom: 5, left: 2 }
  return { top: 6, right: 26, bottom: 32, left: 26 }
}

/** These pictures have no up and down, so a tall one can lie on its side. */
function turned(layout: Arrangement, view: Size | undefined): Arrangement {
  if (!view) return layout
  return {
    name: layout.name,
    ...(layout.capabilities && { capabilities: layout.capabilities }),
    async run(input, context) {
      const result = await layout.run(input, context)
      const { bounds } = result
      if (!bounds || bounds.width > bounds.height === view.width > view.height)
        return result
      return {
        ...result,
        positions: result.positions.map((entry) => ({
          ...entry,
          position: { x: entry.position.y, y: entry.position.x }
        })),
        bounds: {
          ...bounds,
          minX: bounds.minY,
          minY: bounds.minX,
          maxX: bounds.maxY,
          maxY: bounds.maxX,
          width: bounds.height,
          height: bounds.width
        }
      } as typeof result
    }
  }
}

/** Draws each circle as large as it is packed, by its area. */
function createPack(
  given: Values,
  fields: readonly string[] = []
): Arrangement {
  let largest = 1
  const read = given.radius as (node: { data?: NodeData }) => number
  const layout = createCirclePackLayout<NodeData, EdgeData>({
    mode: 'spanning',
    padding: 10,
    radius: 26,
    ...given,
    ...(fields.includes('radius') && {
      radius: (node) => Math.max(4, 60 * Math.sqrt(read(node) / largest))
    })
  })
  return {
    name: layout.name,
    run(input, context) {
      if (fields.includes('radius'))
        largest = Math.max(...input.nodes.map(read)) || 1
      return layout.run(input, { ...context, geometry: undefined })
    },
    getRadii: () =>
      new Map(
        layout
          .getDiagnostics()
          ?.circles.map((circle) => [String(circle.id), circle.radius])
      )
  }
}

/** How deep each node is inside others, for layouts that show it that way. */
export function nestingDepths(
  { nodes, edges }: GraphData,
  { layout }: Options
): {
  depths: ReadonlyMap<string, number>
  parents: ReadonlySet<string>
} | null {
  if (layout !== 'circle_pack' && layout !== 'treemap') return null
  const parentOf = new Map<string, string>()
  for (const { id, layout: values } of nodes)
    if (typeof values?.parentId === 'string') parentOf.set(id, values.parentId)
  if (parentOf.size === 0)
    for (const { source, target } of edges)
      if (!parentOf.has(target)) parentOf.set(target, source)
  const depths = new Map<string, number>()
  for (const { id } of nodes) {
    let depth = 0
    const seen = new Set([id])
    for (
      let parent = parentOf.get(id);
      parent !== undefined && !seen.has(parent);
      parent = parentOf.get(parent)
    ) {
      seen.add(parent)
      depth += 1
    }
    depths.set(id, depth)
  }
  return { depths, parents: new Set(parentOf.values()) }
}

/**
 * The rings sort their nodes by ID. Naming the nodes in the order of a walk
 * from the center puts children next to each other and close to their parent.
 */
function createRings(
  nodes: GraphData['nodes'],
  edges: GraphData['edges'],
  gaps: { readonly nodeGap: number; readonly ringGap: number },
  root = center(nodes, edges)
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
  for (const start of [root, ...nodes.map(({ id }) => id)]) {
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
        ...gaps,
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
