import * as engine from '@graphspotlight/engine'
import * as layoutPackage from '@graphspotlight/layouts'
import type { GraphProps } from '@graphspotlight/react'
import * as renderer from '@graphspotlight/renderer'

/**
 * One description of a graph, turned into two things: the props of the preview
 * and the code to copy. Both read the same options, so they cannot drift apart.
 */

interface Task {
  name: string
  parent?: string
  team: string
  start: string
  days: number
  cost: number
  change: number
  done: number
  spent: number
  status: 'good' | 'warning' | 'critical'
  hours: number[]
  split: number[]
}
type Field = keyof Task

const types: Record<Field, string> = {
  name: 'string',
  parent: 'string',
  team: 'string',
  start: 'string',
  days: 'number',
  cost: 'number',
  change: 'number',
  done: 'number',
  spent: 'number',
  status: "'good' | 'warning' | 'critical'",
  hours: 'number[]',
  split: 'number[]'
}

const teams = ['Owners', 'Builders', 'Cooks', 'Friends']

type Line = [
  parent: string,
  name: string,
  team: string,
  start: string,
  days: number,
  cost: number,
  change: number,
  done: number,
  spent: number,
  status: Task['status'],
  hours: number[],
  split: number[]
]
// prettier-ignore
const lines: Line[] = [
  ['', 'Café', 'Owners', '2027-01-04', 90, 48000, 0.04, 0.55, 0.6, 'good', [6, 9, 12, 10, 14, 18], [50, 40, 10]],
  ['Café', 'Money', 'Owners', '2027-01-08', 24, 900, -0.1, 1, 0.9, 'good', [9, 12, 8, 5, 2, 1], [5, 25, 70]],
  ['Money', 'Plan', 'Owners', '2027-01-11', 10, 200, -0.2, 1, 0.8, 'good', [8, 9, 4, 2, 1, 1], [10, 80, 10]],
  ['Money', 'Loan', 'Owners', '2027-01-25', 14, 700, 0.05, 1, 1, 'good', [1, 3, 5, 8, 6, 2], [0, 20, 80]],
  ['Café', 'Rooms', 'Builders', '2027-02-08', 45, 21000, 0.12, 0.6, 0.72, 'warning', [4, 8, 14, 16, 15, 12], [45, 50, 5]],
  ['Rooms', 'Walls', 'Builders', '2027-02-12', 8, 1800, -0.06, 1, 0.94, 'good', [2, 9, 12, 7, 3, 1], [40, 60, 0]],
  ['Rooms', 'Counter', 'Builders', '2027-02-22', 18, 7400, 0.18, 0.45, 0.7, 'critical', [1, 3, 7, 11, 13, 15], [55, 40, 5]],
  ['Rooms', 'Lamps', 'Builders', '2027-03-15', 5, 1600, 0.02, 0.2, 0.3, 'good', [1, 1, 2, 3, 5, 8], [70, 25, 5]],
  ['Café', 'Kitchen', 'Cooks', '2027-02-15', 40, 19000, -0.03, 0.4, 0.5, 'good', [3, 5, 9, 12, 14, 13], [65, 25, 10]],
  ['Kitchen', 'Oven', 'Owners', '2027-02-18', 12, 9800, 0.09, 0.7, 0.85, 'warning', [2, 4, 7, 6, 4, 3], [85, 5, 10]],
  ['Kitchen', 'Menu', 'Cooks', '2027-03-01', 9, 300, 0, 0.8, 0.5, 'good', [3, 4, 6, 9, 7, 5], [10, 90, 0]],
  ['Kitchen', 'Recipes', 'Cooks', '2027-03-08', 16, 1200, 0.07, 0.35, 0.4, 'good', [1, 2, 4, 8, 10, 12], [60, 40, 0]],
  ['Café', 'News', 'Friends', '2027-03-04', 30, 2600, -0.08, 0.3, 0.25, 'good', [1, 2, 4, 6, 9, 11], [35, 50, 15]],
  ['News', 'Sign', 'Friends', '2027-03-06', 7, 950, 0.03, 0.9, 0.8, 'good', [2, 6, 9, 5, 3, 2], [30, 60, 10]],
  ['News', 'Flyers', 'Friends', '2027-03-18', 4, 250, -0.12, 0.25, 0.2, 'good', [1, 1, 2, 2, 5, 7], [75, 25, 0]],
  ['News', 'Party', 'Cooks', '2027-03-25', 11, 1400, 0.15, 0.1, 0.35, 'warning', [1, 1, 1, 3, 6, 9], [60, 30, 10]]
]
const tasks = lines.map(
  ([
    parent,
    name,
    team,
    start,
    days,
    cost,
    change,
    done,
    spent,
    status,
    hours,
    split
  ]): Task => ({
    name,
    ...(parent && { parent }),
    team,
    start,
    days,
    cost,
    change,
    done,
    spent,
    status,
    hours,
    split
  })
)

