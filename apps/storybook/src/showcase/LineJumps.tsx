import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const instruments = ['Piano', 'Guitar', 'Vocals', 'Drums', 'Bass', 'Violin']
const plugs: [instrument: string, channel: number, tone: Tone][] = [
  ['Piano', 4, 'blue'],
  ['Guitar', 1, 'teal'],
  ['Vocals', 6, 'red'],
  ['Drums', 2, 'violet'],
  ['Bass', 5, 'amber'],
  ['Violin', 3, 'gray']
]
// A phone shows the desk upright.
const upright = window.innerWidth < 600
const place = (side: number, index: number) => {
  const row = (index - 2.5) * (upright ? 88 : 72)
  return upright ? { x: row, y: side * 1.2 } : { x: side, y: row }
}
const graph = {
  nodes: [
    ...instruments.map((id, index) => ({
      id,
      label: id,
      position: place(-230, index)
    })),
    ...plugs.map((_, index) => ({
      id: index + 1,
      label: String(index + 1),
      position: place(230, index)
    }))
  ],
  edges: plugs.map(([source, target]) => ({
    id: source + ' cable',
    source,
    target,
    directed: false
  }))
}
const toneOf = new Map<string | number, Tone>(
  plugs.flatMap(([instrument, channel, tone]) => [
    [instrument, tone],
    [channel, tone]
  ])
)

export function LineJumps() {
  const look = useLook()
  const [jumps, setJumps] = useState(true)
  const renderer = useRef<CanvasGraphRenderer>()
  const rendererFactory = useCallback(
    () =>
      (renderer.current = new CanvasGraphRenderer({ labels: { mode: 'all' } })),
    []
  )
  useEffect(() => {
    renderer.current?.setEdgeCrossings({
      enabled: jumps,
      radius: 9,
      // A gap in the color of the page separates the two lines.
      haloWidth: 4,
      haloColor: getComputedStyle(document.documentElement)
        .getPropertyValue('--product-subtle')
        .trim()
    })
  }, [jumps, look])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'plug',
          appearance: ({ id }: { id: string | number }) => ({
            node: { ...look.tones[toneOf.get(id)!], radius: 13 }
          })
        }
      ],
      edges: [
        {
          id: 'cable',
          appearance: ({ source }: { source: string | number }) => ({
            edge: {
              stroke: look.tones[toneOf.get(source)!].stroke,
              strokeWidth: 3.5
            }
          })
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
            checked={jumps}
            onChange={(event) => setJumps(event.target.checked)}
          />
          Jump over crossing lines
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Instruments plugged into a mixing desk"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
