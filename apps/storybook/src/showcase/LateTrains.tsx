import { useCallback, useMemo, useState } from 'react'
import { createHeatLayer } from '@graphspotlight/layer-density'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

interface Delay {
  minutes: number
}
type Time = 'morning' | 'evening'
/** Place on the map, then the average delay in the morning and evening. */
const stations: Record<string, [number, number, number, number]> = {
  Harbor: [-370, 100, 1, 2],
  Fishmarket: [-270, 30, 2, 3],
  'Old Town': [-160, 50, 3, 9],
  Theater: [-60, -10, 2, 14],
  Central: [40, -10, 5, 12],
  Museum: [130, 30, 3, 5],
  Stadium: [220, 80, 1, 3],
  Airport: [320, 120, 2, 1],
  Northgate: [70, -190, 13, 2],
  Clinic: [50, -100, 11, 4],
  Park: [20, 90, 2, 3],
  Zoo: [-20, 180, 1, 1],
  University: [170, -120, 9, 2],
  Campus: [270, -170, 6, 1],
  Mill: [-180, -130, 1, 4],
  Lake: [-290, -170, 1, 1]
}
const lines = [
  'Harbor,Fishmarket,Old Town,Theater,Central,Museum,Stadium,Airport',
  'Northgate,Clinic,Central,Park,Zoo',
  'Campus,University,Clinic',
  'Lake,Mill,Theater'
]
const graphs = { morning: at('morning'), evening: at('evening') }

function at(time: Time) {
  return {
    nodes: Object.entries(stations).map(([id, [x, y, morning, evening]]) => ({
      id,
      label: id,
      position: { x, y },
      data: { minutes: time === 'morning' ? morning : evening }
    })),
    edges: lines.flatMap((line) => {
      const stops = line.split(',')
      return stops.slice(1).map((target, index) => ({
        id: stops[index] + target,
        source: stops[index]!,
        target,
        directed: false
      }))
    })
  }
}

export function LateTrains() {
  const look = useLook()
  const [time, setTime] = useState<Time>('morning')
  const addHeat = useCallback((view: GraphRef<Delay>) => {
    view.getRenderer()?.addLayer(
      createHeatLayer<Delay>({
        value: ({ data }) => data?.minutes,
        radius: 90,
        // The same scale for both times of day, so that they compare.
        max: 16
      })
    )
  }, [])
  const theme = useMemo(
    () => ({ ...look.theme, node: { ...look.theme.node, radius: 10 } }),
    [look]
  )
  const worst = [...graphs[time].nodes].sort(
    (a, b) => b.data.minutes - a.data.minutes
  )[0]!
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Time of day"
          value={time}
          onChange={setTime}
          options={[
            { value: 'morning', label: 'Morning' },
            { value: 'evening', label: 'Evening' }
          ]}
        />
      </div>
      <Graph<Delay>
        className="surface"
        ariaLabel="Average delay at each station"
        graph={graphs[time]}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={theme}
        interactionStyles={look.interactionStyles}
        fitToViewOnLayout={{ padding: 60, extent: 'rendered' }}
        onReady={addHeat}
      />
      <p className="status" role="status">
        Latest trains in the {time}: {worst.label}, {worst.data.minutes} minutes
      </p>
    </>
  )
}
