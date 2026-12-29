import { useEffect, useMemo, useState } from 'react'
import { tidyWhenIdle, type GraphEngine } from '@graphspotlight/engine'
import { createTidyPartsLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const tidy = createTidyPartsLayout()
const wholeGraph = { padding: 32, extent: 'rendered', maxZoom: 1.1 } as const
const villages = ['Ash', 'Birch', 'Cedar']
const housesPerVillage = 24

/** Every week, one house per village gets its power from another house of the village. */
function gridAfter(weeks: number) {
  const nodes = villages.flatMap((village) =>
    Array.from({ length: housesPerVillage }, (_, house) => {
      const id = `${village} ${house + 1}`
      return { id, label: id, type: village }
    })
  )
  const edges = villages.flatMap((village, index) => {
    const sourceOf = Array.from({ length: housesPerVillage }, (_, house) =>
      Math.floor((house - 1) / 2)
    )
    for (let change = 0; change < weeks; change++) {
      const house = 1 + ((change * 7 + index * 3) % (housesPerVillage - 1))
      // Always an earlier house, so a village stays connected.
      sourceOf[house] = (change * 5 + index) % house
    }
    return sourceOf.slice(1).map((source, at) => ({
      id: `${village} line ${at + 2}`,
      source: `${village} ${source + 1}`,
      target: `${village} ${at + 2}`
    }))
  })
  return { nodes, edges }
}

export function TidyParts() {
  const look = useLook()
  const [weeks, setWeeks] = useState(0)
  const [isOn, setIsOn] = useState(false)
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  const [message, setMessage] = useState('')
  const graph = useMemo(() => gridAfter(weeks), [weeks])
  const styleRules = useMemo(
    () => ({
      nodes: villages.map((village, index) => ({
        id: village,
        when: ({ id }: { id: string | number }) =>
          String(id).startsWith(village),
        appearance: {
          node: [look.tones.blue, look.tones.amber, look.tones.teal][index]!
        }
      }))
    }),
    [look]
  )

  useEffect(() => {
    if (!engine || !isOn) return
    return tidyWhenIdle(engine, { layout: tidy, idleMs: 1000 })
  }, [engine, isOn])

  // Only for the line below the graph.
  useEffect(() => {
    return engine?.onLifecycle('layout:completed', () => {
      const report = tidy.report
      if (!report || !isOn) return
      const gain = 1 - report.costAfter / report.costBefore
      setMessage(
        gain > 0
          ? `${Math.round(gain * 100)} % better.`
          : 'Tidy. No village gets better.'
      )
    })
  }, [engine, isOn])

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          onClick={() => {
            setWeeks(weeks + 1)
            setMessage('')
          }}
        >
          Change some power lines
        </button>
        <label>
          <input
            type="checkbox"
            checked={isOn}
            onChange={(event) => setIsOn(event.target.checked)}
          />
          Tidy up in quiet moments
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Power lines between the houses of three villages"
        graph={graph}
        onReady={(view) => setEngine(view.getEngine())}
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {`Week ${weeks + 1}. `}
        {message}
      </p>
    </>
  )
}
