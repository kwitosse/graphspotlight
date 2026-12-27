import { useEffect, useMemo, useRef } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphRow,
  type GraphRef,
  type RawGraph
} from '@graphspotlight/react'
import {
  createAtlasTheme,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { kindNames, stateColors, stateNames } from './labels'
import type { Item, Lineage } from './manifest'

const layout = createHierarchicalLayout<Item>({
  direction: 'LR',
  rankSpacing: 60,
  nodeSpacing: 22
})
const layoutOptions = { measureNodes: { padding: 0 } }
const fit = { padding: 32, extent: 'rendered', maxZoom: 1.1 } as const
/** Tall boxes need room below the controls. */
const columnFit = { ...fit, padding: 60 }
const FONT = 'system-ui, sans-serif'
/** More would make the boxes taller than the page. */
const MOST_COLUMNS = 12
/** Below this zoom nobody can read a card. */
const READABLE = 0.6

export function LineageGraph({
  lineage,
  visible,
  selected,
  highlighted,
  dark,
  showsColumns,
  onSelect
}: {
  lineage: Lineage
  /** The items to draw. */
  visible: ReadonlySet<string>
  selected: string
  /** Items that stay bright, or null to dim nothing. */
  highlighted: ReadonlySet<string> | null
  dark: boolean
  /** Lists the columns and connects those with the same name. */
  showsColumns: boolean
  onSelect(id: string): void
}) {
  const view = useRef<GraphRef<Item>>(null)
  const graph = useMemo(
    () => toGraph(lineage, visible, showsColumns),
    [lineage, visible, showsColumns]
  )
  const cards = useMemo(() => createCards(dark), [dark])
  const highlight = useMemo(
    () =>
      highlighted
        ? {
            highlightedNodeIds: [...highlighted],
            highlightedEdgeIds: graph
              .edges!.filter(
                ({ source, target }) =>
                  highlighted.has(String(source)) &&
                  highlighted.has(String(target))
              )
              .map(({ id }) => id!)
          }
        : {},
    [graph, highlighted]
  )

  // Large graphs start too small to read. Move close to what was chosen.
  useEffect(() => {
    const zoom = view.current?.getViewport()?.zoom
    if (selected && zoom && zoom < READABLE)
      view.current?.centerOnNode(selected, { zoom: 0.9 })
  }, [selected])

  return (
    <Graph
      ref={view}
      className="graph"
      graph={graph}
      layout={layout}
      layoutOptions={layoutOptions}
      fitToViewOnLayout={showsColumns ? columnFit : fit}
      {...cards}
      renderNode={
        showsColumns ? ({ data }) => <ColumnCard item={data!} /> : undefined
      }
      highlight={highlight}
      selection={{ selectedNodeIds: selected ? [selected] : [] }}
      onSelectionChange={({ selectedNodeIds, selectedEdgeIds }) => {
        // An edge has no details here, so it does not replace the selection.
        if (selectedEdgeIds.length === 0)
          onSelect(String(selectedNodeIds.at(-1) ?? ''))
      }}
      ariaLabel="Lineage"
    />
  )
}

function ColumnCard({ item }: { item: Item }) {
  const more = item.columns.length - MOST_COLUMNS
  return (
    <div className="column-card">
      <strong>{item.title}</strong>
      <small>
        <i data-state={item.state} /> {describe(item)}
      </small>
      {item.columns.slice(0, MOST_COLUMNS).map((name) => (
        <GraphRow key={name} id={name}>
          {name}
        </GraphRow>
      ))}
      {more > 0 && <small>and {more} more</small>}
    </div>
  )
}

function toGraph(
  { items, parents }: Lineage,
  visible: ReadonlySet<string>,
  showsColumns: boolean
): RawGraph<Item> {
  const shown = [...items.values()].filter(({ id }) => visible.has(id))
  return {
    nodes: shown.map((item) => ({
      id: item.id,
      // The card gets its size from these two lines. The hidden list for
      // keyboards and screen readers reads them, too.
      label: `${item.title},\n${describe(item)}`,
      data: item
    })),
    edges: shown.flatMap(({ id: target }) =>
      parents
        .get(target)!
        .filter((source) => visible.has(source))
        .flatMap((source) => {
          const edge = { id: `${source}->${target}`, source, target }
          // dbt does not say which column comes from which, so names decide.
          const shared = showsColumns
            ? items
                .get(source)!
                .columns.filter((name) =>
                  items.get(target)!.columns.includes(name)
                )
            : []
          return shared.length === 0
            ? [edge]
            : shared.map((name) => ({
                ...edge,
                id: `${edge.id}.${name}`,
                attributes: { sourceRow: name, targetRow: name }
              }))
        })
    )
  }
}

function describe({ kind, state }: Item): string {
  return [kindNames[kind], stateNames[state]].filter(Boolean).join(', ')
}

function createCards(dark: boolean) {
  const { theme, interactionStyles } = createAtlasTheme(dark ? 'dark' : 'light')
  const card: CanvasNodeVisual<Item> = {
    bounds: ({ size: { width, height } }) => ({
      minX: -width / 2,
      minY: -height / 2,
      maxX: width / 2,
      maxY: height / 2
    }),
    // The origin is the center of the card.
    draw(context, { node: { data, size } }) {
      if (!data) return
      const left = 12 - size.width / 2
      const room = size.width - 36
      context.fillStyle = stateColors[data.state][dark ? 1 : 0]
      context.fillRect(left, -14, 5, 28)
      context.fillStyle = theme.label.fill
      context.textBaseline = 'middle'
      context.font = `600 14px ${FONT}`
      context.fillText(data.title, left + 13, -8, room)
      context.font = `12px ${FONT}`
      context.fillText(describe(data), left + 13, 10, room)
    },
    hitTest: () => true
  }
  return {
    theme: {
      ...theme,
      backgroundColor: dark ? '#0d1426' : '#fafbfe',
      node: {
        ...theme.node,
        shape: 'rounded-rect' as const,
        fitLabel: { padding: { x: 18, y: 7 }, maxWidth: 600, minWidth: 150 }
      },
      edge: { ...theme.edge, shape: 'curve-horizontal' as const },
      // The card draws its own text. Its size still follows this font.
      label: {
        ...theme.label,
        visible: false,
        fontFamily: FONT,
        fontSize: 14,
        fontWeight: '600'
      }
    },
    interactionStyles,
    visuals: { node: () => card }
  }
}
