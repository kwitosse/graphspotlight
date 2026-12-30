import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import {
  attachGraphContextMenu,
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphLegend,
  attachGraphPathFinder,
  attachGraphSearch,
  attachGraphTable,
  getHideMenuItems,
  installGraphExtension,
  type GraphEngine,
  type GraphFilterFacet,
  type GraphFilterHandle,
  type GraphLegendSection,
  type GraphTableHandle,
  type GraphTableOptions
} from '@graphspotlight/engine'
import { isGroupViewNode } from '@graphspotlight/engine/internal'
import type { SelectionState } from '@graphspotlight/interactions'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import {
  createColorStyleScale,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'
import type { createToolbar } from './controls'
import type {
  ColorScale,
  ColorValue,
  Column,
  ColumnValue,
  EdgeData,
  Model,
  NodeData,
  Options
} from './model'
import { attachPanels } from './panels'
import type { Colors } from './theme'

const TABLE_HEIGHT = 220
const TIMELINE_HEIGHT = 70
const EVENTS_HEIGHT = 300
/** Below this, the overview covers too much of the graph. */
const MINIMAP_ROOM = { width: 420, height: 260 }

interface Parts {
  readonly engine: GraphEngine<NodeData, EdgeData>
  readonly renderer: CanvasGraphRenderer<NodeData, EdgeData>
  readonly stage: HTMLElement
  readonly toolbar: ReturnType<typeof createToolbar>
  readonly legend: HTMLElement
  readonly table: HTMLElement
  readonly model: Model
  readonly timeline: HTMLElement
  readonly events: HTMLElement
  readonly select: (selection: SelectionState) => void
}

/** The controls of the library around the graph. */
export function attachExploring(parts: Parts, first: Options, colors: Colors) {
  const { engine, renderer, stage, toolbar, legend, table } = parts
  const { ownerDocument: document } = stage
  const onSelectionChange = parts.select as never
  const report = (error: unknown) => console.error('GraphSpotlight:', error)
  const removers = [
    attachGraphSearch(toolbar.search, engine, {
      labels: { search: 'Find a node' },
      openGroups: true,
      onSelectionChange
    })
  ] as (() => void)[]
  const legendHandle = attachGraphLegend(legend, engine, {
    sections: legendSections(first, colors),
    onError: report
  })
  removers.push(legendHandle)
  if (first.explore) {
    const finder = attachGraphPathFinder(toolbar.path, engine, {
      onSelectionChange
    } as never)
    const note = document.createElement('div')
    note.className = 'graphspotlight-note'
    stage.append(note)
    removers.push(
      finder,
      attachGraphHiddenNote(note, engine),
      attachGraphContextMenu(engine, {
        items: (target) => [
          target.type === 'node' &&
            !isGroupViewNode(String(target.node.id)) && {
              label: 'Find path from here',
              onSelect: () => finder.open({ sourceId: target.node.id })
            },
          ...getHideMenuItems(engine, target)
        ],
        onError: report
      })
    )
  }

  const panels = attachPanels({ ...parts, onSelectionChange })
  // The table replaces the style of its element.
  const tablePlace = document.createElement('div')
  table.append(tablePlace)
  let filter: GraphFilterHandle<NodeData, EdgeData> | undefined
  let rows: GraphTableHandle<NodeData, EdgeData> | undefined
  let isOpen = true
  let removeMinimap: (() => void) | undefined
  let drawn = ''

  let wantsMinimap = !!first.minimap
  function updateMinimap() {
    const { clientWidth: width, clientHeight: height } = stage
    const fits = width >= MINIMAP_ROOM.width && height >= MINIMAP_ROOM.height
    if ((wantsMinimap && fits) === !!removeMinimap) return
    if (removeMinimap) {
      removeMinimap()
      removeMinimap = undefined
      return
    }
    const place = document.createElement('div')
    place.className = 'graphspotlight-minimap'
    stage.append(place)
    const handle = installGraphExtension(
      engine,
      createMinimapPlugin<NodeData, EdgeData>({
        renderer,
        container: place,
        width: 150,
        height: 100,
        compact: true,
        appearance: { nodeMode: 'graph' }
      })
    )
    removeMinimap = () => {
      handle.dispose()
      place.remove()
    }
  }

  const sizes = new ResizeObserver(updateMinimap)
  sizes.observe(stage)

  function updateTable(options: Options) {
    const isShown = !!options.table && isOpen
    table.style.display = isShown ? '' : 'none'
    toolbar.showTable(isShown)
    if (!isShown) {
      rows?.()
      rows = undefined
      return
    }
    const next = { ...tableOptions(options), onSelectionChange }
    if (rows) rows.update(next)
    else rows = attachGraphTable(tablePlace, engine, next)
  }

  function update(options: Options, next: Colors) {
    legendHandle.update({
      sections: legendSections(options, next),
      onError: report
    })
    wantsMinimap = !!options.minimap
    updateMinimap()
    panels.update(options)
    const { columns, filters = [], table: shown } = options
    const key = JSON.stringify([columns, filters, shown])
    if (key === drawn) return
    drawn = key
    const facets = filters.map((facet) => toFacet(facet, options))
    if (facets.length === 0) {
      filter?.()
      filter = undefined
    } else if (filter) filter.update({ facets, onError: report })
    else
      filter = attachGraphFilter(toolbar.filter, engine, {
        facets,
        onError: report
      })
    updateTable(options)
  }

  return {
    update,
    toggleTable(options: Options) {
      isOpen = !isOpen
      updateTable(options)
    },
    /** What the table adds to the height of the view. */
    extraHeight: (options: Options) =>
      (options.table && isOpen ? TABLE_HEIGHT : 0) +
      (options.timeline ? TIMELINE_HEIGHT : 0) +
      (options.events ? EVENTS_HEIGHT : 0),
    dispose() {
      sizes.disconnect()
      panels.dispose()
      removeMinimap?.()
      filter?.()
      rows?.()
      for (const remove of removers.reverse()) remove()
    }
  }
}

const valueOf = (
  { data }: GraphNode<NodeData> | GraphEdge<EdgeData>,
  index: number
): ColumnValue => data?.values?.[index] ?? null

const readAs = (kind: Column['kind'], value: ColumnValue) =>
  kind === 'time' && typeof value === 'string' ? new Date(value) : value

const dateText = (value: Date, withTime: boolean) =>
  value.toLocaleString(
    'en',
    withTime
      ? { dateStyle: 'medium', timeStyle: 'short' }
      : { dateStyle: 'medium' }
  )

function toFacet(
  { label, range, nodes, edges }: NonNullable<Options['filters']>[number],
  { columns }: Options
): GraphFilterFacet<NodeData, EdgeData> {
  const kindOf = (part: 'nodes' | 'edges', index: number) =>
    columns![part][index]!.kind
  const isTime =
    range &&
    (nodes === undefined ? kindOf('edges', edges!) : kindOf('nodes', nodes)) ===
      'time'
  return {
    label,
    range,
    ...(isTime && {
      formatValue: (value: string) => dateText(new Date(Number(value)), false)
    }),
    ...(nodes !== undefined && {
      nodeValue: (node: GraphNode<NodeData>) =>
        readAs(kindOf('nodes', nodes), valueOf(node, nodes))
    }),
    ...(edges !== undefined && {
      edgeValue: (edge: GraphEdge<EdgeData>) =>
        readAs(kindOf('edges', edges), valueOf(edge, edges))
    })
  }
}

function tableOptions({
  columns,
  table
}: Options): GraphTableOptions<NodeData, EdgeData> {
  const read = (part: 'nodes' | 'edges') =>
    table![part].map((index) => {
      const { label, kind } = columns![part][index]!
      const value = (item: GraphNode<NodeData> | GraphEdge<EdgeData>) =>
        readAs(kind, valueOf(item, index))
      return {
        id: `${part}-${index}`,
        label,
        value,
        ...(kind === 'time' && {
          text: (item: GraphNode<NodeData> | GraphEdge<EdgeData>) => {
            const date = value(item)
            return date instanceof Date
              ? dateText(date, !/T00:00/.test(String(valueOf(item, index))))
              : ''
          }
        })
      }
    })
  return {
    // The names come first, like in a table without columns of its own.
    nodeColumns: [
      { id: 'name', label: 'Name', value: (node) => node.label ?? '' },
      ...read('nodes')
    ],
    edgeColumns: [
      { id: 'from', label: 'From', value: (_, from) => from.label ?? '' },
      { id: 'to', label: 'To', value: (_, _from, to) => to.label ?? '' },
      ...read('edges')
    ],
    ...(table!.nodes.length === 0 && table!.edges.length > 0
      ? { defaultItems: 'edges' as const }
      : // The graph holds its nodes in another order than the data.
        { defaultSort: { column: 'name' } }),
    openGroups: true
  }
}

/** The colors run from 0 to 1. The numbers people know are those of the data. */
function numberText(share: number, [low, high]: readonly [number, number]) {
  return (low + (high - low) * share).toLocaleString('en', {
    maximumSignificantDigits: 4,
    useGrouping: false
  })
}

function legendSections(
  { nodeColor, edgeColor }: Options,
  colors: Colors
): GraphLegendSection<NodeData, EdgeData>[] {
  const section = (
    scale: ColorScale | null,
    part: 'node' | 'edge'
  ): GraphLegendSection<NodeData, EdgeData>[] => {
    if (!scale) return []
    const item = (
      label: string,
      color: string,
      matches: (value: ColorValue | undefined) => boolean
    ) => ({
      label,
      color,
      [part]: ({ data }: { data?: NodeData | EdgeData }) => matches(data?.color)
    })
    const items =
      scale.kind === 'categories'
        ? scale.labels.map((label, index) =>
            item(label, colors.groups[index]!, (value) => value === index)
          )
        : []
    // A range already has an entry for missing values.
    if (scale.other && scale.kind === 'categories')
      items.push(
        item(
          scale.other,
          colors.other,
          (value) => value === null || value === undefined
        )
      )
    return [
      {
        ...(scale.title && { title: scale.title }),
        ...(scale.kind === 'range' && {
          scale: createColorStyleScale({
            domain: [0, 1],
            range: [...colors.range],
            missing: colors.other
          }),
          [`${part}Value`]: ({ data }: { data?: NodeData | EdgeData }) =>
            data?.color,
          format: (value: string | number | null) =>
            typeof value === 'number'
              ? numberText(value, scale.domain)
              : (scale.other ?? 'Other')
        }),
        items
      }
    ]
  }
  return [...section(nodeColor, 'node'), ...section(edgeColor, 'edge')]
}