type Look = renderer.GraphColorTheme
interface Scope {
  look: Look
  teamColor: (item: { data?: Task }) => string | undefined
}
/** A value that needs code. The copy shows `code`, the preview uses `value`. */
class Code {
  constructor(
    readonly code: string,
    readonly value: (scope: Scope) => unknown,
    /** What it reads from a task. */
    readonly fields: readonly Field[] = []
  ) {}
}
const read = (field: Field) =>
  new Code(
    `({ data }) => data?.${field}`,
    () =>
      ({ data }: { data?: Task }) =>
        data?.[field],
    [field]
  )
const list = (field: 'hours' | 'split') =>
  new Code(
    `({ data }) => data?.${field} ?? []`,
    () =>
      ({ data }: { data?: Task }) =>
        data?.[field] ?? [],
    [field]
  )
/** One color for each team, on all node styles. */
const color = new Code('teamColor', ({ teamColor }) => teamColor)

type Options = Record<string, unknown>
interface Choice {
  readonly label: string
  /** The function that the packages export. */
  readonly create: string
  readonly options?: Options
  /** Fields that the options name as a text. */
  readonly fields?: readonly Field[]
}
/** The room that a node needs. */
interface Room {
  readonly card: boolean
  /** From one node to the next, middle to middle, with the name. */
  readonly width: number
  readonly height: number
  /** Free space beside and below a node, for layouts that know its size. */
  readonly beside: number
  readonly below: number
}
export interface LayoutChoice extends Omit<Choice, 'options'> {
  readonly group: string
  readonly options: (room: Room) => Options
  /** Draws the lanes, columns or circles of the layout. */
  readonly areas?: boolean
}

const root = 'Café'

