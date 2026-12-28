import { useMemo, useRef, useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

// Friends of a climbing club. Most know the others who climb on the same day.
const days = ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday']
const perDay = 9
const people = days.flatMap((day, group) =>
  Array.from({ length: perDay }, (_, place) => ({
    id: group * perDay + place,
    day
  }))
)
const graph = {
  nodes: people.map(({ id }) => ({ id })),
  edges: people.flatMap(({ id }) => {
    const place = id % perDay
    const first = id - place
    const known = [
      ...(place > 0 ? [first] : []),
      ...(place > 1 ? [first + ((place * 5) % place)] : []),
      ...(place === 3 ? [(first + 2 * perDay) % people.length] : []),
      ...(place === 6 ? [(first + perDay + 4) % people.length] : [])
    ]
    return [...new Set(known)].map((target) => ({
      id: `${id}-${target}`,
      source: id,
      target,
      directed: false
    }))
  })
}

export function HowCompact() {
  const look = useLook()
  const view = useRef<GraphRef>(null)
  const [compactness, setCompactness] = useState(0)
  const [width, setWidth] = useState(0)
  const styleRules = useMemo(() => {
    const { teal, amber, violet, blue, red } = look.tones
    const tones = [teal, amber, violet, blue, red]
    return {
      nodes: days.map((day, index) => ({
        id: day,
        when: ({ id }: { id: string | number }) =>
          people[Number(id)]?.day === day,
        appearance: { node: { ...tones[index], radius: 16 } }
      }))
    }
  }, [look])

  return (
    <>
      <div className="toolbar">
        <label>
          Airy
          <input
            type="range"
            aria-label="How compact"
            min={0}
            max={1}
            step={0.25}
            value={compactness}
            onChange={(event) => {
              const compactness = Number(event.target.value)
              setCompactness(compactness)
              void view.current?.runLayout({ compactness, animate: true })
            }}
          />
          Compact
        </label>
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Friends in a climbing club"
        graph={graph}
        // For the first picture, and for new data later.
        layoutOptions={{ compactness }}
        onViewportChange={({ zoom }) => setWidth(Math.round(32 * zoom))}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {width > 0
          ? `Each person is ${width} pixels wide.`
          : 'Move the slider to bring the friends closer together.'}
      </p>
    </>
  )
}
