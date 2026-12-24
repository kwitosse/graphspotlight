import { useMemo, useRef, useState } from 'react'
import { applyMeasuredNoOverlap } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

/** Longitude, latitude and population in millions. */
const cities: Record<string, [number, number, number]> = {
  London: [-0.1, 51.5, 9.6],
  Paris: [2.4, 48.9, 11.2],
  Madrid: [-3.7, 40.4, 6.8],
  Barcelona: [2.2, 41.4, 5.7],
  Berlin: [13.4, 52.5, 3.6],
  Hamburg: [10, 53.6, 1.8],
  Munich: [11.6, 48.1, 1.6],
  Milan: [9.2, 45.5, 3.2],
  Rome: [12.5, 41.9, 4.3],
  Brussels: [4.4, 50.8, 2.1],
  Amsterdam: [4.9, 52.4, 1.2],
  Cologne: [7, 50.9, 1.1],
  Vienna: [16.4, 48.2, 2],
  Prague: [14.4, 50.1, 1.3],
  Budapest: [19, 47.5, 1.8],
  Warsaw: [21, 52.2, 1.8],
  Lyon: [4.8, 45.8, 1.8],
  Zurich: [8.5, 47.4, 1.4],
  Copenhagen: [12.6, 55.7, 1.4]
}
const graph = {
  nodes: Object.entries(cities).map(([id, [longitude, latitude]]) => ({
    id,
    label: id,
    position: { x: longitude * 38, y: -latitude * 44 }
  })),
  edges: []
}
const populationOf = (id: string | number) => cities[id][2]
const sizes: { tone: Tone; name: string; from: number; to: number }[] = [
  { tone: 'violet', name: 'Over 5 million', from: 5, to: Infinity },
  { tone: 'blue', name: '2 to 5 million', from: 2, to: 5 },
  { tone: 'teal', name: 'Under 2 million', from: 0, to: 2 }
]
const narrow = window.matchMedia('(max-width: 40rem)').matches
// Keep the names visible when the whole graph is zoomed out.
const rendererFactory = () =>
  new CanvasGraphRenderer({ labels: { minZoom: 0 } })
const fitToView = { padding: 24, extent: 'rendered' } as const

export function RemoveOverlaps() {
  const look = useLook()
  const [apart, setApart] = useState(false)
  const graphRef = useRef<GraphRef>(null)
  const styleRules = useMemo(
    () => ({
      nodes: [
        ...sizes.map(({ name, tone, from, to }) => ({
          id: name,
          when: ({ id }: { id: string | number }) =>
            populationOf(id) >= from && populationOf(id) < to,
          appearance: { node: look.tones[tone] }
        })),
        ...graph.nodes.map(({ id }) => ({
          id,
          when: (node: { id: string | number }) => node.id === id,
          appearance: {
            node: { radius: 22 * Math.sqrt(populationOf(id)) },
            label: { fontSize: narrow ? 11 : 14 }
          }
        }))
      ]
    }),
    [look]
  )

  function arrange(next: boolean) {
    setApart(next)
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    const snapshot = engine.viewSnapshot()
    const original = {
      positions: snapshot.nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: graph.nodes[index].position
      })),
      bounds: null
    }
    // Measure the drawn nodes, with room for a label below each of them.
    const geometry = engine.createLayoutGeometry({
      padding: { top: 2, right: 36, bottom: 48, left: 36 }
    })
    engine.setLayoutGeometry(geometry)
    const result = next
      ? applyMeasuredNoOverlap(snapshot, original, geometry).result
      : original
    engine.animateLayoutResult(result, { durationMs: 700, fitToView })
  }

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={apart}
            onChange={(event) => arrange(event.target.checked)}
          />
          Remove overlaps
        </label>
        <ul className="legend end">
          {sizes.map(({ name, tone }) => (
            <li key={name}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        ref={graphRef}
        className="surface"
        rendererFactory={rendererFactory}
        ariaLabel="European cities by population"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        fitToViewOnLayout={fitToView}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {apart
          ? 'No two cities overlap, and each is still close to its place.'
          : 'Each city sits at its exact place, so the big ones cover their neighbors.'}
      </p>
    </>
  )
}