export const layouts = {
  tree: {
    group: 'Trees',
    label: 'Tree',
    create: 'createTreeLayout',
    options: ({ below, beside }) => ({
      direction: 'LR',
      nodeGap: below,
      levelGap: beside + 60
    })
  },
  'mind-map': {
    group: 'Trees',
    label: 'Mind map',
    create: 'createMindMapLayout',
    options: ({ below }) => ({ nodeGap: below, levelGap: 100 })
  },
  radial: {
    group: 'Trees',
    label: 'Rings',
    create: 'createRadialLayout',
    options: ({ beside }) => ({
      rootId: root,
      placement: 'subtree',
      ringGap: beside + 30
    })
  },
  balloon: {
    group: 'Trees',
    label: 'Balloon',
    create: 'createBalloonLayout',
    options: ({ beside }) => ({ nodeGap: beside })
  },
  dendrogram: {
    group: 'Trees',
    label: 'Dendrogram',
    create: 'createDendrogramLayout',
    options: ({ below, beside }) => ({ nodeGap: below, levelGap: beside + 80 })
  },
  'org-chart': {
    group: 'Trees',
    label: 'Org chart',
    create: 'createOrgChartLayout',
    options: ({ below, beside }) => ({
      nodeGap: below,
      levelGap: below + 40,
      indent: beside + 32
    })
  },
  indented: {
    group: 'Trees',
    label: 'Folder list',
    create: 'createIndentedLayout',
    options: ({ below }) => ({ nodeGap: below, indent: 200 })
  },
  fishbone: {
    group: 'Trees',
    label: 'Fishbone',
    create: 'createFishboneLayout',
    options: ({ beside }) => ({ nodeGap: beside })
  },
  hierarchical: {
    group: 'Steps and time',
    label: 'Layers',
    create: 'createHierarchicalLayout',
    options: ({ below, beside }) => ({
      direction: 'LR',
      rankSpacing: beside + 60,
      nodeSpacing: below
    })
  },
  swimlanes: {
    group: 'Steps and time',
    label: 'Swimlanes',
    create: 'createSwimlaneLayout',
    options: ({ below, beside }) => ({
      lane: 'team',
      nodeGap: below,
      stepGap: beside + 60,
      lanePadding: 34
    }),
    fields: ['team'],
    areas: true
  },
  columns: {
    group: 'Steps and time',
    label: 'Columns',
    create: 'createColumnsLayout',
    options: ({ below }) => ({
      column: 'team',
      nodeGap: below,
      columnGap: 160
    }),
    fields: ['team'],
    areas: true
  },
  timeline: {
    group: 'Steps and time',
    label: 'Timeline',
    create: 'createTimelineLayout',
    options: ({ below }) => ({
      time: 'start',
      lane: 'team',
      width: 1500,
      nodeGap: below,
      lanePadding: 34
    }),
    fields: ['start', 'team'],
    areas: true
  },
  lineage: {
    group: 'Steps and time',
    label: 'Lineage',
    create: 'createLineageLayout',
    options: ({ below, beside }) => ({
      focusId: 'Kitchen',
      nodeGap: below,
      levelGap: beside + 80
    })
  },
  snake: {
    group: 'Steps and time',
    label: 'Snake',
    create: 'createSnakeLayout',
    options: ({ beside }) => ({
      order: 'start',
      columns: 4,
      nodeGap: beside + 20,
      rowGap: 64
    }),
    fields: ['start']
  },
  force: {
    group: 'Networks and groups',
    label: 'Force',
    create: 'createForceLayout',
    options: ({ width }) => ({
      seed: 3,
      linkDistance: width + 20,
      collisionRadius: width * 0.56
    })
  },
  'force-atlas': {
    group: 'Networks and groups',
    label: 'Force atlas',
    create: 'createForceAtlasLayout',
    options: ({ below, width }) => ({
      nodeGap: below,
      linkDistance: width + 40
    })
  },
  stress: {
    group: 'Networks and groups',
    label: 'Even distances',
    create: 'createStressLayout',
    options: ({ below, width }) => ({
      nodeGap: below,
      linkDistance: width + 40
    })
  },
  orthogonal: {
    group: 'Networks and groups',
    label: 'Right angles',
    create: 'createOrthogonalLayout',
    options: ({ below, beside }) => ({ nodeGap: Math.max(below, beside, 32) })
  },
  organic: {
    group: 'Networks and groups',
    label: 'Teams together',
    create: 'createOrganicLayout',
    options: ({ below, width }) => ({
      together: 'team',
      nodeGap: below,
      linkDistance: width + 40
    }),
    fields: ['team']
  },
  clusters: {
    group: 'Networks and groups',
    label: 'Clusters',
    create: 'createClusterLayout',
    options: ({ card, beside }) => ({
      group: 'team',
      nodeGap: card ? 12 : beside,
      groupPadding: card ? 16 : 40
    }),
    fields: ['team'],
    areas: true
  },
  hive: {
    group: 'Networks and groups',
    label: 'Hive',
    create: 'createHiveLayout',
    options: ({ card, beside }) => ({
      axis: 'team',
      nodeGap: card ? 20 : beside,
      innerRadius: 120
    }),
    fields: ['team']
  },
  grid: {
    group: 'Lines and grids',
    label: 'Grid',
    create: 'createGridLayout',
    options: ({ width, height }) => ({
      columns: 4,
      cellWidth: width + 70,
      cellHeight: height + 50
    })
  },
  circle: {
    group: 'Lines and grids',
    label: 'Circle',
    create: 'createCircularLayout',
    options: ({ card }) => ({ radius: card ? 400 : 290 })
  },
  arc: {
    group: 'Lines and grids',
    label: 'Arcs',
    create: 'createArcLayout',
    options: ({ card, beside }) => ({
      direction: card ? 'TB' : 'LR',
      nodeGap: card ? 16 : beside
    })
  },
  spiral: {
    group: 'Lines and grids',
    label: 'Spiral',
    create: 'createSpiralLayout',
    options: ({ beside }) => ({ order: 'start', nodeGap: beside }),
    fields: ['start']
  },
  honeycomb: {
    group: 'Lines and grids',
    label: 'Honeycomb',
    create: 'createHoneycombLayout',
    options: ({ beside }) => ({ order: 'team', nodeGap: beside }),
    fields: ['team']
  }
} satisfies Record<string, LayoutChoice>

