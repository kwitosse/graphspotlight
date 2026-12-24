import { useRef, useState } from 'react'
import {
  Graph,
  GraphTimeline,
  type GraphItemTime,
  type GraphRef,
  type GraphTime,
  type GraphTimelineProps,
  type GraphTimelineRef,
  type GraphTimeSpan
} from '@graphspotlight/react'

const kickOff: GraphTime = new Date('2025-01-06')
// Two spans: here until February, and again from the end of March.
const withLeave: GraphTimeSpan[] = [
  { to: new Date('2025-02-03') },
  { from: new Date('2025-03-31') }
]
// An invented project team. Null means always.
const team: Record<string, GraphItemTime> = {
  Projekt: null,
  Ada: kickOff,
  Ben: withLeave,
  Cem: { from: new Date('2025-02-17') }
}
const graph = {
  nodes: Object.keys(team).map((id) => ({ id, label: id })),
  edges: ['Ada', 'Ben', 'Cem'].map((id) => ({
    id,
    source: id,
    target: 'Projekt'
  }))
}

const date = (time: number) =>
  new Date(time).toLocaleDateString('de', { timeZone: 'UTC' })

// Set the texts once for every timeline of the app.
function GermanTimeline({
  timelineRef,
  ...props
}: GraphTimelineProps & { timelineRef?: React.Ref<GraphTimelineRef> }) {
  return (
    <GraphTimeline
      ref={timelineRef}
      labels={{
        group: 'Zeitleiste',
        play: 'Abspielen',
        pause: 'Anhalten',
        time: 'Datum'
      }}
      formatTime={date}
      {...props}
    />
  )
}

export function ProjectTeam() {
  const [view, setView] = useState<GraphRef | null>(null)
  const [state, setState] = useState('')
  const timeline = useRef<GraphTimelineRef>(null)
  const report = () => {
    const { current } = timeline
    const time = current?.getTime()
    if (current && time != null)
      setState(`${date(time)}, ${current.isPlaying() ? 'läuft' : 'steht'}`)
  }
  return (
    <>
      <Graph
        graph={graph}
        onReady={setView}
        ariaLabel="Projektteam"
        style={{ width: '100%', height: 320 }}
      />
      {/* Next to the graph, the timeline needs its view. */}
      <GermanTimeline
        timelineRef={timeline}
        view={view}
        className="project-time"
        style={{ maxWidth: 560, margin: '12px 0' }}
        nodeTime={({ id }) => team[id]}
        range={[kickOff, new Date('2025-04-28')]}
        step={7 * 24 * 60 * 60 * 1000}
        defaultTime={kickOff}
        playDurationMs={6000}
        onTimeChange={report}
        onPlayingChange={report}
      />
      <button type="button" onClick={() => timeline.current?.setTime(kickOff)}>
        Zum Anfang
      </button>{' '}
      <button type="button" onClick={() => timeline.current?.play()}>
        Start
      </button>{' '}
      <button type="button" onClick={() => timeline.current?.pause()}>
        Stopp
      </button>{' '}
      <output aria-label="Zustand">{state}</output>
    </>
  )
}
