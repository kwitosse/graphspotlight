import { useMemo, useState } from 'react'
import {
  canRecordGraph,
  recordGraph,
  type GraphRecording,
  type GraphRecordingOptions,
  type GraphVideo
} from '@graphspotlight/engine'
import { Graph, GraphTimeline, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

/** Each stop of a tram, the year it opened, its place and the stop before it. */
const stops = [
  ['Harbor', 1998, -260, 40],
  ['Market', 1998, -120, 0, 'Harbor'],
  ['Station', 1999, 20, -20, 'Market'],
  ['Museum', 2003, 60, -140, 'Station'],
  ['Hospital', 2007, 160, 30, 'Station'],
  ['Stadium', 2012, -100, 130, 'Market'],
  ['University', 2016, 280, -50, 'Hospital'],
  ['Airport', 2021, 300, 120, 'Hospital']
] as const
interface Stop {
  opened: number
}
const graph = {
  nodes: stops.map(([id, opened, x, y]) => ({
    id,
    label: id,
    position: { x, y },
    data: { opened } as Stop
  })),
  edges: stops.flatMap(([target, , , , source]) =>
    source ? [{ id: target, source, target, directed: false }] : []
  )
}

const describe = ({ extension, durationMs, width, height }: GraphVideo) =>
  `Your ${extension.toUpperCase()} video lasts ${Math.round(durationMs / 1000)} seconds and has ${width} by ${height} pixels.`

export function TramVideo() {
  const look = useLook()
  const [view, setView] = useState<GraphRef<Stop> | null>(null)
  const [recording, setRecording] = useState<GraphRecording | null>(null)
  const [film, setFilm] = useState<{ video: GraphVideo; url: string }>()
  const [problem, setProblem] = useState('')
  const styleRules = useMemo(
    () => ({
      nodes: [{ id: 'stop', appearance: { node: look.tones.teal } }],
      edges: [{ id: 'track', appearance: { edge: { strokeWidth: 4 } } }]
    }),
    [look]
  )

  async function record(options: GraphRecordingOptions) {
    const engine = view?.getEngine()
    if (!engine) return
    setProblem('')
    try {
      const started = recordGraph(engine, {
        // Smooth and sharp, for a large screen.
        frameRate: 60,
        bitsPerSecond: 8_000_000,
        backgroundColor: look.mode === 'dark' ? '#101827' : '#ffffff',
        ...options
      })
      setRecording(started)
      const video = await started.finished
      if (film) URL.revokeObjectURL(film.url)
      setFilm({ video, url: URL.createObjectURL(video.blob) })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
    setRecording(null)
  }

  const canRecord = view !== null && canRecordGraph()
  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          disabled={!canRecord || recording !== null}
          onClick={() => void record({ timeline: true })}
        >
          Record all years
        </button>
        {recording ? (
          <button type="button" onClick={() => void recording.stop()}>
            Stop
          </button>
        ) : (
          <button
            type="button"
            disabled={!canRecord}
            onClick={() => void record({ durationMs: 60_000 })}
          >
            Record what I do
          </button>
        )}
        <button
          type="button"
          disabled={!film}
          onClick={() => film?.video.save('tram')}
        >
          Download
        </button>
      </div>
      <p className="status" role="status">
        {problem ||
          (view && !canRecord
            ? 'This browser cannot record a video.'
            : recording
              ? 'Recording.'
              : film
                ? describe(film.video)
                : 'Record how the tram grew.')}
      </p>
      <Graph
        className="surface"
        ariaLabel="Stops of a tram"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        layout={null}
        fitToViewOnLayout={{ padding: 40, extent: 'rendered' }}
        onReady={setView}
      >
        <GraphTimeline<Stop>
          nodeTime={(stop) => stop.data?.opened}
          playDurationMs={5000}
        />
      </Graph>
      {film && (
        <video
          key={film.url}
          controls
          aria-label="Recorded video of the tram"
          style={{ display: 'block', maxWidth: '100%', margin: '12px auto' }}
        >
          <source src={film.url} type={film.video.type} />
        </video>
      )}
    </>
  )
}