export const themes = {
  fjord: { label: 'Fjord', create: 'createFjordTheme' },
  meadow: { label: 'Meadow', create: 'createMeadowTheme' },
  ember: { label: 'Ember', create: 'createEmberTheme' },
  orchid: { label: 'Orchid', create: 'createOrchidTheme' },
  graphite: { label: 'Graphite', create: 'createGraphiteTheme' }
} satisfies Record<string, Choice>

export interface NodeChoice extends Omit<Choice, 'create'> {
  readonly group: string
  /** Missing for the normal look. */
  readonly create?: string
  /** A circle has a radius, a card a width and a height. */
  readonly radius?: number
  readonly width?: number
  readonly height?: number
}
const round = { group: 'Circles', radius: 32 }
const box = { group: 'Cards', width: 150, height: 56 }

export const nodeStyles = {
  circle: { ...round, label: 'Plain circle', radius: 20 },
  ring: {
    ...round,
    label: 'Progress ring',
    create: 'createProgressRingVisual',
    options: { value: read('done'), color }
  },
  rings: {
    ...round,
    label: 'Activity rings',
    create: 'createActivityRingsVisual',
    options: {
      values: new Code(
        '({ data }) => [data?.done, data?.spent]',
        () =>
          ({ data }: { data?: Task }) => [data?.done, data?.spent],
        ['done', 'spent']
      )
    }
  },
  pie: {
    ...round,
    label: 'Donut',
    create: 'createPieVisual',
    options: { values: list('split') }
  },
  gauge: {
    ...round,
    label: 'Gauge',
    create: 'createGaugeVisual',
    options: { value: read('days'), max: 90, color }
  },
  level: {
    ...round,
    label: 'Fill level',
    create: 'createFillLevelVisual',
    options: { value: read('done'), color }
  },
  bars: {
    ...round,
    label: 'Bars',
    create: 'createBarsVisual',
    options: { values: list('hours'), color }
  },
  trend: {
    ...round,
    label: 'Trend line',
    create: 'createSparklineVisual',
    options: { values: list('hours'), color }
  },
  radar: {
    ...round,
    label: 'Radar',
    create: 'createRadarVisual',
    options: { values: list('hours'), max: 18, color }
  },
  heat: {
    ...round,
    label: 'Heat tiles',
    create: 'createHeatTilesVisual',
    options: { values: list('hours'), columns: 3, max: 18, color }
  },
  person: {
    ...round,
    label: 'Initials',
    create: 'createAvatarVisual',
    options: { status: read('status'), color }
  },
  pulse: {
    ...round,
    label: 'Pulse',
    create: 'createPulseVisual',
    options: { color }
  },
  card: {
    ...box,
    label: 'Card',
    create: 'createCardVisual',
    options: { subtitle: read('team'), status: read('status'), color }
  },
  metric: {
    ...box,
    label: 'Key figure',
    height: 84,
    create: 'createMetricCardVisual',
    options: {
      value: read('cost'),
      change: read('change'),
      better: 'down',
      history: read('hours'),
      color
    }
  },
  progress: {
    ...box,
    label: 'Progress card',
    create: 'createProgressCardVisual',
    options: { value: read('done'), color }
  },
  table: {
    ...box,
    label: 'Table',
    height: 92,
    create: 'createFieldCardVisual',
    options: {
      fields: new Code(
        `({ data }) => [
  { name: 'Team', value: data?.team },
  { name: 'Days', value: data?.days },
  { name: 'Cost', value: data?.cost }
]`,
        () =>
          ({ data }: { data?: Task }) => [
            { name: 'Team', value: data?.team },
            { name: 'Days', value: data?.days },
            { name: 'Cost', value: data?.cost }
          ],
        ['team', 'days', 'cost']
      ),
      color
    }
  }
} satisfies Record<string, NodeChoice>

