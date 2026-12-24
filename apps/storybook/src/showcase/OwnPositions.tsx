import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

// The positions come with the data, for example from your database.
const stations = {
  Airport: [40, 60],
  'Expo Park': [180, 60],
  'North Gate': [320, 120],
  University: [320, 240],
  'Old Town': [460, 240],
  'Central Station': [600, 240],
  Museum: [740, 240],
  'East Side': [880, 240],
  Harbor: [600, 120],
  Lighthouse: [740, 60],
  'City Hall': [600, 360],
  Stadium: [740, 420],
  'South Park': [880, 420],
  Zoo: [320, 420],
  Hospital: [180, 420]
}
const lines: [string, Tone, string[]][] = [
  [
    'Airport line',
    'violet',
    ['Airport', 'Expo Park', 'North Gate', 'University', 'Zoo', 'Hospital']
  ],
  [
    'Cross-town line',
    'teal',
    ['University', 'Old Town', 'Central Station', 'Museum', 'East Side']
  ],
  [
    'Harbor line',
    'red',
    [
      'Lighthouse',
      'Harbor',
      'Central Station',
      'City Hall',
      'Stadium',
      'South Park'
    ]
  ]
]

// A phone shows the map upright.
const narrow = matchMedia('(max-width: 42rem)').matches
const graph = {
  nodes: Object.entries(stations).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: narrow ? { x: y!, y: x! * 0.75 } : { x: x!, y: y! }
  })),
  edges: lines.flatMap(([, tone, stops]) =>
    stops.slice(1).map((target, index) => ({
      id: `${tone}: ${stops[index]} to ${target}`,
      source: stops[index]!,
      target,
      directed: false,
      data: { tone }
    }))
  )
}
const fit = { padding: 40, extent: 'rendered' } as const

export function MetroMap() {
  const look = useLook()
  const [moved, setMoved] = useState('')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'stations',
          appearance: {
            node: {
              radius: 11,
              fill: look.mode === 'dark' ? '#10182b' : '#ffffff',
              stroke: look.mode === 'dark' ? '#dbe6f7' : '#182741',
              strokeWidth: 3
            }
          }
        }
      ],
      edges: lines.map(([, tone]) => ({
        id: tone,
        when: (edge: { data?: { tone: Tone } }) => edge.data?.tone === tone,
        appearance: {
          edge: { stroke: look.tones[tone].stroke, strokeWidth: 7 }
        }
      }))
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {lines.map(([name, tone]) => (
            <li key={tone}>
              <i
                style={{
                  background: look.tones[tone].stroke,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Metro map"
        graph={graph}
        graphUpdatePolicy="preserve"
        // null: never move a station, only bring the map into view.
        layout={null}
        fitToViewOnLayout={fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onNodeDragEnd={({ nodeId, position: { x, y } }) =>
          setMoved(
            `${nodeId} is now at ${Math.round(x)}, ${Math.round(y)}. ` +
              'Your app can save that.'
          )
        }
      />
      <p className="status" role="status">
        {moved || 'Every station sits exactly where the data puts it.'}
      </p>
    </>
  )
}
