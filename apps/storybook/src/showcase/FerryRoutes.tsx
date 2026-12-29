import { useEffect, useMemo, useState } from 'react'
import { attachDisabledItems } from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer, createEdgeBadges } from '@graphspotlight/renderer'
import { useLook } from './look'

/** Islands, whether a bed is free there, and where they lie. */
const islands = [
  { id: 'Amrum', isFull: false, position: { x: -330, y: 60 } },
  { id: 'Borkum', isFull: true, position: { x: -120, y: -130 } },
  { id: 'Juist', isFull: false, position: { x: -90, y: 150 } },
  { id: 'Norderney', isFull: false, position: { x: 130, y: 10 } },
  { id: 'Sylt', isFull: true, position: { x: 350, y: 140 } },
  { id: 'Baltrum', isFull: false, position: { x: 340, y: -130 } }
]
/** Ferries, the seats that are left, and whether a storm stops them. */
const ferries = [
  { source: 'Amrum', target: 'Borkum', seats: 12 },
  { source: 'Amrum', target: 'Juist', seats: 4 },
  { source: 'Juist', target: 'Norderney', seats: 31 },
  { source: 'Borkum', target: 'Norderney', seats: 9 },
  { source: 'Norderney', target: 'Baltrum', seats: 0, isStormy: true },
  { source: 'Norderney', target: 'Sylt', seats: 18 }
]
const graph = {
  nodes: islands.map(({ id, isFull, position }) => ({
    id,
    label: id,
    position,
    data: { isFull }
  })),
  edges: ferries.map((data) => ({
    id: `${data.source} to ${data.target}`,
    source: data.source,
    target: data.target,
    directed: false,
    data
  }))
}
const warning = 'M12 2L1 21H23L12 2ZM11 9H13V14H11V9ZM11 16H13V18H11V16Z'

type Island = (typeof graph.nodes)[number]['data']
type Ferry = (typeof ferries)[number]

function createRenderer() {
  const renderer = new CanvasGraphRenderer<Island, Ferry>()
  renderer.addLayer(
    createEdgeBadges<Island, Ferry>({
      id: 'free-seats',
      size: 26,
      // From 0 at the first island to 1 at the second one.
      at: 0.5,
      badges: ({ data }) =>
        data?.isStormy
          ? [{ icon: warning, color: '#b45309' }]
          : [{ text: data?.seats, color: '#2855bb' }]
    })
  )
  return renderer
}

export function FerryRoutes() {
  const look = useLook()
  const [view, setView] = useState<GraphRef<Island, Ferry> | null>(null)
  const [hidesFull, setHidesFull] = useState(true)
  const [choice, setChoice] = useState<string>()
  const styleRules = useMemo(
    () => ({
      nodes: [{ id: 'island', appearance: { node: look.tones.teal } }],
      edges: [
        {
          id: 'ferry',
          appearance: { edge: { strokeWidth: 3, arrow: { size: 0 } } }
        }
      ]
    }),
    [look]
  )
  useEffect(() => {
    const engine = view?.getEngine()
    if (!engine || !hidesFull) return undefined
    return attachDisabledItems(engine, {
      node: ({ data }) => data?.isFull === true
    })
  }, [view, hidesFull])

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={hidesFull}
            onChange={(event) => setHidesFull(event.target.checked)}
          />{' '}
          Turn off islands without a free bed
        </label>
      </div>
      <p className="status" role="status">
        {choice ? `You sleep on ${choice}.` : 'Choose an island.'}
      </p>
      <Graph<Island, Ferry>
        className="surface"
        ariaLabel="Ferries between islands"
        graph={graph}
        rendererFactory={createRenderer}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        layout={null}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
        onReady={setView}
        onNodeClick={({ nodeId }) => setChoice(String(nodeId))}
      />
    </>
  )
}