export interface EdgeChoice extends Omit<Choice, 'create'> {
  readonly create?: string
}
export const edgeStyles = {
  line: { label: 'Plain line' },
  gradient: {
    label: 'Gradient',
    create: 'createGradientEdgeVisual',
    options: { width: 4 }
  },
  dashes: {
    label: 'Moving dashes',
    create: 'createFlowEdgeVisual',
    options: { width: 2.5 }
  },
  comets: {
    label: 'Comets',
    create: 'createCometEdgeVisual',
    options: { width: 2 }
  },
  arrows: {
    label: 'Arrows along the line',
    create: 'createChevronEdgeVisual',
    options: { width: 2 }
  },
  tapered: {
    label: 'Tapered',
    create: 'createTaperedEdgeVisual',
    options: { width: 12 }
  },
  progress: {
    label: 'Progress',
    create: 'createProgressEdgeVisual',
    options: { value: read('done'), width: 5 }
  },
  double: {
    label: 'Double line',
    create: 'createDoubleEdgeVisual',
    options: { width: 2 }
  },
  wave: {
    label: 'Wave',
    create: 'createWaveEdgeVisual',
    options: { width: 2 }
  },
  road: {
    label: 'Road',
    create: 'createRoadEdgeVisual',
    options: {
      width: 12,
      color: new Code('look.surface.fill', ({ look }) => look.surface.fill),
      centerLine: new Code(
        'look.theme.edge.stroke',
        ({ look }) => look.theme.edge.stroke
      )
    }
  },
  railway: {
    label: 'Railway',
    create: 'createRailEdgeVisual',
    options: { width: 2 }
  },
  neon: {
    label: 'Neon',
    create: 'createNeonEdgeVisual',
    options: { width: 2.5 }
  }
} satisfies Record<string, EdgeChoice>

export interface Recipe {
  layout: keyof typeof layouts
  theme: keyof typeof themes
  mode: 'light' | 'dark'
  nodes: keyof typeof nodeStyles
  edges: keyof typeof edgeStyles
}

/** Everything that both the preview and the code are made of. */
function resolve(recipe: Recipe) {
  const layout: LayoutChoice = layouts[recipe.layout]
  const node: NodeChoice = nodeStyles[recipe.nodes]
  const edge: EdgeChoice = edgeStyles[recipe.edges]
  const { radius, width = 0, height = 0 } = node
  const card = radius === undefined
  const room = card
    ? { card, width, height: height + 24, beside: 32, below: 24 }
    : // Layouts count 40 for a circle and nothing for its name.
      {
        card,
        width: 96,
        height: radius * 2 + 52,
        beside: 64,
        below: radius * 2 + 16
      }
  const used = new Set<Field>(['name', 'parent', 'team'])
  for (const { options = {}, fields = [] } of [
    { fields: layout.fields },
    node,
    edge
  ] as Omit<Choice, 'create' | 'label'>[])
    for (const field of [
      ...fields,
      ...Object.values(options).flatMap((value) =>
        value instanceof Code ? value.fields : []
      )
    ])
      used.add(field)
  const fields = (Object.keys(types) as Field[]).filter((key) => used.has(key))
  return {
    layout,
    node,
    edge,
    fields,
    theme: themes[recipe.theme],
    layoutOptions: layout.options(room),
    look: card
      ? { shape: 'rounded-rect' as const }
      : { shape: 'circle' as const, radius },
    size: card ? { 'graphora:nodeSize': { width, height } } : undefined,
    // A card shows the name itself.
    names: !card,
    rows: tasks.map(
      (task) =>
        Object.fromEntries(
          fields.flatMap((key) => (key in task ? [[key, task[key]]] : []))
        ) as unknown as Task
    )
  }
}

const call = <Result>(
  source: object,
  { create, options = {} }: Pick<Choice, 'create' | 'options'>,
  scope: Scope,
  extra?: object
) =>
  (source as Record<string, (options: unknown) => Result>)[create]!({
    ...Object.fromEntries(
      Object.entries(options).map(([key, value]) => [
        key,
        value instanceof Code ? value.value(scope) : value
      ])
    ),
    ...extra
  })

