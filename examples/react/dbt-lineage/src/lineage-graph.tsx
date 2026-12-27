import { useEffect, useMemo, useRef } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef, type RawGraph } from '@graphspotlight/react'
import {
  createAtlasTheme,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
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
/** Below this zoom nobody can read a card. */
const READABLE = 0.6

export function LineageGraph({
  lineage,
  visible,
  selected,
  highlighted,
  dark,
  onSelect
}: {
  lineage: Lineage
  /** The items to draw. */
  visible: ReadonlySet<string>
  selected: string
  /** Items that stay bright, or null to dim nothing. */
  highlighted: ReadonlySet<string> | null
  dark: boolean
  onSelect(id: string): void
}) {
  const view = useRef<GraphRef<Item>>(null)
  const graph = useMemo(() => toGraph(lineage, visible), [lineage, visible])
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
      fitToViewOnLayout={fit}
      {...cards}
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

function toGraph(
  { items, parents }: Lineage,
  visible: ReadonlySet<string>
): RawGraph<Item> {
  const shown = [...items.values()].filter(({ id }) => visible.has(id))
  return {
    nodes: shown.map((item) => ({
      id: item.id,
      // The hidden list for keyboards and screen readers reads the label.
      label: [item.title, kindNames[item.kind], stateNames[item.state]]
        .filter(Boolean)
        .join(', '),
      data: item,
      attributes: {
        [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
          width: Math.min(300, Math.max(150, item.title.length * 8 + 36)),
          height: 48
        }
      }
    })),
    edges: shown.flatMap(({ id: target }) =>
      parents
        .get(target)!
        .filter((source) => visible.has(source))
        .map((source) => ({ id: `${source}->${target}`, source, target }))
    )
  }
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
      context.font = '600 14px system-ui, sans-serif'
      context.fillText(data.title, left + 13, -8, room)
      context.font = '12px system-ui, sans-serif'
      const state = stateNames[data.state]
      const kind = kindNames[data.kind]
      context.fillText(state ? `${kind}, ${state}` : kind, left + 13, 10, room)
    },
    hitTest: () => true
  }
  return {
    theme: {
      ...theme,
      backgroundColor: dark ? '#0d1426' : '#fafbfe',
      node: { ...theme.node, shape: 'rounded-rect' as const },
      edge: { ...theme.edge, shape: 'curve-horizontal' as const },
      // The card draws its own text.
      label: { ...theme.label, visible: false }
    },
    interactionStyles,
    visuals: { node: () => card }
  }
}
