import { useMemo } from 'react'
import { createRegionLayer } from '@graphspotlight/engine'
import { createTimelineLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import type { CanvasGraphLayer } from '@graphspotlight/renderer'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

// Name, year of the first release, and what it took ideas from.
const history = {
  Science: [
    ['Fortran', 1957, ''],
    ['Lisp', 1960, ''],
    ['ML', 1973, 'Lisp'],
    ['Haskell', 1990, 'ML'],
    ['R', 1993, 'Lisp'],
    ['Julia', 2012, 'Lisp, Python']
  ],
  Systems: [
    ['C', 1972, ''],
    ['C++', 1985, 'C'],
    ['Go', 2009, 'C'],
    ['Rust', 2015, 'C++, ML'],
    ['Zig', 2016, 'C']
  ],
  Apps: [
    ['Smalltalk', 1972, 'Lisp'],
    ['Java', 1995, 'C++'],
    ['C#', 2000, 'Java'],
    ['Kotlin', 2011, 'Java'],
    ['Swift', 2014, 'C#, Ruby']
  ],
  Scripts: [
    ['Perl', 1987, 'C'],
    ['Python', 1991, 'C, Lisp'],
    ['JavaScript', 1995, 'Java, Perl'],
    ['Ruby', 1995, 'Smalltalk, Perl'],
    ['TypeScript', 2012, 'JavaScript, C#']
  ]
} as const
type Language = { field: string; year: number }
const graph = {
  nodes: Object.entries(history).flatMap(([field, languages]) =>
    languages.map(([name, year]) => card<Language>(name, { field, year }))
  ),
  edges: Object.values(history).flatMap((languages) =>
    languages.flatMap(([target, , from]) =>
      from
        .split(', ')
        .filter(Boolean)
        .map((source) => ({ id: source + ' ' + target, source, target }))
    )
  )
}

const tones = {
  Science: 'violet',
  Systems: 'red',
  Apps: 'blue',
  Scripts: 'teal'
} as const
const layout = createTimelineLayout<Language>({
  time: 'year',
  lane: 'field',
  laneOrder: Object.keys(history),
  width: 1300,
  // Leaves room for the name of the lane.
  lanePadding: 28
})
/** Marks each decade. `positionOf` tells where a moment is. */
const decades: CanvasGraphLayer<Language> = {
  id: 'decades',
  type: 'canvas',
  coordinates: 'world',
  order: 'background',
  bounds: () => {
    const { x, y } = layout.getRegions()[0]!
    return [{ x, y: y - 28, width: 1, height: 28 }]
  },
  draw(context, { snapshot }) {
    const lanes = layout.getRegions()
    const top = lanes[0]!.y
    const last = lanes.at(-1)!
    context.font = '500 14px ' + snapshot.theme.label.fontFamily
    context.textAlign = 'center'
    context.fillStyle = snapshot.theme.label.fill
    context.strokeStyle = 'rgba(120,140,170,0.35)'
    for (let year = 1960; year <= 2010; year += 10) {
      const x = layout.positionOf(year)!
      context.beginPath()
      context.moveTo(x, top)
      context.lineTo(x, last.y + last.height)
      context.stroke()
      context.fillText(String(year), x, top - 10)
    }
  }
}
const rendererFactory = cardRenderer<Language>(
  createRegionLayer({ layout }),
  decades
)
// On a phone, start at the newest languages and drag sideways.
const narrow = window.innerWidth < 700

export function LanguageHistory() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'field',
          appearance: ({ data }: { data?: Language }) =>
            cardStyle(look.tones[tones[data!.field as keyof typeof tones]])
        }
      ],
      edges: [
        {
          id: 'soft',
          appearance: {
            edge: { shape: 'curve-horizontal' as const, opacity: 0.6 }
          }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Programming languages by year and field"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={narrow ? false : { padding: 16, extent: 'rendered' }}
        defaultViewport={
          narrow ? { zoom: 0.75, center: { x: 470, y: 0 } } : undefined
        }
      />
      <p className="status" role="status">
        Languages of the same time stand below each other, so no names collide.
      </p>
    </>
  )
}