const fitToViewOnLayout = { padding: 24, extent: 'rendered' } as const
const ariaLabel = 'Tasks to open a café'

/** What `<Graph>` gets in the preview. */
export function recipeProps(recipe: Recipe): GraphProps<Task, Task> {
  const { layout, node, edge, theme, rows, ...rest } = resolve(recipe)
  const look: Look = (
    renderer[
      theme.create as 'createFjordTheme'
    ] as typeof renderer.createFjordTheme
  )(recipe.mode)
  const teamColor: Scope['teamColor'] = ({ data }) =>
    look.colors[teams.indexOf(data?.team ?? '')]
  const scope = { look, teamColor }
  const arrange = call<layoutPackage.RegionLayout<Task, Task>>(
    layoutPackage,
    { ...layout, options: rest.layoutOptions },
    scope
  )
  const nodeVisual = node.create
    ? call<renderer.CanvasNodeVisual<Task, Task>>(
        renderer,
        { ...node, create: node.create },
        scope,
        {
          palette: look
        }
      )
    : undefined
  const edgeVisual = edge.create
    ? call<renderer.CanvasEdgeVisual<Task, Task>>(
        renderer,
        { ...edge, create: edge.create },
        scope
      )
    : undefined
  const visuals = {
    ...(nodeVisual && { node: () => nodeVisual }),
    ...(edgeVisual && { edge: () => edgeVisual })
  }
  return {
    ariaLabel,
    fitToViewOnLayout,
    graph: {
      nodes: rows.map((task) => ({
        id: task.name,
        label: task.name,
        data: task,
        ...(rest.size && { attributes: rest.size })
      })),
      edges: rows.flatMap((task) =>
        task.parent
          ? [
              {
                id: task.name,
                source: task.parent,
                target: task.name,
                data: task
              }
            ]
          : []
      )
    },
    layout: arrange,
    theme: {
      ...look.theme,
      node: { ...look.theme.node, ...rest.look },
      label: { ...look.theme.label, visible: rest.names }
    },
    interactionStyles: look.interactionStyles,
    styleRules: {
      nodes: [
        {
          id: 'team',
          appearance: (task) => ({ node: { fill: teamColor(task) } })
        }
      ]
    },
    labels: { mode: 'all' },
    ...(layout.areas
      ? {
          interactive: { drag: false },
          rendererFactory: () => {
            const canvas = new renderer.CanvasGraphRenderer<Task, Task>({
              visuals,
              labels: { mode: 'all' }
            })
            canvas.addLayer(
              engine.createRegionLayer({
                layout: arrange,
                fill: look.surface.border + '55',
                stroke: look.surface.border
              })
            )
            return canvas
          }
        }
      : { visuals })
  }
}

/** Writes a value the way Prettier would. */
function print(value: unknown, indent = '', before = 0): string {
  if (value instanceof Code) return value.code.replaceAll('\n', '\n' + indent)
  if (typeof value === 'string') return `'${value}'`
  if (typeof value !== 'object' || value === null) return String(value)
  const inner = indent + '  '
  const items = Array.isArray(value)
    ? value.map((item) => print(item, inner))
    : Object.entries(value).map(([key, item]) => {
        const name = /^\w+$/.test(key) ? key : `'${key}'`
        return name + ': ' + print(item, inner, name.length + 2)
      })
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{ ', ' }']
  const line = open + items.join(', ') + close
  if (indent.length + before + line.length < 80 && !line.includes('\n'))
    return line
  return `${open.trim()}\n${inner}${items.join(',\n' + inner)}\n${indent}${close.trim()}`
}

const importLine = (names: string[], from: string) => {
  const line = `import { ${names.join(', ')} } from '${from}'`
  return line.length <= 80
    ? line
    : `import {\n  ${names.join(',\n  ')}\n} from '${from}'`
}

