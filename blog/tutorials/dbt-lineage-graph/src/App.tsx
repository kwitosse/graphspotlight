import { useMemo, useRef, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { createCards } from './cards'
import { trace, type Item, type Lineage } from './lineage'
import { portalData } from './portal-data'

const layout = createHierarchicalLayout<Item>({
  direction: 'LR',
  rankSpacing: 60,
  nodeSpacing: 24
})
const layoutOptions = { measureNodes: { padding: 0 } }
const fit = { padding: 24, extent: 'rendered', maxZoom: 1.2 } as const

type AppProps = { lineage: Lineage; dark: boolean; start?: string }

export function App({ lineage, dark, start = '' }: AppProps) {
  const [selected, setSelected] = useState(start)
  const view = useRef<GraphRef<Item>>(null)
  const cards = useMemo(() => createCards(dark), [dark])
  const { up, down, highlight } = useMemo(() => {
    if (!selected) return { up: [], down: [], highlight: {} }
    const up = trace(lineage, selected, 'in')
    const down = trace(lineage, selected, 'out')
    const highlightedNodeIds = [selected, ...up, ...down]
    const highlightedEdgeIds = lineage.edges
      .filter(
        ({ source, target }) =>
          [selected, ...up].includes(String(target)) ||
          [selected, ...down].includes(String(source))
      )
      .map((edge) => edge.id!)
    return { up, down, highlight: { highlightedNodeIds, highlightedEdgeIds } }
  }, [lineage, selected])

  function select(id: string) {
    setSelected(id)
    // On a phone, or with many models, move close enough to read the card.
    const zoom = view.current?.getViewport()?.zoom ?? 1
    if (!id) view.current?.fitToView(fit)
    else if (zoom < 0.7) view.current?.centerOnNode(id, { zoom: 0.8 })
  }

  const items = new Map(lineage.nodes.map(({ id, data }) => [id, data]))
  const item = items.get(selected)
  const own = portalData[selected]
  return (
    <div className="lineage">
      <Graph
        ref={view}
        className="graph"
        graph={lineage}
        layout={layout}
        layoutOptions={layoutOptions}
        fitToViewOnLayout={fit}
        {...cards}
        highlight={highlight}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds: [id = ''] }) =>
          select(String(id))
        }
        ariaLabel="Data lineage"
      />
      <aside aria-live="polite">
        <h2>{item?.title ?? 'Select a model'}</h2>
        {item?.failedTests.map((test) => (
          <p key={test}>Failed test: {test}</p>
        ))}
        {up
          .filter((id) => items.get(id)?.state === 'failed')
          .map((id) => (
            <p key={id}>Failed upstream: {items.get(id)?.title}</p>
          ))}
        {own && (
          <p>
            Owned by {own.owner}, costs {own.cost} per month
          </p>
        )}
        {item && (
          <h3>
            {up.length} upstream, {down.length} downstream
          </h3>
        )}
        <ul>
          {down.map((id) => (
            <li key={id}>
              {items.get(id)?.title} ({portalData[id]?.owner ?? 'no owner'})
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
