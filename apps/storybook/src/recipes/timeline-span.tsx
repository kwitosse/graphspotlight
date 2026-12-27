import { useRef, useState } from 'react'
import {
  Graph,
  GraphTimeline,
  type GraphTimelineRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

// Invented phone calls of six people: who called whom on which days of May.
const calls = {
  'Ada-Ben': [2, 3, 5, 6, 9, 12, 13, 16, 19, 20, 23, 26, 27, 30],
  'Ben-Cleo': [4, 8, 11, 15, 18, 22, 25, 29],
  'Ada-Cleo': [3, 7, 10, 14, 17, 21, 24, 28],
  'Cleo-Dan': [5, 12, 19, 26],
  'Dan-Eve': [14, 15, 15, 16, 16, 17],
  'Eve-Finn': [15, 16, 17, 17],
  'Dan-Finn': [16]
}
const people = ['Ada', 'Ben', 'Cleo', 'Dan', 'Eve', 'Finn']

const graph = {
  nodes: people.map((id) => ({ id, label: id })),
  edges: Object.entries(calls).map(([id, days]) => {
    const [source, target] = id.split('-') as [string, string]
    const dates = days.map((day) => new Date(Date.UTC(2026, 4, day)))
    return { id, source, target, directed: false, data: { dates } }
  })
}

// Keeps the names when the whole graph is far away.
const createRenderer = () => new CanvasGraphRenderer({ labels: { minZoom: 0 } })

const DAY = 86_400_000
const firstWeek = [new Date('2026-05-04'), new Date('2026-05-10')] as const

export function PhoneCalls() {
  const timeline = useRef<GraphTimelineRef>(null)
  const [days, setDays] = useState(7)
  const move = (distance: number) => {
    const span = timeline.current?.getSpan()
    if (span)
      timeline.current?.setSpan([span[0] + distance, span[1] + distance])
  }
  return (
    <>
      <Graph
        graph={graph}
        rendererFactory={createRenderer}
        defaultSelection={{ selectedNodeIds: ['Eve'], selectedEdgeIds: [] }}
        ariaLabel="Phone calls between six people"
        style={{ width: '100%', height: 480 }}
      >
        <GraphTimeline<unknown, { dates: Date[] }>
          edgeTime={(call) => call.data?.dates}
          selectSpan
          defaultSpan={firstWeek}
          step={DAY}
          compareSelection
          onSpanChange={([from, to]) => setDays((to - from) / DAY + 1)}
          ref={timeline}
        />
      </Graph>
      <button type="button" onClick={() => move(-7 * DAY)}>
        Week before
      </button>{' '}
      <button type="button" onClick={() => move(7 * DAY)}>
        Week after
      </button>{' '}
      <output aria-label="Length">
        {days === 1 ? '1 day' : days + ' days'}
      </output>
    </>
  )
}
