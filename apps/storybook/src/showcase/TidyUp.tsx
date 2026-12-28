import { useEffect, useMemo, useState } from 'react'
import { tidyWhenIdle, type GraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createTidyLayout
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const layout = createHierarchicalLayout({
  direction: 'LR',
  keepOrder: true,
  rankSpacing: 110,
  nodeSpacing: 10
})
const tidy = createTidyLayout(layout, { maxMove: 1 })
const wholeGraph = { padding: 32, extent: 'rendered', maxZoom: 1.1 } as const

const depotCount = 4
const shopCount = 12

/** Every day, two shops order from another depot. */
function planOf(day: number) {
  const depotOf = Array.from({ length: shopCount }, (_, shop) =>
    Math.floor(shop / 3)
  )
  for (let past = 1; past <= day; past++)
    for (const [shop, step] of [
      [past * 7, 1],
      [past * 7 + 4, 2]
    ] as const)
      depotOf[shop % shopCount]! += step
  const farm = { id: 'Farm', label: 'Farm' }
  const depots = Array.from({ length: depotCount }, (_, index) => {
    const id = `Depot ${index + 1}`
    return { id, label: id }
  })
  const shops = depotOf.map((_, index) => {
    const id = `Shop ${index + 1}`
    return { id, label: id }
  })
  const edges = [
    ...depots.map(({ id }) => ({ id: `to ${id}`, source: 'Farm', target: id })),
    ...depotOf.map((depot, shop) => {
      const target = shops[shop]!.id
      const source = depots[depot % depotCount]!.id
      return { id: `to ${target}`, source, target }
    })
  ]
  return { nodes: [farm, ...depots, ...shops], edges }
}

export function TidyUp() {
  const look = useLook()
  const [day, setDay] = useState(0)
  const [isOn, setIsOn] = useState(false)
  const [engine, setEngine] = useState<GraphEngine | null>(null)
  const [message, setMessage] = useState('')
  const graph = useMemo(() => planOf(day), [day])
  const styleRules = useMemo(
    () => ({
      nodes: ['Farm', 'Depot', 'Shop'].map((kind, index) => ({
        id: kind,
        when: ({ id }: { id: string | number }) => String(id).startsWith(kind),
        appearance: {
          node: {
            ...[look.tones.blue, look.tones.amber, look.tones.teal][index],
            shape: 'rounded-rect' as const,
            fitLabel: true
          }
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
      const { crossingsBefore, crossingsAfter } = report
      setMessage(
        crossingsAfter < crossingsBefore
          ? `${crossingsAfter} instead of ${crossingsBefore} crossings.`
          : `Tidy, with ${crossingsAfter} crossings.`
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
            setDay(day + 1)
            setMessage('')
          }}
        >
          Plan the next day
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
        ariaLabel="Deliveries from a farm over depots to shops"
        graph={graph}
        layout={layout}
        onReady={(view) => setEngine(view.getEngine())}
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {`Day ${day + 1}. `}
        {message}
      </p>
    </>
  )
}