/** A complete React component that draws the same graph as the preview. */
export function recipeCode(recipe: Recipe): string {
  const { layout, node, edge, theme, fields, rows, ...rest } = resolve(recipe)
  const { areas } = layout
  const visuals = [
    node.create && 'node: () => nodeStyle',
    edge.create && 'edge: () => edgeStyle'
  ].filter(Boolean)
  const visualsText = `{ ${visuals.join(', ')} }`
  const typed = (options: Options) =>
    Object.values(options).some((value) => value instanceof Code)
      ? '<unknown, Task>'
      : ''
  const declare = (
    name: string,
    create: string,
    generic: string,
    options: Options
  ) => {
    const start = `const ${name} = ${create}${generic}(`
    return start + print(options, '', start.length + 1) + ')'
  }
  const styles = [
    node.create &&
      declare('nodeStyle', node.create, '<Task>', {
        ...node.options,
        palette: new Code('look', ({ look }) => look)
      }),
    edge.create &&
      declare(
        'edgeStyle',
        edge.create,
        typed(edge.options ?? {}),
        edge.options ?? {}
      )
  ].filter(Boolean)
  const rendererImports = [
    areas && 'CanvasGraphRenderer',
    theme.create,
    node.create,
    edge.create
  ].filter((name): name is string => Boolean(name))
  const props = [
    `ariaLabel="${ariaLabel}"`,
    'graph={graph}',
    'layout={layout}',
    'theme={theme}',
    'interactionStyles={look.interactionStyles}',
    'styleRules={styleRules}',
    areas
      ? 'rendererFactory={createRenderer}'
      : visuals.length > 0 && 'visuals={visuals}',
    areas ? 'interactive={{ drag: false }}' : "labels={{ mode: 'all' }}",
    "fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}",
    'style={{ height: 600 }}'
  ].filter(Boolean)

  const packages = [
    'react',
    'layouts',
    'renderer',
    ...(areas ? ['engine'] : [])
  ]
  return `// npm install ${packages.map((name) => '@graphspotlight/' + name).join(' ')}
${[
  areas && importLine(['createRegionLayer'], '@graphspotlight/engine'),
  importLine([layout.create], '@graphspotlight/layouts'),
  importLine(['Graph'], '@graphspotlight/react'),
  importLine(rendererImports.sort(), '@graphspotlight/renderer')
]
  .filter(Boolean)
  .join('\n')}

interface Task {
${fields
  .map((key) => `  ${key}${key === 'parent' ? '?' : ''}: ${types[key]}`)
  .join('\n')}
}

// Replace these tasks with your own data.
// prettier-ignore
const tasks: Task[] = [
${rows.map((row) => '  ' + print(row, '', -Infinity)).join(',\n')}
]
const teams = ${print(teams)}

const graph = {
  nodes: tasks.map((task) => ({
    id: task.name,
    label: task.name,
    data: task${rest.size ? `,\n    attributes: ${print(rest.size, '    ')}` : ''}
  })),
  edges: tasks.flatMap((task) =>
    task.parent
      ? [{ id: task.name, source: task.parent, target: task.name, data: task }]
      : []
  )
}

${declare('layout', layout.create, layout.fields ? '<Task>' : '', rest.layoutOptions)}

const look = ${theme.create}('${recipe.mode}')
const theme = {
  ...look.theme,
  node: { ...look.theme.node, shape: '${rest.look.shape}' as const${node.radius ? `, radius: ${node.radius}` : ''} },
  label: { ...look.theme.label, visible: ${rest.names} }
}
const teamColor = ({ data }: { data?: Task }) =>
  look.colors[teams.indexOf(data?.team ?? '')]
const styleRules = {
  nodes: [
    {
      id: 'team',
      appearance: (task: { data?: Task }) => ({
        node: { fill: teamColor(task) }
      })
    }
  ]
}
${styles.length > 0 ? '\n' + styles.join('\n') + '\n' : ''}${
    areas
      ? `
function createRenderer() {
  const renderer = new CanvasGraphRenderer<Task, Task>({
    ${visuals.length > 0 ? `visuals: ${visualsText},\n    ` : ''}labels: { mode: 'all' }
  })
  renderer.addLayer(
    createRegionLayer({
      layout,
      fill: look.surface.border + '55',
      stroke: look.surface.border
    })
  )
  return renderer
}
`
      : visuals.length > 0
        ? `const visuals = ${visualsText}\n`
        : ''
  }
export function TaskGraph() {
  return (
    <Graph
      ${props.join('\n      ')}
    />
  )
}
`
}
