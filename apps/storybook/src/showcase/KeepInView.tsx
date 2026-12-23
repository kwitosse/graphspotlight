import { useEffect, useMemo, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

const lines: Record<string, { tone: Tone; stops: string }> = {
  Green: {
    tone: 'teal',
    stops: 'Airport, Westgate, Museum, Central, Arena, Docks'
  },
  Blue: { tone: 'blue', stops: 'Zoo, Library, Central, Hospital, Stadium' },
  Amber: { tone: 'amber', stops: 'Campus, Museum, Theatre, Hospital, Lakeside' }
}
const places = {
  Airport: [-300, -80],
  Westgate: [-200, -80],
  Museum: [-110, -40],
  Central: [0, 0],
  Arena: [110, 0],
  Docks: [220, 0],
  Zoo: [160, -150],
  Library: [80, -75],
  Hospital: [90, 85],
  Stadium: [180, 160],
  Campus: [-200, 20],
  Theatre: [-30, 100],
  Lakeside: [230, 90]
} as const
const graph = {
  nodes: Object.entries(places).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  })),
  edges: Object.entries(lines).flatMap(([line, { stops }]) => {
    const names = stops.split(', ')
    return names.slice(1).map((target, index) => ({
      id: `${line}: ${names[index]} to ${target}`,
      source: names[index],
      target,
      directed: false,
      attributes: { line }
    }))
  })
}
/** The camera never shows anything outside this part of the map. */
const mapArea = { minX: -370, minY: -200, maxX: 290, maxY: 210 }

export function KeepInView() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [limited, setLimited] = useState(true)

  useEffect(() => {
    view
      ?.getEngine()
      ?.setViewportConstraints(limited ? { panExtent: mapArea } : undefined)
  }, [view, limited])

  const styleRules = useMemo(
    () => ({
      edges: Object.entries(lines).map(([line, { tone }]) => ({
        id: line,
        when: (edge: { attributes: Readonly<Record<string, unknown>> }) =>
          edge.attributes.line === line,
        appearance: {
          edge: { stroke: look.tones[tone].stroke, strokeWidth: 7 }
        }
      })),
      nodes: [
        {
          id: 'station',
          appearance: {
            node: {
              fill: look.mode === 'dark' ? '#101924' : '#ffffff',
              radius: 11
            }
          }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={limited}
            onChange={(event) => setLimited(event.target.checked)}
          />
          Stop at the edge of the map
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Metro map"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        defaultViewport={{ center: { x: 0, y: 0 }, zoom: 2, minZoom: 0.5 }}
        onReady={setView}
      />
    </>
  )
}
